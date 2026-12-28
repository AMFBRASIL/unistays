import { AppDataSource } from '@/config/database';
import { AppError } from '@/middlewares/error.middleware';
import { ensureAppSchema } from '@/services/app/ensureAppSchema';

export const SERVICE_DEPARTMENTS = ['housekeeping', 'maintenance', 'reception', 'food', 'leisure', 'other'] as const;
export const SERVICE_ICONS = [
  'bell', 'ice', 'bath', 'shower', 'hygiene', 'cleaning', 'bed', 'cloud', 'shirt', 'trash', 'maintenance', 'air', 'light', 'plug', 'tv', 'wifi',
  'key', 'message', 'luggage', 'car', 'clock', 'alarm', 'coffee', 'food', 'wine', 'flame', 'baby', 'pet', 'health', 'gift', 'umbrella',
] as const;

const TIME_ZONE = process.env.APP_TIME_ZONE || 'America/Sao_Paulo';

export interface GuestService {
  id: number;
  name: string;
  description: string;
  icon: string;
  department: string;
  priority: 'normal' | 'high';
  /** null = todos os empreendimentos */
  propertyIds: number[] | null;
  audience: 'all' | 'guest';
  askQuantity: boolean;
  maxQuantity: number;
  askTime: boolean;
  askPhoto: boolean;
  requireDescription: boolean;
  descriptionPlaceholder: string | null;
  etaMinutes: number | null;
  /** 0 = domingo … 6 = sábado; null = todos os dias */
  availableDays: number[] | null;
  availableFrom: string | null;
  availableTo: string | null;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string | null;
}

export interface GuestServiceWithStats extends GuestService {
  stats: { total: number; open: number; avgResolutionMinutes: number | null; lastRequestAt: string | null };
}

type Input = Record<string, unknown>;

function parseNumbers(raw: unknown): number[] | null {
  if (raw == null) return null;
  try {
    const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(list)) return null;
    const numbers = list.map(Number).filter((n) => Number.isInteger(n));
    return numbers.length ? numbers : null;
  } catch {
    return null;
  }
}

function mapRow(row: any): GuestService {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    icon: String(row.icon || 'bell'),
    department: String(row.department || 'other'),
    priority: row.priority === 'high' ? 'high' : 'normal',
    propertyIds: parseNumbers(row.property_ids),
    audience: row.audience === 'guest' ? 'guest' : 'all',
    askQuantity: !!Number(row.ask_quantity),
    maxQuantity: Number(row.max_quantity) || 1,
    askTime: !!Number(row.ask_time),
    askPhoto: !!Number(row.ask_photo),
    requireDescription: !!Number(row.require_description),
    descriptionPlaceholder: row.description_placeholder ? String(row.description_placeholder) : null,
    etaMinutes: row.eta_minutes != null ? Number(row.eta_minutes) : null,
    availableDays: parseNumbers(row.available_days),
    availableFrom: row.available_from || null,
    availableTo: row.available_to || null,
    isActive: !!Number(row.is_active),
    sortOrder: Number(row.sort_order) || 0,
    updatedAt: row.updated_at || null,
  };
}

