import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { AppDataSource } from '@/config/database';
import { env } from '@/config/env';

export type ApiKeyEnvironment = 'production' | 'sandbox';

export interface ApiKeyRecord {
  id: number;
  uuid: string;
  name: string;
  description: string | null;
  environment: ApiKeyEnvironment;
  keyPrefix: string;
  keyLast4: string;
  permissions: string[];
  propertyIds: number[] | null;
  allowedIps: string[] | null;
  requireUserToken: boolean;
  rateLimit: number;
  isActive: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  totalRequests: number;
  rotatedAt: string | null;
  hasSecret: boolean;
  revealedAt: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function mapApiKeyRow(row: Record<string, any>): ApiKeyRecord {
  const propertyIds = parseJson<number[] | null>(row.property_ids, null);
  const allowedIps = parseJson<string[] | null>(row.allowed_ips, null);
  return {
    id: Number(row.id),
    uuid: String(row.uuid),
    name: String(row.name),
    description: row.description ?? null,
    environment: row.environment === 'sandbox' ? 'sandbox' : 'production',
    keyPrefix: String(row.key_prefix),
    keyLast4: String(row.key_last4),
    permissions: parseJson<string[]>(row.permissions, []),
    propertyIds: Array.isArray(propertyIds) && propertyIds.length ? propertyIds.map(Number) : null,
    allowedIps: Array.isArray(allowedIps) && allowedIps.length ? allowedIps.map(String) : null,
    requireUserToken: Number(row.require_user_token) === 1,
    rateLimit: Number(row.rate_limit) || 120,
    isActive: Number(row.is_active) === 1,
    expiresAt: toIso(row.expires_at),
    lastUsedAt: toIso(row.last_used_at),
    lastUsedIp: row.last_used_ip ?? null,
    totalRequests: Number(row.total_requests) || 0,
    rotatedAt: toIso(row.rotated_at),
    hasSecret: Boolean(row.secret_enc),
    revealedAt: toIso(row.revealed_at),
    createdBy: row.created_by != null ? Number(row.created_by) : null,
    createdByName: row.created_by_name ?? null,
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

export function hashApiKey(plain: string): string {
  return crypto.createHash('sha256').update(plain).digest('hex');
}

export function generateApiKey(environment: ApiKeyEnvironment) {
  const plain = `usk_${environment === 'sandbox' ? 'test' : 'live'}_${crypto.randomBytes(24).toString('base64url')}`;
  return {
    plain,
    hash: hashApiKey(plain),
    prefix: plain.slice(0, 13),
    last4: plain.slice(-4),
  };
}

function vaultKey(): Buffer {
  const base = process.env.API_KEY_VAULT_SECRET || env.JWT_SECRET;
  return crypto.createHmac('sha256', base).update('unistays-api-key-vault').digest();
}

export function encryptApiKeySecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(':');
}

/** Retorna null se o segredo foi cifrado com outra chave de cofre (ex.: outro ambiente). */
export function decryptApiKeySecret(stored: string): string | null {
  const [version, iv, tag, data] = String(stored || '').split(':');
  if (version !== 'v1' || !iv || !tag || !data) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export async function findApiKeyByPlain(plain: string): Promise<ApiKeyRecord | null> {
  const rows = await AppDataSource.query(
    `SELECT * FROM api_keys WHERE key_hash = ? AND deleted_at IS NULL LIMIT 1`,
    [hashApiKey(plain)],
  );
  return rows?.[0] ? mapApiKeyRow(rows[0]) : null;
}

const windows = new Map<number, { start: number; count: number }>();

export function consumeRateLimit(keyId: number, limit: number) {
  const now = Date.now();
  const current = windows.get(keyId);
  const window = current && now - current.start < 60_000 ? current : { start: now, count: 0 };
  window.count += 1;
  windows.set(keyId, window);
  return {
    allowed: window.count <= limit,
    remaining: Math.max(0, limit - window.count),
    resetSeconds: Math.ceil((window.start + 60_000 - now) / 1000),
  };
}

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_FAILURES = 5;
const loginFailures = new Map<string, { first: number; count: number }>();

export function loginLockout(bucket: string): number {
  const entry = loginFailures.get(bucket);
  if (!entry) return 0;
  const elapsed = Date.now() - entry.first;
  if (elapsed >= LOGIN_WINDOW_MS) {
    loginFailures.delete(bucket);
    return 0;
  }
  return entry.count >= LOGIN_MAX_FAILURES ? Math.ceil((LOGIN_WINDOW_MS - elapsed) / 1000) : 0;
}

export function registerLoginFailure(bucket: string) {
  const now = Date.now();
  const entry = loginFailures.get(bucket);
  if (!entry || now - entry.first >= LOGIN_WINDOW_MS) {
    loginFailures.set(bucket, { first: now, count: 1 });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(bucket: string) {
  loginFailures.delete(bucket);
}

export function normalizeIp(ip: string | undefined | null): string {
  return String(ip || '').replace(/^::ffff:/, '').trim();
}

export function ipAllowed(ip: string, allowed: string[] | null): boolean {
  if (!allowed?.length) return true;
  const value = normalizeIp(ip);
  return allowed.some((rule) => {
    const entry = rule.trim();
    if (!entry) return false;
    if (entry.endsWith('*')) return value.startsWith(entry.slice(0, -1));
    return entry === value;
  });
}

export type PublicPrincipalType = 'staff' | 'guest';

export interface PublicTokenPayload {
  sub: number;
  typ: PublicPrincipalType;
  kid: number;
  use: 'access' | 'refresh';
}

const ACCESS_TTL_SECONDS = 60 * 60;
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30;

function publicSecret(use: 'access' | 'refresh'): string {
  const base = use === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET;
  return crypto.createHmac('sha256', base).update(`unistays-public-api:${use}`).digest('hex');
}

export function issuePublicTokens(principal: { id: number; type: PublicPrincipalType }, keyId: number) {
  const base = { sub: principal.id, typ: principal.type, kid: keyId };
  const accessToken = jwt.sign({ ...base, use: 'access' }, publicSecret('access'), {
    expiresIn: ACCESS_TTL_SECONDS,
    audience: 'unistays-public-api',
  });
  const refreshToken = jwt.sign({ ...base, use: 'refresh' }, publicSecret('refresh'), {
    expiresIn: REFRESH_TTL_SECONDS,
    audience: 'unistays-public-api',
  });
  return {
    tokenType: 'Bearer',
    accessToken,
    expiresIn: ACCESS_TTL_SECONDS,
    refreshToken,
    refreshExpiresIn: REFRESH_TTL_SECONDS,
  };
}

export function verifyPublicToken(token: string, use: 'access' | 'refresh'): PublicTokenPayload {
  const payload = jwt.verify(token, publicSecret(use), {
    audience: 'unistays-public-api',
  }) as unknown as PublicTokenPayload;
  if (payload.use !== use) throw new Error('Tipo de token inválido');
  return payload;
}

export function logApiRequest(entry: {
  requestId: string;
  apiKeyId: number | null;
  endpointId: string | null;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ip: string;
  userAgent: string | null;
  error: string | null;
}) {
  void (async () => {
    try {
      await AppDataSource.query(
        `INSERT INTO api_request_logs
          (request_id, api_key_id, endpoint_id, method, path, status_code, duration_ms, ip, user_agent, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.requestId,
          entry.apiKeyId,
          entry.endpointId,
          entry.method,
          entry.path.slice(0, 255),
          entry.statusCode,
          Math.max(0, Math.round(entry.durationMs)),
          entry.ip.slice(0, 64),
          entry.userAgent ? entry.userAgent.slice(0, 255) : null,
          entry.error ? entry.error.slice(0, 255) : null,
        ],
      );
      if (entry.apiKeyId) {
        await AppDataSource.query(
          `UPDATE api_keys
           SET last_used_at = NOW(), last_used_ip = ?, total_requests = total_requests + 1
           WHERE id = ?`,
          [entry.ip.slice(0, 64), entry.apiKeyId],
        );
      }
    } catch (error) {
      console.error('[publicApi] Falha ao registrar log:', error);
    }
  })();
}
