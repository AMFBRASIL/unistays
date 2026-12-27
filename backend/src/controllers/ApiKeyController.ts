import { Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '@/config/database';
import { AuthRequest } from '@/middlewares/auth.middleware';
import { AppError } from '@/middlewares/error.middleware';
import {
  PUBLIC_API_ENDPOINTS,
  PUBLIC_API_MODULES,
  PUBLIC_API_VERSION,
  publicApiBaseUrl,
  sanitizePermissions,
} from '@/services/publicApi/catalog';
import {
  decryptApiKeySecret,
  encryptApiKeySecret,
  generateApiKey,
  hashApiKey,
  mapApiKeyRow,
  type ApiKeyEnvironment,
} from '@/services/publicApi/apiKeyService';
import { ensureApiKeySchema } from '@/services/publicApi/ensureApiKeySchema';
import { runDomainCheck } from '@/services/publicApi/domainCheck';

interface ApiKeyInput {
  name: string;
  description: string | null;
  environment: ApiKeyEnvironment;
  permissions: string[];
  propertyIds: number[] | null;
  allowedIps: string[] | null;
  requireUserToken: boolean;
  rateLimit: number;
  expiresAt: string | null;
}

function parseInput(body: any, partial = false): Partial<ApiKeyInput> {
  const out: Partial<ApiKeyInput> = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (name.length < 3) throw new AppError('Informe um nome com pelo menos 3 caracteres.', 400);
    out.name = name.slice(0, 120);
  }
  if (body.description !== undefined) {
    const description = String(body.description || '').trim();
    out.description = description ? description.slice(0, 500) : null;
  }
  if (!partial || body.environment !== undefined) {
    out.environment = body.environment === 'sandbox' ? 'sandbox' : 'production';
  }
  if (!partial || body.permissions !== undefined) {
    const permissions = sanitizePermissions(body.permissions);
    if (!permissions.length) throw new AppError('Selecione pelo menos um endpoint permitido.', 400);
    out.permissions = permissions;
  }
  if (body.propertyIds !== undefined) {
    const ids = Array.isArray(body.propertyIds)
      ? [...new Set(body.propertyIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))]
      : [];
    out.propertyIds = ids.length ? (ids as number[]) : null;
  }
  if (body.allowedIps !== undefined) {
    const list = Array.isArray(body.allowedIps)
      ? body.allowedIps
      : String(body.allowedIps || '').split(/[\s,;]+/);
    const ips = [...new Set(list.map((ip: unknown) => String(ip).trim()).filter(Boolean))] as string[];
    const invalid = ips.find((ip) => !/^[0-9a-fA-F:.*]+$/.test(ip));
    if (invalid) throw new AppError(`IP inválido: ${invalid}`, 400);
    out.allowedIps = ips.length ? ips.slice(0, 50) : null;
  }
  if (body.requireUserToken !== undefined) out.requireUserToken = Boolean(body.requireUserToken);
  if (body.rateLimit !== undefined) {
    const rate = Math.floor(Number(body.rateLimit));
    if (!Number.isFinite(rate) || rate < 10 || rate > 10000) {
      throw new AppError('Limite por minuto deve ficar entre 10 e 10.000.', 400);
    }
    out.rateLimit = rate;
  }
  if (body.expiresAt !== undefined) {
    if (!body.expiresAt) {
      out.expiresAt = null;
    } else {
      const date = new Date(String(body.expiresAt));
      if (Number.isNaN(date.getTime())) throw new AppError('Data de expiração inválida.', 400);
      if (date.getTime() < Date.now()) throw new AppError('A expiração deve ser uma data futura.', 400);
      out.expiresAt = date.toISOString().slice(0, 19).replace('T', ' ');
    }
  }
  return out;
}

async function loadKey(id: number) {
  const rows = await AppDataSource.query(
    `SELECT k.*, u.name AS created_by_name
       FROM api_keys k LEFT JOIN users u ON u.id = k.created_by
      WHERE k.id = ? AND k.deleted_at IS NULL LIMIT 1`,
    [id],
  );
  if (!rows?.length) throw new AppError('Chave de API não encontrada.', 404);
  return mapApiKeyRow(rows[0]);
}

function keyId(req: AuthRequest): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('ID inválido.', 400);
  return id;
}

export class ApiKeyController {
  async catalog(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({
        success: true,
        data: {
          baseUrl: publicApiBaseUrl(),
          version: PUBLIC_API_VERSION,
          modules: PUBLIC_API_MODULES,
          endpoints: PUBLIC_API_ENDPOINTS,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async domainCheck(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: await runDomainCheck() });
    } catch (error) {
      next(error);
    }
  }

  async list(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureApiKeySchema();
      const rows = await AppDataSource.query(
        `SELECT k.*, u.name AS created_by_name,
                (SELECT COUNT(*) FROM api_request_logs l
                  WHERE l.api_key_id = k.id AND l.created_at >= CURDATE()) AS requests_today,
                (SELECT COUNT(*) FROM api_request_logs l
                  WHERE l.api_key_id = k.id AND l.created_at >= CURDATE() AND l.status_code >= 400) AS errors_today
           FROM api_keys k LEFT JOIN users u ON u.id = k.created_by
          WHERE k.deleted_at IS NULL
          ORDER BY k.is_active DESC, k.created_at DESC`,
      );
      res.json({
        success: true,
        data: rows.map((row: any) => ({
          ...mapApiKeyRow(row),
          requestsToday: Number(row.requests_today) || 0,
          errorsToday: Number(row.errors_today) || 0,
        })),
      });
    } catch (error) {
      next(error);
    }
  }

