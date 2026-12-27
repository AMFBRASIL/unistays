import { Resolver } from 'dns/promises';
import https from 'https';
import type { IncomingHttpHeaders } from 'http';
import type { PeerCertificate, TLSSocket } from 'tls';
import { PUBLIC_API_VERSION, publicApiBaseUrl } from './catalog';

export type DomainStepStatus = 'ok' | 'warn' | 'error';

export interface DomainCheckStep {
  id: 'dns' | 'ssl' | 'api';
  status: DomainStepStatus;
  title: string;
  detail: string;
}

export interface DomainCheckResult {
  host: string;
  baseUrl: string;
  checkedAt: string;
  overall: 'online' | 'partial' | 'offline';
  steps: DomainCheckStep[];
  dns: { addresses: string[]; cname: string[]; cloudflare: boolean; rootDomain: string; rootAddresses: string[] };
  tls: { valid: boolean; subject: string | null; altNames: string[]; issuer: string | null; validTo: string | null; error: string | null };
  api: { statusCode: number | null; latencyMs: number | null; version: string | null; servedBy: string | null };
  hints: string[];
}

interface ProbeResult {
  statusCode: number | null;
  headers: IncomingHttpHeaders;
  body: string;
  cert: PeerCertificate | null;
  latencyMs: number;
  errorCode: string | null;
  errorMessage: string | null;
}

const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];

function ipToInt(ip: string) {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function isCloudflareIp(ip: string) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  const value = ipToInt(ip);
  return CLOUDFLARE_V4.some((cidr) => {
    const [base, bits] = cidr.split('/');
    const mask = bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0;
    return (value & mask) === (ipToInt(base) & mask);
  });
}

function probe(url: string, insecure: boolean, timeoutMs = 8000): Promise<ProbeResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    let cert: PeerCertificate | null = null;
    const done = (partial: Partial<ProbeResult>) =>
      resolve({
        statusCode: null,
        headers: {},
        body: '',
        cert,
        latencyMs: Date.now() - started,
        errorCode: null,
        errorMessage: null,
        ...partial,
      });

    const req = https.get(
      url,
      {
        agent: false,
        rejectUnauthorized: !insecure,
        timeout: timeoutMs,
        headers: { 'User-Agent': 'Unistays-DomainCheck/1.0', Accept: 'application/json, text/html;q=0.9, */*;q=0.8' },
      },
      (res) => {
        const socket = res.socket as TLSSocket;
        if (typeof socket.getPeerCertificate === 'function') cert = socket.getPeerCertificate();
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (body.length < 65536) body += chunk;
        });
        res.on('end', () => done({ statusCode: res.statusCode ?? null, headers: res.headers, body }));
      },
    );
    req.on('socket', (socket) => {
      socket.on('secureConnect', () => {
        const tlsSocket = socket as TLSSocket;
        if (typeof tlsSocket.getPeerCertificate === 'function') cert = tlsSocket.getPeerCertificate();
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('Tempo esgotado'), { code: 'ETIMEDOUT' })));
    req.on('error', (error: NodeJS.ErrnoException) => done({ errorCode: error.code || 'ERROR', errorMessage: error.message }));
  });
}

async function probeFollowing(url: string, insecure: boolean): Promise<ProbeResult> {
  let current = url;
  let result = await probe(current, insecure);
  for (let hop = 0; hop < 3; hop += 1) {
    const location = result.headers.location;
    if (!result.statusCode || result.statusCode < 300 || result.statusCode >= 400 || !location) break;
    current = new URL(location, current).toString();
    const next = await probe(current, insecure);
    result = { ...next, cert: next.cert || result.cert, latencyMs: result.latencyMs + next.latencyMs };
  }
  return result;
}

function certNames(cert: PeerCertificate | null) {
  if (!cert || !Object.keys(cert).length) return { subject: null, altNames: [] as string[], issuer: null, validTo: null };
  const altNames = String(cert.subjectaltname || '')
    .split(',')
    .map((s) => s.trim().replace(/^DNS:/, ''))
    .filter(Boolean);
  const first = (value: unknown): string | null => {
    const item = Array.isArray(value) ? value[0] : value;
    return item ? String(item) : null;
  };
  return {
    subject: first(cert.subject?.CN),
    altNames,
    issuer: first(cert.issuer?.O) || first(cert.issuer?.CN),
    validTo: cert.valid_to ? new Date(cert.valid_to).toISOString() : null,
  };
}

