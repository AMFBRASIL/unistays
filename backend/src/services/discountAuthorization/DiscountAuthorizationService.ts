import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';
import { comparePassword, hashPassword } from '@/utils/bcrypt';

export type DiscountAuthEvent =
  | 'authorized'
  | 'denied'
  | 'locked'
  | 'blocked_max'
  | 'password_changed'
  | 'password_removed'
  | 'rules_updated';

export interface DiscountAuthRules {
  enabled: boolean;
  thresholdPercent: number;
  applyToFixedDiscounts: boolean;
  maxDiscountPercent: number | null;
  requireReason: boolean;
  maxAttempts: number;
  lockoutMinutes: number;
  passwordRotationDays: number | null;
}

export interface DiscountAuthPolicy extends DiscountAuthRules {
  configured: boolean;
}

export interface DiscountAuthSettings extends DiscountAuthRules {
  hasPassword: boolean;
  passwordSource: 'database' | 'env' | 'none';
  passwordUpdatedAt: string | null;
  passwordUpdatedBy: string | null;
  passwordExpired: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  stats: { authorized: number; denied: number; locked: number; lastAuthorizedAt: string | null };
}

export interface DiscountAuthLog {
  id: number;
  event: DiscountAuthEvent;
  userId: number | null;
  userName: string | null;
  discountPercent: number | null;
  discountAmount: number | null;
  grossTotal: number | null;
  reason: string | null;
  context: string | null;
  ip: string | null;
  createdAt: string;
}

export interface ValidateInput {
  password?: string;
  discountPercent?: number;
  discountAmount?: number;
  grossTotal?: number;
  reason?: string;
  context?: string;
}

interface Actor {
  userId: number | null;
  ip?: string | null;
  userAgent?: string | null;
}

const DEFAULT_RULES: DiscountAuthRules = {
  enabled: true,
  thresholdPercent: 5,
  applyToFixedDiscounts: true,
  maxDiscountPercent: null,
  requireReason: true,
  maxAttempts: 5,
  lockoutMinutes: 15,
  passwordRotationDays: null,
};

const MIN_PASSWORD_LENGTH = 6;

let ensured = false;