  async stats(_req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureApiKeySchema();
      const [keys] = await AppDataSource.query(
        `SELECT COUNT(*) AS total,
                SUM(is_active = 1 AND (expires_at IS NULL OR expires_at > NOW())) AS active,
                SUM(is_active = 0) AS inactive,
                SUM(expires_at IS NOT NULL AND expires_at <= NOW()) AS expired,
                SUM(environment = 'sandbox') AS sandbox,
                SUM(is_active = 1 AND expires_at > NOW() AND expires_at <= DATE_ADD(NOW(), INTERVAL 14 DAY)) AS expiringSoon,
                SUM(is_active = 1 AND COALESCE(last_used_at, created_at) < DATE_SUB(NOW(), INTERVAL 30 DAY)) AS idle
           FROM api_keys WHERE deleted_at IS NULL`,
      );
      const dbStarted = Date.now();
      const [today] = await AppDataSource.query(
        `SELECT COUNT(*) AS requests, SUM(status_code >= 400) AS errors, SUM(status_code >= 500) AS serverErrors,
                SUM(status_code = 401 OR status_code = 403) AS denied, SUM(status_code = 429) AS throttled,
                COALESCE(ROUND(AVG(duration_ms)), 0) AS avgLatency, COALESCE(MAX(duration_ms), 0) AS maxLatency
           FROM api_request_logs WHERE created_at >= CURDATE()`,
      );
      const dbLatency = Date.now() - dbStarted;
      const series = await AppDataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS requests, SUM(status_code >= 400) AS errors
           FROM api_request_logs
          WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
          GROUP BY day ORDER BY day`,
      );
      const topEndpoints = await AppDataSource.query(
        `SELECT endpoint_id AS endpointId, COUNT(*) AS requests, SUM(status_code >= 400) AS errors,
                COALESCE(ROUND(AVG(duration_ms)), 0) AS avgLatency
           FROM api_request_logs
          WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND endpoint_id IS NOT NULL
          GROUP BY endpoint_id ORDER BY requests DESC LIMIT 6`,
      );

      const byDay = new Map<string, { requests: number; errors: number }>(
        series.map((row: any) => [row.day, { requests: Number(row.requests) || 0, errors: Number(row.errors) || 0 }]),
      );
      const last7Days = Array.from({ length: 7 }, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - index));
        const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return { day, ...(byDay.get(day) || { requests: 0, errors: 0 }) };
      });

      const requests = Number(today?.requests) || 0;
      const errors = Number(today?.errors) || 0;
      res.json({
        success: true,
        data: {
          baseUrl: publicApiBaseUrl(),
          keys: {
            total: Number(keys?.total) || 0,
            active: Number(keys?.active) || 0,
            inactive: Number(keys?.inactive) || 0,
            expired: Number(keys?.expired) || 0,
            sandbox: Number(keys?.sandbox) || 0,
            expiringSoon: Number(keys?.expiringSoon) || 0,
            idle: Number(keys?.idle) || 0,
          },
          today: {
            requests,
            errors,
            serverErrors: Number(today?.serverErrors) || 0,
            denied: Number(today?.denied) || 0,
            throttled: Number(today?.throttled) || 0,
            successRate: requests ? Math.round(((requests - errors) / requests) * 1000) / 10 : 100,
            avgLatency: Number(today?.avgLatency) || 0,
            maxLatency: Number(today?.maxLatency) || 0,
          },
          health: {
            database: 'ok',
            databaseLatency: dbLatency,
            serverTime: new Date().toISOString(),
            uptimeSeconds: Math.round(process.uptime()),
          },
          last7Days,
          topEndpoints: topEndpoints.map((row: any) => ({
            endpointId: row.endpointId,
            requests: Number(row.requests) || 0,
            errors: Number(row.errors) || 0,
            avgLatency: Number(row.avgLatency) || 0,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async logs(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureApiKeySchema();
      const where: string[] = ['1 = 1'];
      const params: unknown[] = [];
      if (req.query.keyId) {
        where.push('l.api_key_id = ?');
        params.push(Number(req.query.keyId) || 0);
      }
      if (req.query.status === 'errors') where.push('l.status_code >= 400');
      if (req.query.status === 'success') where.push('l.status_code < 400');
      const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
      const rows = await AppDataSource.query(
        `SELECT l.id, l.request_id AS requestId, l.user_agent AS userAgent, l.api_key_id AS apiKeyId, k.name AS keyName, k.key_prefix AS keyPrefix,
                l.endpoint_id AS endpointId, l.method, l.path, l.status_code AS statusCode,
                l.duration_ms AS durationMs, l.ip, l.error, l.created_at AS createdAt
           FROM api_request_logs l
           LEFT JOIN api_keys k ON k.id = l.api_key_id
          WHERE ${where.join(' AND ')}
          ORDER BY l.id DESC
          LIMIT ?`,
        [...params, limit],
      );
      res.json({
        success: true,
        data: rows.map((row: any) => ({
          ...row,
          id: Number(row.id),
          apiKeyId: row.apiKeyId != null ? Number(row.apiKeyId) : null,
          statusCode: Number(row.statusCode),
          durationMs: Number(row.durationMs) || 0,
        })),
      });
    } catch (error) {
      next(error);
    }
  }

  async create(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureApiKeySchema();
      const input = parseInput(req.body || {}) as ApiKeyInput;
      const generated = generateApiKey(input.environment);
      const result = await AppDataSource.query(
        `INSERT INTO api_keys
          (uuid, name, description, environment, key_prefix, key_hash, key_last4, secret_enc, permissions, property_ids,
           allowed_ips, require_user_token, rate_limit, is_active, expires_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          uuidv4(),
          input.name,
          input.description ?? null,
          input.environment,
          generated.prefix,
          generated.hash,
          generated.last4,
          encryptApiKeySecret(generated.plain),
          JSON.stringify(input.permissions),
          input.propertyIds ? JSON.stringify(input.propertyIds) : null,
          input.allowedIps ? JSON.stringify(input.allowedIps) : null,
          input.requireUserToken === false ? 0 : 1,
          input.rateLimit ?? 120,
          input.expiresAt ?? null,
          req.userId ?? null,
        ],
      );
      const key = await loadKey(Number(result.insertId));
      res.status(201).json({ success: true, data: { key, secret: generated.plain } });
    } catch (error) {
      next(error);
    }
  }

  async update(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = keyId(req);
      await loadKey(id);
      const input = parseInput(req.body || {}, true);
      const sets: string[] = [];
      const params: unknown[] = [];
      const push = (column: string, value: unknown) => {
        sets.push(`${column} = ?`);
        params.push(value);
      };
      if (input.name !== undefined) push('name', input.name);
      if (input.description !== undefined) push('description', input.description);
      if (input.permissions !== undefined) push('permissions', JSON.stringify(input.permissions));
      if (input.propertyIds !== undefined) push('property_ids', input.propertyIds ? JSON.stringify(input.propertyIds) : null);
      if (input.allowedIps !== undefined) push('allowed_ips', input.allowedIps ? JSON.stringify(input.allowedIps) : null);
      if (input.requireUserToken !== undefined) push('require_user_token', input.requireUserToken ? 1 : 0);
      if (input.rateLimit !== undefined) push('rate_limit', input.rateLimit);
      if (input.expiresAt !== undefined) push('expires_at', input.expiresAt);
      if (sets.length) {
        await AppDataSource.query(`UPDATE api_keys SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
      }
      res.json({ success: true, data: await loadKey(id) });
    } catch (error) {
      next(error);
    }
  }

  async setStatus(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = keyId(req);
      await loadKey(id);
      await AppDataSource.query(`UPDATE api_keys SET is_active = ? WHERE id = ?`, [req.body?.active ? 1 : 0, id]);
      res.json({ success: true, data: await loadKey(id) });
    } catch (error) {
      next(error);
    }
  }

  async rotate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = keyId(req);
      const current = await loadKey(id);
      const generated = generateApiKey(current.environment);
      await AppDataSource.query(
        `UPDATE api_keys
            SET key_prefix = ?, key_hash = ?, key_last4 = ?, secret_enc = ?, rotated_at = NOW(),
                revealed_at = NULL, revealed_by = NULL
          WHERE id = ?`,
        [generated.prefix, generated.hash, generated.last4, encryptApiKeySecret(generated.plain), id],
      );
      res.json({ success: true, data: { key: await loadKey(id), secret: generated.plain } });
    } catch (error) {
      next(error);
    }
  }

  async reveal(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = keyId(req);
      const rows = await AppDataSource.query(
        `SELECT key_hash, secret_enc FROM api_keys WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [id],
      );
      const row = rows?.[0];
      if (!row) throw new AppError('Chave de API não encontrada.', 404);
      if (!row.secret_enc) {
        throw new AppError('Esta chave foi criada antes do cofre de chaves. Rotacione para poder copiá-la daqui em diante.', 409);
      }
      const secret = decryptApiKeySecret(String(row.secret_enc));
      if (!secret || hashApiKey(secret) !== row.key_hash) {
        throw new AppError('Não foi possível abrir esta chave neste servidor (cofre diferente). Rotacione para gerar uma nova.', 409);
      }
      await AppDataSource.query(`UPDATE api_keys SET revealed_at = NOW(), revealed_by = ? WHERE id = ?`, [req.userId ?? null, id]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, data: { secret } });
    } catch (error) {
      next(error);
    }
  }

  async remove(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = keyId(req);
      await loadKey(id);
      await AppDataSource.query(`UPDATE api_keys SET is_active = 0, deleted_at = NOW() WHERE id = ?`, [id]);
      res.json({ success: true, data: { id } });
    } catch (error) {
      next(error);
    }
  }
}
