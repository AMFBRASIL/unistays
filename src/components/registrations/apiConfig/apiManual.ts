import type { ApiKeyItem, PublicApiCatalog, PublicApiEndpointInfo } from "@/lib/api";
import { ACTION_LABEL, AUTH_LABEL, buildCurl, sampleBody } from "./apiConfigShared";

export interface ManualOptions {
  catalog: PublicApiCatalog;
  baseUrl: string;
  appName: string;
  key: ApiKeyItem | null;
  secret: string | null;
  onlyAllowed: boolean;
  propertyNames: string[];
  generatedBy?: string | null;
  /** Pré-visualização: a chave completa entra só no arquivo final. */
  previewMask?: boolean;
}

type Block =
  | { t: "h2" | "h3" | "h4"; text: string; id?: string }
  | { t: "p"; text: string }
  | { t: "ul"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "code"; lang: string; code: string }
  | { t: "note"; text: string; tone?: "info" | "warn" };

const ERROR_CODES: Array<[string, string, string]> = [
  ["400", "missing_fields", "Campos obrigatórios ausentes no corpo"],
  ["400", "invalid_type · invalid_date · invalid_range · range_too_large", "Parâmetro em formato inválido (datas YYYY-MM-DD; calendário até 62 dias)"],
  ["400", "invalid_status · invalid_category · invalid_priority · invalid_description", "Valor fora da lista permitida"],
  ["400", "invalid_property · invalid_reservation · no_active_stay", "Referência inválida ou hóspede sem estadia ativa"],
  ["401", "missing_api_key · invalid_api_key", "Cabeçalho X-API-Key ausente, incorreto ou chave revogada"],
  ["401", "missing_token · invalid_token", "Authorization: Bearer ausente, inválido ou expirado — renove em /auth/refresh"],
  ["401", "token_key_mismatch", "O token foi emitido com outra chave de API"],
  ["401", "invalid_credentials", "E-mail/senha ou dados da reserva incorretos"],
  ["401", "user_inactive · principal_inactive", "Usuário ou hóspede desativado"],
  ["403", "api_key_inactive · api_key_expired", "Chave desligada ou vencida"],
  ["403", "permission_denied", "Endpoint não liberado para esta chave"],
  ["403", "ip_not_allowed · property_not_allowed", "IP ou propriedade fora do escopo da chave"],
  ["403", "wrong_principal", "Token de staff usado em endpoint de hóspede (ou o contrário)"],
  ["404", "endpoint_not_found · reservation_not_found · request_not_found", "Rota ou registro inexistente"],
  ["409", "invalid_status · no_active_stay", "Transição de status não permitida no momento"],
  ["429", "rate_limited", "Limite de requisições por minuto atingido — respeite Retry-After"],
  ["429", "too_many_attempts", "5 logins errados em 15 minutos — aguarde"],
  ["500", "internal_error", "Falha no servidor — informe o requestId ao suporte"],
];

const HEADERS: Array<[string, string, string]> = [
  ["X-API-Key", "Requisição", "Obrigatório em todas as chamadas"],
  ["Authorization", "Requisição", "Bearer <accessToken> nos endpoints de usuário e hóspede"],
  ["Content-Type", "Requisição", "application/json em POST/PUT/PATCH"],
  ["X-Request-Id", "Ambos", "Opcional na requisição (8–64 caracteres); sempre devolvido na resposta"],
  ["X-RateLimit-Limit / Remaining / Reset", "Resposta", "Limite por minuto, restantes e segundos até zerar"],
  ["Retry-After", "Resposta", "Segundos para tentar de novo após 429"],
];

function endpointList(opts: ManualOptions): PublicApiEndpointInfo[] {
  const { catalog, key, onlyAllowed } = opts;
  if (!key || !onlyAllowed) return catalog.endpoints;
  return catalog.endpoints.filter((e) => e.alwaysAllowed || key.permissions.includes(e.id));
}