function htmlTitle(body: string) {
  return body.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.trim() || null;
}

const CLOUDFLARE_STATUS: Record<number, string> = {
  520: 'A Cloudflare recebeu uma resposta inválida do servidor (520).',
  521: 'O servidor recusou a conexão vinda da Cloudflare (521). Verifique se o Nginx está no ar.',
  522: 'A Cloudflare não conseguiu conectar ao servidor a tempo (522). Verifique firewall e porta 443.',
  523: 'A Cloudflare não alcança a origem (523). Confira o IP do registro DNS.',
  524: 'A origem demorou demais para responder (524).',
  525: 'Falha no handshake SSL entre Cloudflare e servidor (525). Emita o certificado no servidor ou use o modo SSL "Full".',
  526: 'O certificado da origem é inválido para a Cloudflare (526, modo "Full (strict)"). Emita um certificado para o subdomínio no servidor.',
};

export async function runDomainCheck(): Promise<DomainCheckResult> {
  const baseUrl = publicApiBaseUrl();
  const host = new URL(baseUrl).hostname;
  const rootDomain = host.split('.').slice(1).join('.');
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  resolver.setServers(['1.1.1.1', '8.8.8.8']);

  const [a, cname, rootA] = await Promise.allSettled([
    resolver.resolve4(host),
    resolver.resolveCname(host),
    rootDomain ? resolver.resolve4(rootDomain) : Promise.resolve([] as string[]),
  ]);
  const addresses = a.status === 'fulfilled' ? a.value : [];
  const cnames = cname.status === 'fulfilled' ? cname.value : [];
  const rootAddresses = rootA.status === 'fulfilled' ? rootA.value : [];
  const cloudflare = addresses.some(isCloudflareIp);

  const steps: DomainCheckStep[] = [];
  const hints: string[] = [];

  if (!addresses.length) {
    steps.push({
      id: 'dns',
      status: 'error',
      title: 'DNS não encontrado',
      detail: `Nenhum registro A/CNAME para ${host} nos resolvedores públicos (1.1.1.1 e 8.8.8.8). Se acabou de criar, aguarde a propagação.`,
    });
    hints.push(`Na Cloudflare, crie um registro A "api" apontando para o IP do servidor da Unistays.`);
  } else if (cloudflare) {
    steps.push({
      id: 'dns',
      status: 'ok',
      title: 'DNS ativo com proxy da Cloudflare',
      detail: `${host} resolve para IPs da Cloudflare (${addresses.join(', ')}). O tráfego passa pela nuvem laranja até o servidor.`,
    });
  } else {
    const sameServer = rootAddresses.length > 0 && addresses.some((ip) => rootAddresses.includes(ip));
    steps.push({
      id: 'dns',
      status: sameServer || !rootAddresses.length || rootAddresses.some(isCloudflareIp) ? 'ok' : 'warn',
      title: 'DNS propagado',
      detail: sameServer
        ? `${host} aponta para ${addresses.join(', ')}, o mesmo servidor de ${rootDomain} (somente DNS, nuvem cinza).`
        : `${host} aponta para ${addresses.join(', ')}${rootAddresses.length ? `; ${rootDomain} aponta para ${rootAddresses.join(', ')}` : ''}.`,
    });
  }

  const strict = addresses.length ? await probeFollowing(`${baseUrl}/`, false) : null;
  let names = certNames(strict?.cert ?? null);
  let tlsError: string | null = null;
  let effective = strict;

  if (!strict) {
    steps.push({ id: 'ssl', status: 'error', title: 'SSL não verificado', detail: 'Sem DNS, não há como testar o certificado.' });
  } else if (!strict.errorCode) {
    const days = names.validTo ? Math.ceil((new Date(names.validTo).getTime() - Date.now()) / 86_400_000) : null;
    steps.push({
      id: 'ssl',
      status: days != null && days < 15 ? 'warn' : 'ok',
      title: 'Certificado SSL válido',
      detail: `Emitido por ${names.issuer || 'autoridade desconhecida'} para ${names.subject || host}${days != null ? `, expira em ${days} dias` : ''}.`,
    });
  } else {
    const insecure = await probeFollowing(`${baseUrl}/`, true);
    effective = insecure.errorCode ? null : insecure;
    const presented = certNames(insecure.cert);
    if (presented.subject || presented.altNames.length) names = presented;
    const presentedNames = [...new Set([presented.subject, ...presented.altNames].filter(Boolean))].slice(0, 4).join(', ');
    const code = strict.errorCode;
    if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
      tlsError = 'Certificado de outro domínio';
      steps.push({
        id: 'ssl',
        status: 'error',
        title: 'Certificado não cobre o subdomínio',
        detail: `O servidor apresentou o certificado de ${presentedNames || 'outro site'}, que não inclui ${host}. O Nginx ainda não tem um site para este subdomínio e caiu no site padrão.`,
      });
      hints.push(`No aaPanel/Nginx, crie o site ${host} com proxy reverso para o Node da Unistays (o mesmo destino de ${rootDomain}).`);
      hints.push(`Emita o certificado Let's Encrypt para ${host} no próprio site. Com proxy da Cloudflare ligado, use o modo SSL "Full (strict)".`);
    } else if (code === 'CERT_HAS_EXPIRED') {
      tlsError = 'Certificado expirado';
      steps.push({ id: 'ssl', status: 'error', title: 'Certificado expirado', detail: `Renove o certificado de ${host} no servidor.` });
    } else if (/SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(code)) {
      tlsError = 'Certificado não confiável';
      steps.push({ id: 'ssl', status: 'error', title: 'Certificado não confiável', detail: `O certificado de ${host} é autoassinado ou com cadeia incompleta (${code}).` });
    } else if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ECONNRESET') {
      tlsError = 'Porta 443 indisponível';
      steps.push({
        id: 'ssl',
        status: 'error',
        title: 'HTTPS não responde',
        detail: `A porta 443 de ${addresses[0]} ${code === 'ETIMEDOUT' ? 'não respondeu a tempo' : 'recusou a conexão'} (${code}).`,
      });
    } else {
      tlsError = code;
      steps.push({ id: 'ssl', status: 'error', title: 'Falha na conexão segura', detail: `${strict.errorMessage || code}` });
    }
  }

  let version: string | null = null;
  let servedBy: string | null = null;
  if (!effective) {
    steps.push({ id: 'api', status: 'error', title: 'API não alcançada', detail: 'Corrija as etapas anteriores para a API responder neste domínio.' });
  } else {
    servedBy = (effective.headers.server as string | undefined) || null;
    let json: any = null;
    try {
      json = JSON.parse(effective.body);
    } catch {
      json = null;
    }
    version = json?.data?.version ? String(json.data.version) : null;
    const status = effective.statusCode ?? 0;
    if (version) {
      steps.push({
        id: 'api',
        status: strict?.errorCode ? 'warn' : 'ok',
        title: `API Unistays respondendo (${version})`,
        detail: `HTTP ${status} em ${effective.latencyMs} ms${servedBy ? ` via ${servedBy}` : ''}.${strict?.errorCode ? ' Funciona só ignorando o certificado; corrija o SSL.' : ''}`,
      });
    } else if (CLOUDFLARE_STATUS[status]) {
      steps.push({ id: 'api', status: 'error', title: `Erro ${status} da Cloudflare`, detail: CLOUDFLARE_STATUS[status] });
    } else {
      const title = htmlTitle(effective.body);
      steps.push({
        id: 'api',
        status: 'error',
        title: title ? 'Outro site respondeu neste domínio' : `Resposta inesperada (HTTP ${status})`,
        detail: title
          ? `Em vez da API, o servidor devolveu a página "${title}". O Nginx está usando o site padrão para ${host}.`
          : `O endereço respondeu HTTP ${status} sem o JSON da API ${PUBLIC_API_VERSION}.`,
      });
      if (!hints.length) hints.push(`Confira se o site ${host} no Nginx faz proxy para o Node da Unistays e se o Node está no ar.`);
    }
  }

  const overall = steps.every((s) => s.status === 'ok') ? 'online' : steps[0]?.status === 'error' ? 'offline' : 'partial';

  return {
    host,
    baseUrl,
    checkedAt: new Date().toISOString(),
    overall,
    steps,
    dns: { addresses, cname: cnames, cloudflare, rootDomain, rootAddresses },
    tls: { valid: !!strict && !strict.errorCode, ...names, error: tlsError },
    api: { statusCode: effective?.statusCode ?? null, latencyMs: effective?.latencyMs ?? null, version, servedBy },
    hints,
  };
}