function clockNow(now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** Considera janelas que viram a noite (ex.: 22:00–06:00 de sexta vale até sábado 06:00). */
export function isAvailableNow(
  service: Pick<GuestService, 'availableDays' | 'availableFrom' | 'availableTo'>,
  now = new Date(),
): boolean {
  const { day, minutes } = clockNow(now);
  const allows = (d: number) => !service.availableDays || service.availableDays.includes(d);
  if (!service.availableFrom || !service.availableTo) return allows(day);
  const from = toMinutes(service.availableFrom);
  const to = toMinutes(service.availableTo);
  if (from < to) return allows(day) && minutes >= from && minutes < to;
  return (allows(day) && minutes >= from) || (allows((day + 6) % 7) && minutes < to);
}

const appliesTo = (service: GuestService, propertyId: number) => !service.propertyIds || service.propertyIds.includes(propertyId);

function readText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readInteger(value: unknown, label: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError(`${label}: informe um número entre ${min} e ${max}.`, 400);
  return n;
}

function readTime(value: unknown, label: string): string | null {
  if (value == null || value === '') return null;
  const time = String(value);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new AppError(`${label} inválido. Use o formato HH:MM.`, 400);
  return time;
}

function readList(value: unknown, label: string, valid: (n: number) => boolean): number[] | null {
  if (value == null) return null;
  if (!Array.isArray(value)) throw new AppError(`${label} inválidos.`, 400);
  const list = [...new Set(value.map(Number))].sort((a, b) => a - b);
  if (!list.length) throw new AppError(`Selecione ao menos uma opção em ${label.toLowerCase()}.`, 400);
  if (!list.every((n) => Number.isInteger(n) && valid(n))) throw new AppError(`${label} inválidos.`, 400);
  return list;
}

async function parseInput(body: Input) {
  const name = readText(body.name, 80);
  if (name.length < 2) throw new AppError('Informe o nome do serviço.', 400);
  const icon = String(body.icon || 'bell');
  if (!(SERVICE_ICONS as readonly string[]).includes(icon)) throw new AppError('Ícone inválido.', 400);
  const department = String(body.department || 'reception');
  if (!(SERVICE_DEPARTMENTS as readonly string[]).includes(department)) throw new AppError('Setor inválido.', 400);

  const availableFrom = readTime(body.availableFrom, 'Horário inicial');
  const availableTo = readTime(body.availableTo, 'Horário final');
  if (!!availableFrom !== !!availableTo) throw new AppError('Informe o horário inicial e o final, ou deixe os dois vazios.', 400);
  if (availableFrom && availableFrom === availableTo) throw new AppError('O horário inicial e o final não podem ser iguais.', 400);

  const propertyIds = readList(body.propertyIds, 'Empreendimentos', (n) => n > 0);
  if (propertyIds) {
    const rows = await AppDataSource.query(`SELECT id FROM properties WHERE deleted_at IS NULL AND id IN (${propertyIds.map(() => '?').join(',')})`, propertyIds);
    if (rows.length !== propertyIds.length) throw new AppError('Um dos empreendimentos selecionados não existe mais.', 400);
  }
  const days = readList(body.availableDays, 'Dias da semana', (n) => n >= 0 && n <= 6);

  return {
    name,
    description: readText(body.description, 160),
    icon,
    department,
    priority: body.priority === 'high' ? 'high' : 'normal',
    property_ids: propertyIds ? JSON.stringify(propertyIds) : null,
    audience: body.audience === 'guest' ? 'guest' : 'all',
    ask_quantity: body.askQuantity === true ? 1 : 0,
    max_quantity: body.askQuantity === true ? readInteger(body.maxQuantity ?? 10, 'Quantidade máxima', 1, 99) : 1,
    ask_time: body.askTime === true ? 1 : 0,
    ask_photo: body.askPhoto === true ? 1 : 0,
    require_description: body.requireDescription === true ? 1 : 0,
    description_placeholder: readText(body.descriptionPlaceholder, 160) || null,
    eta_minutes: body.etaMinutes == null || body.etaMinutes === '' ? null : readInteger(body.etaMinutes, 'Prazo médio', 1, 10080),
    available_days: days && days.length < 7 ? JSON.stringify(days) : null,
    available_from: availableFrom,
    available_to: availableTo,
    is_active: body.isActive === false ? 0 : 1,
  };
}

async function assertUniqueName(name: string, propertyIdsJson: string | null, ignoreId: number | null) {
  const rows = await AppDataSource.query(
    `SELECT id, property_ids FROM guest_services WHERE deleted_at IS NULL AND name = ? AND id <> ?`,
    [name, ignoreId ?? 0],
  );
  const mine = parseNumbers(propertyIdsJson);
  const conflict = rows.some((row: any) => {
    const theirs = parseNumbers(row.property_ids);
    return !mine || !theirs || mine.some((id) => theirs.includes(id));
  });
  if (conflict) throw new AppError(`Já existe um serviço chamado "${name}" para este empreendimento.`, 409);
}

export const GuestServiceCatalog = {
  async list(): Promise<GuestServiceWithStats[]> {
    await ensureAppSchema();
    const rows = await AppDataSource.query(`
      SELECT s.*, st.total, st.open_count, st.avg_minutes, st.last_request_at
      FROM guest_services s
      LEFT JOIN (
        SELECT service_id, COUNT(*) AS total,
               SUM(status IN ('received','in_progress')) AS open_count,
               AVG(CASE WHEN status = 'resolved' THEN TIMESTAMPDIFF(MINUTE, created_at, updated_at) END) AS avg_minutes,
               MAX(created_at) AS last_request_at
        FROM app_requests
        WHERE service_id IS NOT NULL AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
        GROUP BY service_id
      ) st ON st.service_id = s.id
      WHERE s.deleted_at IS NULL
      ORDER BY s.sort_order ASC, s.id ASC
    `);
    return rows.map((row: any) => ({
      ...mapRow(row),
      stats: {
        total: Number(row.total) || 0,
        open: Number(row.open_count) || 0,
        avgResolutionMinutes: row.avg_minutes != null ? Math.round(Number(row.avg_minutes)) : null,
        lastRequestAt: row.last_request_at || null,
      },
    }));
  },

  async find(id: number): Promise<GuestService> {
    await ensureAppSchema();
    const rows = await AppDataSource.query(`SELECT * FROM guest_services WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
    if (!rows?.length) throw new AppError('Serviço não encontrado.', 404);
    return mapRow(rows[0]);
  },

  async create(body: Input, userId: number | null): Promise<GuestService> {
    await ensureAppSchema();
    const data = await parseInput(body);
    await assertUniqueName(data.name, data.property_ids, null);
    const last = await AppDataSource.query(`SELECT COALESCE(MAX(sort_order), 0) AS last FROM guest_services WHERE deleted_at IS NULL`);
    const row = { ...data, sort_order: Number(last[0].last) + 10, created_by: userId, updated_by: userId };
    const columns = Object.keys(row);
    const result = await AppDataSource.query(
      `INSERT INTO guest_services (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      Object.values(row),
    );
    return this.find(Number(result.insertId));
  },

  async update(id: number, body: Input, userId: number | null): Promise<GuestService> {
    await this.find(id);
    const data = await parseInput(body);
    await assertUniqueName(data.name, data.property_ids, id);
    const row = { ...data, updated_by: userId };
    await AppDataSource.query(
      `UPDATE guest_services SET ${Object.keys(row).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...Object.values(row), id],
    );
    return this.find(id);
  },

  async setActive(id: number, active: boolean, userId: number | null): Promise<GuestService> {
    await this.find(id);
    await AppDataSource.query(`UPDATE guest_services SET is_active = ?, updated_by = ? WHERE id = ?`, [active ? 1 : 0, userId, id]);
    return this.find(id);
  },

  async reorder(rawIds: unknown): Promise<void> {
    await ensureAppSchema();
    const ids = Array.isArray(rawIds) ? rawIds.map(Number) : [];
    if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length || !ids.every((n) => Number.isInteger(n) && n > 0)) {
      throw new AppError('Ordem inválida.', 400);
    }
    await AppDataSource.query(
      `UPDATE guest_services SET sort_order = CASE id ${ids.map(() => 'WHEN ? THEN ?').join(' ')} ELSE sort_order END
       WHERE id IN (${ids.map(() => '?').join(',')})`,
      [...ids.flatMap((id, index) => [id, (index + 1) * 10]), ...ids],
    );
  },

  /** Exclusão lógica: as solicitações antigas mantêm nome e histórico. */
  async remove(id: number, userId: number | null): Promise<void> {
    await this.find(id);
    await AppDataSource.query(`UPDATE guest_services SET deleted_at = NOW(), is_active = 0, updated_by = ? WHERE id = ?`, [userId, id]);
  },

  /** Lista que o app mostra para um empreendimento. */
  async listForApp(propertyId: number) {
    await ensureAppSchema();
    const rows = await AppDataSource.query(
      `SELECT * FROM guest_services WHERE deleted_at IS NULL AND is_active = 1 ORDER BY sort_order ASC, id ASC`,
    );
    return (rows.map(mapRow) as GuestService[])
      .filter((service) => appliesTo(service, propertyId))
      .map((s) => ({
        id: s.id, name: s.name, description: s.description, icon: s.icon, audience: s.audience, askQuantity: s.askQuantity,
        maxQuantity: s.maxQuantity, askTime: s.askTime, askPhoto: s.askPhoto, requireDescription: s.requireDescription,
        descriptionPlaceholder: s.descriptionPlaceholder, etaMinutes: s.etaMinutes, availableDays: s.availableDays,
        availableFrom: s.availableFrom, availableTo: s.availableTo, availableNow: isAvailableNow(s),
      }));
  },

  /** Valida se o serviço pode ser pedido agora por este perfil e empreendimento. */
  async assertRequestable(id: number, propertyId: number, isGuest: boolean): Promise<GuestService> {
    const service = await this.find(id);
    if (!service.isActive || !appliesTo(service, propertyId)) throw new AppError('Este serviço não está mais disponível. Atualize a tela.', 409);
    if (service.audience === 'guest' && !isGuest) throw new AppError('Entre com sua conta de hóspede para pedir este serviço.', 403);
    if (!isAvailableNow(service)) throw new AppError('Este serviço está fora do horário de atendimento.', 409);
    return service;
  },
};