function isAllowed(endpoint: PublicApiEndpointInfo, key: ApiKeyItem | null) {
  return !key || endpoint.alwaysAllowed || key.permissions.includes(endpoint.id);
}

function needsBearer(endpoint: PublicApiEndpointInfo, key: ApiKeyItem | null) {
  if (endpoint.auth === "guest") return true;
  if (endpoint.auth === "user") return key ? key.requireUserToken : true;
  return false;
}

function anchor(endpoint: PublicApiEndpointInfo) {
  return `ep-${endpoint.id.replace(/[^a-z0-9]+/gi, "-")}`;
}

function keyValue(opts: ManualOptions) {
  if (opts.secret) return opts.secret;
  if (opts.key) return `${opts.key.keyPrefix}••••••••${opts.key.keyLast4}`;
  return "SUA_CHAVE_AQUI";
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function buildBlocks(opts: ManualOptions): Block[] {
  const { catalog, baseUrl, key } = opts;
  const endpoints = endpointList(opts);
  const apiKey = keyValue(opts);
  const blocks: Block[] = [];
  const push = (...items: Block[]) => blocks.push(...items);
  const sandbox = key?.environment === "sandbox";

  push(
    {
      t: "p",
      text: `Guia para o app **${opts.appName || "parceiro"}** consumir a API pública da Unistays. Gerado em ${formatDate(new Date().toISOString())}${opts.generatedBy ? ` por ${opts.generatedBy}` : ""}.`,
    },
    {
      t: "table",
      head: ["Item", "Valor"],
      rows: [
        ["URL base", `\`${baseUrl}\``],
        ["Versão", catalog.version],
        ["Formato", "JSON (UTF-8) sobre HTTPS"],
        ["Datas", "`YYYY-MM-DD` (ex.: 2026-12-27); data/hora em ISO 8601"],
        ["Valores", "Número em reais com 2 casas (ex.: 149.9)"],
        ["Endpoints neste manual", String(endpoints.length)],
      ],
    },
  );

  push({ t: "h2", text: "1. Credenciais de acesso", id: "credenciais" });
  if (key) {
    push({
      t: "table",
      head: ["Campo", "Valor"],
      rows: [
        ["Chave (X-API-Key)", `\`${apiKey}\``],
        ["Nome", key.name],
        ["Ambiente", sandbox ? "Sandbox (alterações são simuladas, nada é gravado)" : "Produção"],
        ["Endpoints liberados", `${key.permissions.length} de ${catalog.endpoints.filter((e) => !e.alwaysAllowed).length} (+ /me sempre liberado)`],
        ["Propriedades", opts.propertyNames.length ? opts.propertyNames.join(", ") : "Todas"],
        ["IPs permitidos", key.allowedIps?.length ? key.allowedIps.join(", ") : "Qualquer IP"],
        ["Limite", `${key.rateLimit} requisições por minuto`],
        ["Token de usuário", key.requireUserToken ? "Obrigatório nos endpoints de gestor" : "Dispensado nos endpoints de gestor (só a chave)"],
        ["Validade", key.expiresAt ? `Até ${formatDate(key.expiresAt)}` : "Sem data de expiração"],
        ["Status", key.isActive ? "Ativa" : "Desligada — ative antes de usar"],
      ],
    });
    if (!opts.secret && !opts.previewMask) {
      push({
        t: "note",
        tone: "warn",
        text: "A chave completa não foi incluída neste documento. Copie-a na tela Configuração de API e envie por um canal seguro.",
      });
    }
  } else {
    push({
      t: "note",
      text: "Nenhuma chave selecionada. Substitua `SUA_CHAVE_AQUI` pela chave criada em Configuração de API.",
    });
  }
  push({
    t: "note",
    tone: "warn",
    text: "Trate a chave como senha: não publique em repositórios nem em logs. Em apps mobile/web ela pode ser extraída do pacote; por isso libere só os endpoints necessários, limite propriedades e rotacione se houver vazamento.",
  });

  push(
    { t: "h2", text: "2. Autenticação", id: "autenticacao" },
    {
      t: "p",
      text: "A API usa duas camadas: a **chave de API** identifica o app e define o que ele pode acessar; o **token de sessão** (JWT) identifica quem está usando o app — um usuário do gerenciador (staff) ou um hóspede.",
    },
    { t: "h3", text: "2.1 Chave de API (todas as chamadas)" },
    { t: "p", text: "Envie a chave no cabeçalho `X-API-Key`. Valide a configuração chamando `GET /me`:" },
    { t: "code", lang: "bash", code: `curl "${baseUrl}/me" \\\n  -H "X-API-Key: ${apiKey}"` },
    { t: "h3", text: "2.2 Login de usuário do gerenciador (staff)" },
    {
      t: "code",
      lang: "bash",
      code: `curl -X POST "${baseUrl}/auth/login" \\\n  -H "X-API-Key: ${apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"staff","email":"gestor@empresa.com","password":"sua-senha"}'`,
    },
    { t: "h3", text: "2.3 Login de hóspede" },
    { t: "p", text: "Com e-mail e senha do portal do hóspede:" },
    { t: "code", lang: "json", code: `{ "type": "guest", "email": "hospede@email.com", "password": "senha" }` },
    { t: "p", text: "Ou sem senha, com os dados da reserva:" },
    {
      t: "code",
      lang: "json",
      code: `{ "type": "guest", "reservationCode": "RES-000123", "lastName": "Silva", "checkInDate": "2026-12-27" }`,
    },
    { t: "h3", text: "2.4 Resposta do login" },
    {
      t: "code",
      lang: "json",
      code: JSON.stringify(
        {
          success: true,
          data: {
            tokenType: "Bearer",
            accessToken: "eyJhbGciOi...",
            expiresIn: 3600,
            refreshToken: "eyJhbGciOi...",
            refreshExpiresIn: 2592000,
            principal: { type: "staff", id: 12, name: "Maria Gestora", email: "gestor@empresa.com" },
          },
        },
        null,
        2,
      ),
    },
    {
      t: "ul",
      items: [
        "`accessToken` vale **1 hora** — envie em `Authorization: Bearer <accessToken>`.",
        "`refreshToken` vale **30 dias** — use em `POST /auth/refresh` para obter um novo par antes de expirar ou ao receber `401 invalid_token`.",
        "Os tokens ficam presos à chave que fez o login (`token_key_mismatch` se usados com outra chave).",
        "Token de staff só acessa endpoints de gestor; token de hóspede só os de hóspede (`wrong_principal`).",
        "5 logins errados em 15 minutos bloqueiam novas tentativas (`429 too_many_attempts`).",
      ],
    },
    { t: "h3", text: "2.5 Renovar o token" },
    {
      t: "code",
      lang: "bash",
      code: `curl -X POST "${baseUrl}/auth/refresh" \\\n  -H "X-API-Key: ${apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"refreshToken":"<refreshToken>"}'`,
    },
    { t: "h3", text: "2.6 Fluxo recomendado no app" },
    {
      t: "ul",
      items: [
        "Guarde a chave na configuração do app (variável de ambiente/build), nunca digitada pelo usuário.",
        "Na abertura, chame `GET /me` para validar a chave e descobrir permissões e limite.",
        "Faça login (`/auth/login`) e guarde `accessToken` e `refreshToken` em armazenamento seguro (Keychain/Keystore).",
        "Envie `X-API-Key` + `Authorization: Bearer` em toda chamada protegida.",
        "Ao receber `401 invalid_token`, chame `/auth/refresh` uma vez e repita a requisição; se falhar, volte para o login.",
        "Ao receber `429`, espere os segundos de `Retry-After` antes de tentar de novo.",
      ],
    },
  );

  push(
    { t: "h2", text: "3. Padrão das respostas", id: "respostas" },
    { t: "p", text: "Sucesso:" },
    { t: "code", lang: "json", code: `{ "success": true, "data": { } }` },
    { t: "p", text: "Listas paginadas trazem `pagination`:" },
    {
      t: "code",
      lang: "json",
      code: `{ "success": true, "data": [ ], "pagination": { "page": 1, "limit": 20, "total": 134, "pages": 7 } }`,
    },
    { t: "p", text: "Erro (sempre com `code` estável para tratar no app e `requestId` para suporte):" },
    {
      t: "code",
      lang: "json",
      code: `{ "success": false, "error": { "code": "permission_denied", "message": "A chave não tem permissão para GET /reservations.", "requestId": "9b1f…" } }`,
    },
    {
      t: "p",
      text: "Com chave **sandbox**, endpoints que alteram dados devolvem `200` com `simulated: true` e nada é gravado:",
    },
    {
      t: "code",
      lang: "json",
      code: `{ "success": true, "simulated": true, "data": { "endpoint": "guest.orders.create", "message": "Chave sandbox: requisição validada, nenhuma alteração foi gravada." } }`,
    },
  );

  push(
    { t: "h2", text: "4. Cabeçalhos", id: "cabecalhos" },
    { t: "table", head: ["Cabeçalho", "Onde", "Uso"], rows: HEADERS.map(([a, b, c]) => [`\`${a}\``, b, c]) },
    { t: "h2", text: "5. Códigos de erro", id: "erros" },
    { t: "table", head: ["HTTP", "code", "Quando acontece"], rows: ERROR_CODES.map(([a, b, c]) => [a, `\`${b}\``, c]) },
  );

  push({ t: "h2", text: "6. Endpoints", id: "endpoints" });
  push({
    t: "table",
    head: ["Método", "Caminho", "Resumo", "Autenticação", ...(key && !opts.onlyAllowed ? ["Nesta chave"] : [])],
    rows: endpoints.map((e) => [
      e.method,
      `\`${e.path}\``,
      e.summary,
      needsBearer(e, key) ? (e.auth === "guest" ? "Chave + token hóspede" : "Chave + token usuário") : "Somente chave",
      ...(key && !opts.onlyAllowed ? [isAllowed(e, key) ? "Liberado" : "Não liberado"] : []),
    ]),
  });

  for (const module of catalog.modules) {
    const items = endpoints.filter((e) => e.module === module.id);
    if (!items.length) continue;
    push({ t: "h3", text: module.name }, { t: "p", text: module.description });
    for (const endpoint of items) {
      push({ t: "h4", text: `${endpoint.method} ${endpoint.path} — ${endpoint.summary}`, id: anchor(endpoint) });
      push({ t: "p", text: endpoint.description });
      const meta: string[] = [
        `**Autenticação:** ${needsBearer(endpoint, key) ? AUTH_LABEL[endpoint.auth] : "Somente chave"}`,
        `**Permissão:** ${endpoint.alwaysAllowed ? "sempre liberado" : `\`${endpoint.id}\` (${ACTION_LABEL[endpoint.action]})`}`,
        `**Altera dados:** ${endpoint.mutates ? "sim (simulado em sandbox)" : "não"}`,
      ];
      if (key && !isAllowed(endpoint, key)) meta.push("**Atenção:** não liberado para esta chave (retorna 403 permission_denied).");
      if (endpoint.path.includes("{id}")) meta.push("**Parâmetro de rota:** `{id}` — identificador numérico do registro.");
      push({ t: "ul", items: meta });
      if (endpoint.query?.length) {
        push({ t: "table", head: ["Query", "Descrição"], rows: endpoint.query.map((q) => [`\`${q}\``, queryHint(q)]) });
      }
      if (endpoint.body) {
        push({ t: "table", head: ["Campo (JSON)", "Tipo / valores"], rows: Object.entries(endpoint.body).map(([f, type]) => [`\`${f}\``, type]) });
        const sample = sampleBody(endpoint);
        if (sample) push({ t: "code", lang: "json", code: JSON.stringify(sample, null, 2) });
      }
      push({ t: "code", lang: "bash", code: buildCurl(baseUrl, endpoint, apiKey) });
    }
  }

  push(
    { t: "h2", text: "7. Exemplo de cliente (TypeScript)", id: "cliente" },
    { t: "p", text: "Cliente mínimo com renovação automática do token, pronto para React Native, Expo ou web:" },
    { t: "code", lang: "ts", code: clientSample(baseUrl, apiKey) },
    { t: "h2", text: "8. Checklist de integração", id: "checklist" },
    {
      t: "ul",
      items: [
        "`GET /me` retorna `success: true` com o nome da chave.",
        "Login de staff e/ou hóspede devolve `accessToken` e `refreshToken`.",
        "Chamada protegida sem Bearer retorna `401 missing_token` (tratado no app).",
        "Renovação com `/auth/refresh` funciona e substitui os dois tokens.",
        "Erros exibem `error.message` ao usuário e registram `requestId`.",
        "`429` respeita `Retry-After`.",
        sandbox ? "Testes feitos em sandbox; trocar para a chave de produção antes de publicar." : "Validar primeiro com uma chave sandbox antes de usar dados reais.",
      ],
    },
    {
      t: "p",
      text: "Cada chamada aparece em **Configuração de API → Logs** com status, tempo e `requestId`, o que ajuda a depurar o app.",
    },
  );

  return blocks;
}

