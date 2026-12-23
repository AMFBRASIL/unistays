import dns from 'dns/promises';
import net from 'net';
import { AppError } from '@/middlewares/error.middleware';

export interface SelfmartConnectionTestInput {
  baseUrl: string;
  apiToken: string;
}

export interface SelfmartConnectionTestResult {
  reachable: boolean;
  authenticated: boolean;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  endpoint: string;
  message: string;
}

const TEST_PATH = '/admin/stores?page=1&limit=1';
const TIMEOUT_MS = 12000;

const sanitizeBaseUrl = (value: string): string => value.trim().replace(/\/+$/, '');

const buildStoresEndpoint = (parsed: URL, apiPrefix = false): string => {
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const prefix = apiPrefix && !basePath.endsWith('/api') ? `${basePath}/api` : basePath;
  return `${parsed.origin}${prefix}${TEST_PATH}`;
};

const looksLikeHtml = (contentType: string, body: string): boolean => {
  const type = contentType.toLowerCase();
  return type.includes('text/html') || body.trimStart().startsWith('<');
};

const parseJsonBody = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
};

const jsonIndicatesUnauthorized = (payload: unknown): boolean => {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as { error?: unknown; message?: unknown };
  const text = `${record.error || ''} ${record.message || ''}`.toLowerCase();
  return text.includes('unauthorized') || text.includes('unauthenticated') || text.includes('invalid token');
};

const isPrivateIp = (ip: string): boolean => {
  if (ip === '::1' || ip === '0.0.0.0') return true;
  if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) {
    return true;
  }
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const normalized = ip.toLowerCase();
  return (
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80:')
  );
};

const assertPublicHttpsUrl = async (baseUrl: string): Promise<URL> => {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new AppError('Informe uma URL válida da API Selfmart', 400);
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError('A URL da Selfmart precisa usar HTTPS', 400);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === '0.0.0.0'
  ) {
    throw new AppError('A URL da Selfmart precisa apontar para um host público', 400);
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new AppError('A URL da Selfmart precisa apontar para um host público', 400);
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new AppError('Não foi possível resolver o domínio da API Selfmart', 400);
  }
  if (!records.length || records.some((record) => isPrivateIp(record.address))) {
    throw new AppError('A URL da Selfmart resolve para um endereço interno', 400);
  }

  return parsed;
};

const describeNetworkError = (error: unknown): string => {
  const err = error as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = err?.cause?.code || '';
  const detail = `${code} ${err?.cause?.message || err?.message || ''}`.toLowerCase();

  if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || detail.includes('timeout')) {
    return 'A API Selfmart não respondeu a tempo.';
  }
  if (code === 'CERT_HAS_EXPIRED' || detail.includes('certificate has expired')) {
    return 'A API respondeu, mas o certificado HTTPS está expirado.';
  }
  if (
    code === 'ERR_TLS_CERT_ALTNAME_INVALID' ||
    detail.includes('altname') ||
    detail.includes('hostname/ip does not match')
  ) {
    return 'A API respondeu, mas o certificado HTTPS não corresponde ao domínio informado.';
  }
  if (code === 'ENOTFOUND' || detail.includes('getaddrinfo')) {
    return 'Não foi possível resolver o domínio da API Selfmart.';
  }
  if (code === 'ECONNREFUSED') {
    return 'A API Selfmart recusou a conexão.';
  }
  if (detail.includes('unable to verify') || detail.includes('certificate')) {
    return 'A API está no ar, mas o certificado HTTPS não pôde ser validado.';
  }
  return 'Não foi possível acessar a API Selfmart.';
};

export async function testSelfmartConnection(
  input: SelfmartConnectionTestInput,
): Promise<SelfmartConnectionTestResult> {
  const baseUrl = sanitizeBaseUrl(input.baseUrl || '');
  const apiToken = (input.apiToken || '').trim();

  if (!baseUrl) throw new AppError('Informe a URL da API Selfmart', 400);
  if (!apiToken) throw new AppError('Informe o token Bearer da Selfmart', 400);

  const parsed = await assertPublicHttpsUrl(baseUrl);
  const started = Date.now();

  const probe = async (endpoint: string) => {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        Accept: 'application/json',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.text();
    return {
      endpoint,
      status: response.status,
      contentType: response.headers.get('content-type') || '',
      body,
    };
  };

  const interpret = (
    probeResult: { endpoint: string; status: number; contentType: string; body: string },
    latencyMs: number,
  ): SelfmartConnectionTestResult => {
    const { endpoint, status, contentType, body } = probeResult;

    if (status >= 300 && status < 400) {
      return {
        reachable: true,
        authenticated: false,
        ok: false,
        status,
        latencyMs,
        endpoint,
        message: 'A API respondeu com redirecionamento. Confira a URL base.',
      };
    }

    if (looksLikeHtml(contentType, body)) {
      return {
        reachable: true,
        authenticated: false,
        ok: false,
        status,
        latencyMs,
        endpoint,
        message: 'A URL respondeu, mas devolveu uma página web em vez da API Selfmart.',
      };
    }

    const payload = parseJsonBody(body);
    if (status === 401 || status === 403 || jsonIndicatesUnauthorized(payload)) {
      return {
        reachable: true,
        authenticated: false,
        ok: false,
        status,
        latencyMs,
        endpoint,
        message: 'A API está acessível, mas a chave informada foi recusada.',
      };
    }

    if (status >= 200 && status < 300 && payload !== null) {
      return {
        reachable: true,
        authenticated: true,
        ok: true,
        status,
        latencyMs,
        endpoint,
        message: 'API acessível e chave válida.',
      };
    }

    if (status >= 200 && status < 300) {
      return {
        reachable: true,
        authenticated: false,
        ok: false,
        status,
        latencyMs,
        endpoint,
        message: 'A URL respondeu, mas o retorno não é JSON da API Selfmart.',
      };
    }

    return {
      reachable: true,
      authenticated: false,
      ok: false,
      status,
      latencyMs,
      endpoint,
      message: `A API respondeu com status ${status}. A consulta de lojas falhou.`,
    };
  };

  try {
    const primaryEndpoint = buildStoresEndpoint(parsed);
    let probeResult = await probe(primaryEndpoint);
    let result = interpret(probeResult, Date.now() - started);

    const canFallbackToApi =
      looksLikeHtml(probeResult.contentType, probeResult.body) &&
      !parsed.pathname.replace(/\/+$/, '').endsWith('/api');

    if (canFallbackToApi) {
      const fallbackEndpoint = buildStoresEndpoint(parsed, true);
      probeResult = await probe(fallbackEndpoint);
      const fallbackResult = interpret(probeResult, Date.now() - started);
      if (fallbackResult.ok || fallbackResult.status === 401 || fallbackResult.status === 403) {
        result = {
          ...fallbackResult,
          message: fallbackResult.ok
            ? `API acessível e chave válida em ${parsed.origin}/api.`
            : fallbackResult.message,
        };
      } else if (!fallbackResult.ok && fallbackResult.reachable && !looksLikeHtml(probeResult.contentType, probeResult.body)) {
        result = fallbackResult;
      }
    }

    return result;
  } catch (error) {
    return {
      reachable: false,
      authenticated: false,
      ok: false,
      status: null,
      latencyMs: Date.now() - started,
      endpoint: buildStoresEndpoint(parsed),
      message: describeNetworkError(error),
    };
  }
}