async function ensureSchema(): Promise<void> {
  if (ensured) return;
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS discount_authorization_settings (
      id TINYINT UNSIGNED NOT NULL,
      enabled TINYINT(1) NOT NULL DEFAULT 1,
      threshold_percent DECIMAL(5,2) NOT NULL DEFAULT 5.00,
      apply_to_fixed TINYINT(1) NOT NULL DEFAULT 1,
      max_discount_percent DECIMAL(5,2) NULL,
      require_reason TINYINT(1) NOT NULL DEFAULT 1,
      max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 5,
      lockout_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15,
      password_rotation_days SMALLINT UNSIGNED NULL,
      password_hash VARCHAR(255) NULL,
      password_updated_at DATETIME NULL,
      password_updated_by INT UNSIGNED NULL,
      updated_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await AppDataSource.query(`
    CREATE TABLE IF NOT EXISTS discount_authorization_logs (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      event VARCHAR(32) NOT NULL,
      user_id INT UNSIGNED NULL,
      discount_percent DECIMAL(6,2) NULL,
      discount_amount DECIMAL(12,2) NULL,
      gross_total DECIMAL(12,2) NULL,
      reason VARCHAR(500) NULL,
      context VARCHAR(60) NULL,
      ip VARCHAR(64) NULL,
      user_agent VARCHAR(255) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_dal_user_created (user_id, created_at),
      KEY idx_dal_event_created (event, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await AppDataSource.query(`INSERT IGNORE INTO discount_authorization_settings (id) VALUES (1)`);
  ensured = true;
}

const toNum = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
const round2 = (n: number) => Math.round(n * 100) / 100;
const envPassword = () => process.env.RESERVATION_DISCOUNT_AUTH_PASSWORD?.trim() || '';

async function loadRow(): Promise<Record<string, any>> {
  await ensureSchema();
  const rows = await AppDataSource.query(
    `SELECT s.*, pu.name AS password_updated_by_name, uu.name AS updated_by_name
       FROM discount_authorization_settings s
       LEFT JOIN users pu ON pu.id = s.password_updated_by
       LEFT JOIN users uu ON uu.id = s.updated_by
      WHERE s.id = 1`,
  );
  return rows[0] ?? {};
}

function rulesFrom(row: Record<string, any>): DiscountAuthRules {
  return {
    enabled: row.enabled === undefined ? DEFAULT_RULES.enabled : Boolean(Number(row.enabled)),
    thresholdPercent: toNum(row.threshold_percent) ?? DEFAULT_RULES.thresholdPercent,
    applyToFixedDiscounts: row.apply_to_fixed === undefined ? DEFAULT_RULES.applyToFixedDiscounts : Boolean(Number(row.apply_to_fixed)),
    maxDiscountPercent: toNum(row.max_discount_percent),
    requireReason: row.require_reason === undefined ? DEFAULT_RULES.requireReason : Boolean(Number(row.require_reason)),
    maxAttempts: toNum(row.max_attempts) ?? DEFAULT_RULES.maxAttempts,
    lockoutMinutes: toNum(row.lockout_minutes) ?? DEFAULT_RULES.lockoutMinutes,
    passwordRotationDays: toNum(row.password_rotation_days),
  };
}

function passwordSource(row: Record<string, any>): 'database' | 'env' | 'none' {
  if (row.password_hash) return 'database';
  return envPassword() ? 'env' : 'none';
}

function isPasswordExpired(row: Record<string, any>, rules: DiscountAuthRules): boolean {
  if (!rules.passwordRotationDays || !row.password_hash || !row.password_updated_at) return false;
  const ageMs = Date.now() - new Date(row.password_updated_at).getTime();
  return ageMs > rules.passwordRotationDays * 86_400_000;
}

async function log(event: DiscountAuthEvent, actor: Actor, data: Partial<ValidateInput> = {}): Promise<void> {
  await AppDataSource.query(
    `INSERT INTO discount_authorization_logs
       (event, user_id, discount_percent, discount_amount, gross_total, reason, context, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      event,
      actor.userId,
      data.discountPercent != null && Number.isFinite(data.discountPercent) ? round2(data.discountPercent) : null,
      data.discountAmount != null && Number.isFinite(data.discountAmount) ? round2(data.discountAmount) : null,
      data.grossTotal != null && Number.isFinite(data.grossTotal) ? round2(data.grossTotal) : null,
      data.reason?.trim().slice(0, 500) || null,
      data.context?.trim().slice(0, 60) || null,
      actor.ip?.slice(0, 64) || null,
      actor.userAgent?.slice(0, 255) || null,
    ],
  );
}

/** Falhas desde o último sucesso dentro da janela de bloqueio. */
async function recentFailures(userId: number | null, lockoutMinutes: number): Promise<{ count: number; lastAt: Date | null }> {
  if (!userId) return { count: 0, lastAt: null };
  const rows = await AppDataSource.query(
    `SELECT COUNT(*) AS total, MAX(created_at) AS last_at
       FROM discount_authorization_logs
      WHERE user_id = ? AND event = 'denied'
        AND created_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)
        AND created_at > COALESCE(
          (SELECT MAX(created_at) FROM discount_authorization_logs WHERE user_id = ? AND event = 'authorized'),
          '1970-01-01')`,
    [userId, lockoutMinutes, userId],
  );
  return { count: Number(rows[0]?.total ?? 0), lastAt: rows[0]?.last_at ? new Date(rows[0].last_at) : null };
}

function clamp(n: unknown, min: number, max: number, field: string): number {
  const v = Number(n);
  if (!Number.isFinite(v) || v < min || v > max) throw new AppError(`${field} deve estar entre ${min} e ${max}.`, 400);
  return v;
}

export const DiscountAuthorizationService = {
  async getPolicy(): Promise<DiscountAuthPolicy> {
    const row = await loadRow();
    return { ...rulesFrom(row), configured: passwordSource(row) !== 'none' };
  },

  async getSettings(): Promise<DiscountAuthSettings> {
    const row = await loadRow();
    const rules = rulesFrom(row);
    const statsRows = await AppDataSource.query(
      `SELECT
         SUM(event = 'authorized') AS authorized,
         SUM(event = 'denied') AS denied,
         SUM(event = 'locked') AS locked,
         MAX(CASE WHEN event = 'authorized' THEN created_at END) AS last_authorized_at
       FROM discount_authorization_logs
       WHERE created_at > DATE_SUB(NOW(), INTERVAL 30 DAY)`,
    );
    const s = statsRows[0] ?? {};
    return {
      ...rules,
      hasPassword: passwordSource(row) !== 'none',
      passwordSource: passwordSource(row),
      passwordUpdatedAt: iso(row.password_updated_at),
      passwordUpdatedBy: row.password_updated_by_name ?? null,
      passwordExpired: isPasswordExpired(row, rules),
      updatedAt: iso(row.updated_at),
      updatedBy: row.updated_by_name ?? null,
      stats: {
        authorized: Number(s.authorized ?? 0),
        denied: Number(s.denied ?? 0),
        locked: Number(s.locked ?? 0),
        lastAuthorizedAt: iso(s.last_authorized_at),
      },
    };
  },

  async updateRules(input: Partial<DiscountAuthRules>, actor: Actor): Promise<DiscountAuthSettings> {
    const current = rulesFrom(await loadRow());
    const next: DiscountAuthRules = {
      enabled: input.enabled ?? current.enabled,
      thresholdPercent: input.thresholdPercent !== undefined ? clamp(input.thresholdPercent, 0, 100, 'Limite sem senha') : current.thresholdPercent,
      applyToFixedDiscounts: input.applyToFixedDiscounts ?? current.applyToFixedDiscounts,
      maxDiscountPercent:
        input.maxDiscountPercent === undefined
          ? current.maxDiscountPercent
          : input.maxDiscountPercent === null
            ? null
            : clamp(input.maxDiscountPercent, 0.01, 100, 'Desconto máximo'),
      requireReason: input.requireReason ?? current.requireReason,
      maxAttempts: input.maxAttempts !== undefined ? Math.round(clamp(input.maxAttempts, 1, 20, 'Tentativas')) : current.maxAttempts,
      lockoutMinutes: input.lockoutMinutes !== undefined ? Math.round(clamp(input.lockoutMinutes, 1, 1440, 'Tempo de bloqueio')) : current.lockoutMinutes,
      passwordRotationDays:
        input.passwordRotationDays === undefined
          ? current.passwordRotationDays
          : input.passwordRotationDays === null
            ? null
            : Math.round(clamp(input.passwordRotationDays, 1, 3650, 'Troca obrigatória')),
    };
    if (next.maxDiscountPercent !== null && next.maxDiscountPercent < next.thresholdPercent) {
      throw new AppError('O desconto máximo não pode ser menor que o limite sem senha.', 400);
    }
    await AppDataSource.query(
      `UPDATE discount_authorization_settings SET
         enabled = ?, threshold_percent = ?, apply_to_fixed = ?, max_discount_percent = ?, require_reason = ?,
         max_attempts = ?, lockout_minutes = ?, password_rotation_days = ?, updated_by = ?
       WHERE id = 1`,
      [
        next.enabled ? 1 : 0,
        next.thresholdPercent,
        next.applyToFixedDiscounts ? 1 : 0,
        next.maxDiscountPercent,
        next.requireReason ? 1 : 0,
        next.maxAttempts,
        next.lockoutMinutes,
        next.passwordRotationDays,
        actor.userId,
      ],
    );
    await log('rules_updated', actor);
    return this.getSettings();
  },

  async setPassword(password: string, actor: Actor): Promise<DiscountAuthSettings> {
    const value = String(password ?? '');
    if (value.trim().length < MIN_PASSWORD_LENGTH) {
      throw new AppError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`, 400);
    }
    if (value.length > 72) throw new AppError('A senha pode ter no máximo 72 caracteres.', 400);
    const hash = await hashPassword(value);
    await AppDataSource.query(
      `UPDATE discount_authorization_settings
          SET password_hash = ?, password_updated_at = NOW(), password_updated_by = ?, updated_by = ?
        WHERE id = 1`,
      [hash, actor.userId, actor.userId],
    );
    await log('password_changed', actor);
    return this.getSettings();
  },

  async removePassword(actor: Actor): Promise<DiscountAuthSettings> {
    await loadRow();
    await AppDataSource.query(
      `UPDATE discount_authorization_settings
          SET password_hash = NULL, password_updated_at = NOW(), password_updated_by = ?, updated_by = ?
        WHERE id = 1`,
      [actor.userId, actor.userId],
    );
    await log('password_removed', actor);
    return this.getSettings();
  },

  async listLogs(params: { event?: string; limit?: number }): Promise<DiscountAuthLog[]> {
    await ensureSchema();
    const limit = Math.min(Math.max(Number(params.limit) || 50, 1), 200);
    const where: string[] = [];
    const values: unknown[] = [];
    if (params.event && params.event !== 'all') {
      where.push('l.event = ?');
      values.push(params.event);
    }
    const rows = await AppDataSource.query(
      `SELECT l.*, u.name AS user_name
         FROM discount_authorization_logs l
         LEFT JOIN users u ON u.id = l.user_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY l.id DESC
        LIMIT ${limit}`,
      values,
    );
    return rows.map((r: Record<string, any>) => ({
      id: Number(r.id),
      event: r.event,
      userId: r.user_id != null ? Number(r.user_id) : null,
      userName: r.user_name ?? null,
      discountPercent: toNum(r.discount_percent),
      discountAmount: toNum(r.discount_amount),
      grossTotal: toNum(r.gross_total),
      reason: r.reason ?? null,
      context: r.context ?? null,
      ip: r.ip ?? null,
      createdAt: iso(r.created_at) as string,
    }));
  },

  async validate(input: ValidateInput, actor: Actor): Promise<{ valid: true; required: boolean; authorizedPercent: number | null }> {
    const row = await loadRow();
    const rules = rulesFrom(row);
    const percent = Number.isFinite(Number(input.discountPercent)) ? Number(input.discountPercent) : null;

    if (!rules.enabled) return { valid: true, required: false, authorizedPercent: percent };

    if (percent !== null && rules.maxDiscountPercent !== null && percent > rules.maxDiscountPercent + 0.001) {
      await log('blocked_max', actor, input);
      throw new AppError(`O desconto máximo permitido é ${rules.maxDiscountPercent}%, mesmo com autorização.`, 422, {
        code: 'DISCOUNT_ABOVE_MAX',
      });
    }

    if (rules.requireReason && !input.reason?.trim()) {
      throw new AppError('Informe o motivo do desconto para solicitar a autorização.', 400, { code: 'REASON_REQUIRED' });
    }

    const source = passwordSource(row);
    if (source === 'none') {
      throw new AppError(
        'Nenhuma senha de autorização cadastrada. Configure em Cadastros → Autorização de Descontos.',
        503,
        { code: 'NOT_CONFIGURED' },
      );
    }

    const failures = await recentFailures(actor.userId, rules.lockoutMinutes);
    if (failures.count >= rules.maxAttempts) {
      const unlockAt = (failures.lastAt?.getTime() ?? Date.now()) + rules.lockoutMinutes * 60_000;
      const minutes = Math.max(1, Math.ceil((unlockAt - Date.now()) / 60_000));
      await log('locked', actor, input);
      throw new AppError(`Muitas tentativas incorretas. Tente novamente em ${minutes} min.`, 429, {
        code: 'LOCKED',
        retryInMinutes: minutes,
      });
    }

    const password = String(input.password ?? '');
    const ok =
      password.length > 0 &&
      (source === 'database' ? await comparePassword(password, row.password_hash) : password === envPassword());

    if (!ok) {
      await log('denied', actor, input);
      const remaining = Math.max(0, rules.maxAttempts - failures.count - 1);
      throw new AppError(
        remaining > 0
          ? `Senha incorreta. ${remaining} tentativa${remaining === 1 ? '' : 's'} restante${remaining === 1 ? '' : 's'}.`
          : `Senha incorreta. Acesso bloqueado por ${rules.lockoutMinutes} min.`,
        403,
        { code: 'INVALID_PASSWORD', attemptsRemaining: remaining },
      );
    }

    await log('authorized', actor, input);
    return { valid: true, required: true, authorizedPercent: percent };
  },
};