function queryHint(name: string) {
  const hints: Record<string, string> = {
    propertyId: "ID da propriedade (limitado às propriedades da chave)",
    status: "Filtro por status",
    from: "Data inicial YYYY-MM-DD",
    to: "Data final YYYY-MM-DD",
    date: "Data YYYY-MM-DD",
    search: "Busca por texto (nome, código…)",
    page: "Página (começa em 1)",
    limit: "Itens por página",
  };
  return hints[name] || "Opcional";
}

function clientSample(baseUrl: string, apiKey: string) {
  return `const BASE_URL = "${baseUrl}";
const API_KEY = "${apiKey}"; // guarde em variável de ambiente

let accessToken: string | null = null;
let refreshToken: string | null = null;

async function call<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": API_KEY,
      ...(accessToken ? { Authorization: \`Bearer \${accessToken}\` } : {}),
      ...init.headers,
    },
  });
  const json = await res.json();
  if (res.status === 401 && json?.error?.code === "invalid_token" && refreshToken && retry) {
    await refresh();
    return call<T>(path, init, false);
  }
  if (!json.success) throw Object.assign(new Error(json.error?.message), json.error);
  return json.data as T;
}

export async function login(email: string, password: string, type: "staff" | "guest" = "staff") {
  const data = await call<{ accessToken: string; refreshToken: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ type, email, password }),
  });
  accessToken = data.accessToken;
  refreshToken = data.refreshToken;
  return data;
}

async function refresh() {
  const data = await call<{ accessToken: string; refreshToken: string }>(
    "/auth/refresh",
    { method: "POST", body: JSON.stringify({ refreshToken }) },
    false,
  );
  accessToken = data.accessToken;
  refreshToken = data.refreshToken;
}

// Exemplo: const reservas = await call("/reservations?status=confirmed&page=1");`;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inlineHtml(value: string) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function title(opts: ManualOptions) {
  return `Manual de integração — Unistays API ${opts.catalog.version}${opts.appName ? ` · ${opts.appName}` : ""}`;
}

export function buildManualMarkdown(opts: ManualOptions): string {
  const lines: string[] = [`# ${title(opts)}`, ""];
  for (const block of buildBlocks(opts)) {
    switch (block.t) {
      case "h2":
        lines.push(`## ${block.text}`, "");
        break;
      case "h3":
        lines.push(`### ${block.text}`, "");
        break;
      case "h4":
        lines.push(`#### ${block.text}`, "");
        break;
      case "p":
        lines.push(block.text, "");
        break;
      case "note":
        lines.push(`> ${block.tone === "warn" ? "**Atenção:** " : ""}${block.text}`, "");
        break;
      case "ul":
        lines.push(...block.items.map((item) => `- ${item}`), "");
        break;
      case "table":
        lines.push(
          `| ${block.head.join(" | ")} |`,
          `| ${block.head.map(() => "---").join(" | ")} |`,
          ...block.rows.map((row) => `| ${row.map((cell) => cell.replace(/\|/g, "\\|")).join(" | ")} |`),
          "",
        );
        break;
      case "code":
        lines.push("```" + block.lang, block.code, "```", "");
        break;
    }
  }
  return lines.join("\n");
}

export function buildManualHtml(opts: ManualOptions): string {
  const blocks = buildBlocks(opts);
  const toc = blocks
    .filter((b): b is Extract<Block, { t: "h2" }> => b.t === "h2" && !!b.id)
    .map((b) => `<li><a href="#${b.id}">${escapeHtml(b.text)}</a></li>`)
    .join("");
  const body = blocks
    .map((block) => {
      switch (block.t) {
        case "h2":
        case "h3":
        case "h4":
          return `<${block.t}${block.id ? ` id="${block.id}"` : ""}>${inlineHtml(block.text)}</${block.t}>`;
        case "p":
          return `<p>${inlineHtml(block.text)}</p>`;
        case "note":
          return `<div class="note ${block.tone || "info"}">${inlineHtml(block.text)}</div>`;
        case "ul":
          return `<ul>${block.items.map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</ul>`;
        case "table":
          return `<table><thead><tr>${block.head.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${block.rows
            .map((row) => `<tr>${row.map((cell) => `<td>${inlineHtml(cell)}</td>`).join("")}</tr>`)
            .join("")}</tbody></table>`;
        case "code":
          return `<pre><code>${escapeHtml(block.code)}</code></pre>`;
      }
    })
    .join("\n");

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title(opts))}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.6 -apple-system, "Segoe UI", Inter, Roboto, Arial, sans-serif; color: #18181b; background: #fff; }
  main { max-width: 920px; margin: 0 auto; padding: 40px 32px 64px; }
  header { border-bottom: 3px solid #18181b; padding-bottom: 16px; margin-bottom: 24px; }
  header .brand { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #71717a; font-weight: 600; }
  h1 { font-size: 26px; margin: 4px 0 0; }
  h2 { font-size: 19px; margin: 36px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #e4e4e7; }
  h3 { font-size: 16px; margin: 26px 0 8px; }
  h4 { font-size: 13.5px; margin: 22px 0 6px; padding: 8px 12px; background: #f4f4f5; border-left: 3px solid #18181b; border-radius: 4px; font-family: ui-monospace, Menlo, Consolas, monospace; }
  p { margin: 6px 0 10px; }
  ul { margin: 6px 0 12px; padding-left: 20px; }
  li { margin: 3px 0; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; background: #f4f4f5; padding: 1px 5px; border-radius: 4px; word-break: break-all; }
  pre { background: #18181b; color: #e4e4e7; padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-size: 11.5px; line-height: 1.55; page-break-inside: avoid; white-space: pre-wrap; word-break: break-all; }
  pre code { background: none; padding: 0; color: inherit; font-size: inherit; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 12.5px; page-break-inside: auto; }
  th { text-align: left; background: #18181b; color: #fff; font-weight: 600; padding: 7px 10px; }
  td { border-bottom: 1px solid #e4e4e7; padding: 6px 10px; vertical-align: top; }
  tr { page-break-inside: avoid; }
  .note { border-radius: 8px; padding: 10px 14px; margin: 10px 0 14px; font-size: 13px; }
  .note.info { background: #f4f4f5; border: 1px solid #e4e4e7; }
  .note.warn { background: #fffbeb; border: 1px solid #fde68a; color: #78350f; }
  nav { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 8px; padding: 12px 16px; margin: 16px 0 8px; }
  nav p { margin: 0 0 6px; font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: #71717a; }
  nav ol { margin: 0; padding-left: 0; list-style: none; columns: 2; }
  nav a { color: #18181b; text-decoration: none; }
  footer { margin-top: 48px; padding-top: 12px; border-top: 1px solid #e4e4e7; font-size: 11px; color: #a1a1aa; }
  @media print { main { padding: 0; } a { color: inherit; } h2 { page-break-after: avoid; } h4 { page-break-after: avoid; } }
</style>
</head>
<body>
<main>
  <header>
    <div class="brand">Unistays · API pública</div>
    <h1>${escapeHtml(title(opts))}</h1>
  </header>
  <nav><p>Conteúdo</p><ol>${toc}</ol></nav>
  ${body}
  <footer>Documento gerado pela tela Configuração de API da Unistays. ${opts.secret ? "Contém a chave de acesso — compartilhe apenas com a equipe do app." : ""}</footer>
</main>
</body>
</html>`;
}

export function buildOpenApiSpec(opts: ManualOptions): Record<string, unknown> {
  const { catalog, baseUrl, key } = opts;
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of endpointList(opts)) {
    const operation: Record<string, unknown> = {
      operationId: endpoint.id,
      summary: endpoint.summary,
      description: endpoint.description,
      tags: [catalog.modules.find((m) => m.id === endpoint.module)?.name || endpoint.module],
      security: needsBearer(endpoint, key) ? [{ ApiKeyAuth: [], BearerAuth: [] }] : [{ ApiKeyAuth: [] }],
      parameters: [
        ...(endpoint.path.includes("{id}") ? [{ name: "id", in: "path", required: true, schema: { type: "integer" } }] : []),
        ...(endpoint.query || []).map((q) => ({ name: q, in: "query", required: false, description: queryHint(q), schema: { type: "string" } })),
      ],
      responses: {
        "200": { description: "Sucesso", content: { "application/json": { schema: { $ref: "#/components/schemas/Success" } } } },
        default: { description: "Erro", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    };
    if (endpoint.body) {
      const sample = sampleBody(endpoint);
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: Object.fromEntries(Object.entries(endpoint.body).map(([f, type]) => [f, { description: type }])),
            },
            ...(sample ? { example: sample } : {}),
          },
        },
      };
    }
    paths[endpoint.path] = { ...(paths[endpoint.path] || {}), [endpoint.method.toLowerCase()]: operation };
  }

  return {
    openapi: "3.0.3",
    info: {
      title: `Unistays API ${catalog.version}`,
      version: catalog.version,
      description: `${opts.appName ? `Gerado para ${opts.appName}. ` : ""}Envie X-API-Key em todas as chamadas e Authorization: Bearer nos endpoints de usuário/hóspede (obtido em POST /auth/login).`,
    },
    servers: [{ url: baseUrl }],
    tags: catalog.modules.map((m) => ({ name: m.name, description: m.description })),
    paths,
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key", ...(opts.secret ? { "x-example": opts.secret } : {}) },
        BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
      schemas: {
        Success: { type: "object", properties: { success: { type: "boolean", example: true }, data: {}, simulated: { type: "boolean" } } },
        Error: {
          type: "object",
          properties: {
            success: { type: "boolean", example: false },
            error: {
              type: "object",
              properties: { code: { type: "string" }, message: { type: "string" }, requestId: { type: "string" } },
            },
          },
        },
      },
    },
  };
}

export function manualFileBase(opts: Pick<ManualOptions, "appName" | "key">) {
  const slug = (opts.appName || opts.key?.name || "app")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `unistays-api-manual-${slug || "app"}`;
}
