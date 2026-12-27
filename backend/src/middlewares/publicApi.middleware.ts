import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { AppDataSource } from '@/config/database';
import { matchPublicEndpoint, type PublicApiEndpoint } from '@/services/publicApi/catalog';
import {
  consumeRateLimit,
  findApiKeyByPlain,
  ipAllowed,
  logApiRequest,
  normalizeIp,
  verifyPublicToken,
  type ApiKeyRecord,
  type PublicPrincipalType,
} from '@/services/publicApi/apiKeyService';

export interface PublicApiRequest extends Request {
  apiKey?: ApiKeyRecord;
  apiEndpoint?: PublicApiEndpoint;
  principal?: { type: PublicPrincipalType; id: number };
  guestId?: number;
}

export class PublicApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function sendPublicError(res: Response, status: number, code: string, message: string) {
  res.locals.publicApiError = `${code}: ${message}`;
  res.status(status).json({
    success: false,
    error: { code, message, requestId: (res.locals.requestId as string) || undefined },
  });
}

export function publicApiLogger(req: PublicApiRequest, res: Response, next: NextFunction) {
  const started = process.hrtime.bigint();
  const incoming = String(req.get('x-request-id') || '').trim();
  const requestId = /^[\w-]{8,64}$/.test(incoming) ? incoming.slice(0, 36) : randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    if (req.method === 'OPTIONS') return;
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    logApiRequest({
      requestId,
      apiKeyId: req.apiKey?.id ?? null,
      endpointId: req.apiEndpoint?.id ?? null,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
      ip: normalizeIp(req.ip),
      userAgent: req.get('user-agent') || null,
      error: res.statusCode >= 400 ? (res.locals.publicApiError as string) || null : null,
    });
  });
  next();
}

export async function publicApiGuard(req: PublicApiRequest, res: Response, next: NextFunction) {
  try {
    const endpoint = matchPublicEndpoint(req.method, req.path);
    if (!endpoint) {
      sendPublicError(res, 404, 'endpoint_not_found', `Endpoint ${req.method} ${req.path} não existe nesta versão da API.`);
      return;
    }
    req.apiEndpoint = endpoint;

    const plain = String(req.get('x-api-key') || '').trim();
    if (!plain) {
      sendPublicError(res, 401, 'missing_api_key', 'Envie a chave no cabeçalho X-API-Key.');
      return;
    }

    const key = await findApiKeyByPlain(plain);
    if (!key) {
      sendPublicError(res, 401, 'invalid_api_key', 'Chave de API inválida ou revogada.');
      return;
    }
    req.apiKey = key;

    if (!key.isActive) {
      sendPublicError(res, 403, 'api_key_inactive', 'Esta chave de API está desativada.');
      return;
    }
    if (key.expiresAt && new Date(key.expiresAt).getTime() < Date.now()) {
      sendPublicError(res, 403, 'api_key_expired', 'Esta chave de API expirou.');
      return;
    }
    if (!ipAllowed(req.ip || '', key.allowedIps)) {
      sendPublicError(res, 403, 'ip_not_allowed', `IP ${normalizeIp(req.ip)} não autorizado para esta chave.`);
      return;
    }

    const limit = consumeRateLimit(key.id, key.rateLimit);
    res.setHeader('X-RateLimit-Limit', String(key.rateLimit));
    res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
    res.setHeader('X-RateLimit-Reset', String(limit.resetSeconds));
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.resetSeconds));
      sendPublicError(res, 429, 'rate_limited', `Limite de ${key.rateLimit} requisições por minuto atingido.`);
      return;
    }

    if (!endpoint.alwaysAllowed && !key.permissions.includes(endpoint.id)) {
      sendPublicError(
        res,
        403,
        'permission_denied',
        `A chave não tem permissão para ${endpoint.method} ${endpoint.path}.`,
      );
      return;
    }

    const needsToken = endpoint.auth === 'guest' || (endpoint.auth === 'user' && key.requireUserToken);
    if (needsToken) {
      const header = String(req.get('authorization') || '');
      if (!header.startsWith('Bearer ')) {
        sendPublicError(
          res,
          401,
          'missing_token',
          endpoint.auth === 'guest'
            ? 'Este endpoint exige o token do hóspede (Authorization: Bearer). Use POST /auth/login com type "guest".'
            : 'Esta chave exige o token do usuário (Authorization: Bearer). Use POST /auth/login com type "staff".',
        );
        return;
      }
      let payload;
      try {
        payload = verifyPublicToken(header.slice(7).trim(), 'access');
      } catch {
        sendPublicError(res, 401, 'invalid_token', 'Token inválido ou expirado. Renove em POST /auth/refresh.');
        return;
      }
      if (payload.kid !== key.id) {
        sendPublicError(res, 401, 'token_key_mismatch', 'O token foi emitido para outra chave de API.');
        return;
      }
      const expected: PublicPrincipalType = endpoint.auth === 'guest' ? 'guest' : 'staff';
      if (payload.typ !== expected) {
        sendPublicError(
          res,
          403,
          'wrong_principal',
          expected === 'guest' ? 'Endpoint exclusivo para hóspedes.' : 'Endpoint exclusivo para usuários do gerenciador.',
        );
        return;
      }
      if (expected === 'staff') {
        const users = await AppDataSource.query(
          `SELECT id FROM users WHERE id = ? AND status = 'active' AND deleted_at IS NULL LIMIT 1`,
          [payload.sub],
        );
        if (!users?.length) {
          sendPublicError(res, 401, 'user_inactive', 'Usuário inativo ou removido.');
          return;
        }
      }
      req.principal = { type: payload.typ, id: Number(payload.sub) };
      if (payload.typ === 'guest') req.guestId = Number(payload.sub);
    }

    if (key.environment === 'sandbox' && endpoint.mutates) {
      res.status(200).json({
        success: true,
        simulated: true,
        data: {
          endpoint: endpoint.id,
          message: 'Chave sandbox: requisição validada, nenhuma alteração foi gravada.',
        },
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
}

export function publicApiErrorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;
  if (err instanceof PublicApiError) {
    sendPublicError(res, err.statusCode, err.code, err.message);
    return;
  }
  const status = Number(err?.statusCode) || 500;
  if (status >= 500) console.error('[publicApi] Erro:', err);
  sendPublicError(
    res,
    status,
    status >= 500 ? 'internal_error' : 'request_error',
    status >= 500 ? 'Erro interno ao processar a requisição.' : String(err?.message || 'Requisição inválida.'),
  );
}
