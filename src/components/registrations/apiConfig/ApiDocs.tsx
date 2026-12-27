import { useMemo, useState } from "react";
import { BookOpenText, ChevronDown, KeyRound, Lock, Search, ShieldCheck, TerminalSquare } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicApiCatalog, PublicApiEndpointInfo } from "@/lib/api";
import { ACTION_LABEL, AUTH_LABEL, CodeBlock, CopyButton, MethodBadge, buildCurl } from "./apiConfigShared";

const HEADERS: Array<[string, string]> = [
  ["X-API-Key", "Obrigatório em todas as chamadas"],
  ["Authorization", "Bearer <accessToken> nos endpoints de usuário e hóspede"],
  ["X-Request-Id", "Devolvido em toda resposta; envie o seu para rastrear a chamada nos logs"],
  ["X-RateLimit-Remaining", "Requisições restantes no minuto atual (com Limit e Reset)"],
  ["Retry-After", "Segundos para tentar de novo após 429"],
];

const ERRORS: Array<[string, string, string]> = [
  ["400", "missing_fields · invalid_*", "corpo ou parâmetros inválidos"],
  ["401", "missing_api_key · invalid_api_key", "chave ausente, incorreta ou revogada"],
  ["401", "missing_token · invalid_token", "Bearer ausente ou expirado"],
  ["403", "api_key_inactive · api_key_expired", "chave desligada ou vencida"],
  ["403", "permission_denied", "endpoint não liberado para a chave"],
  ["403", "ip_not_allowed · property_not_allowed", "IP ou propriedade fora do escopo"],
  ["409", "invalid_status", "transição de status não permitida"],
  ["429", "rate_limited", "limite por minuto atingido"],
  ["429", "too_many_attempts", "5 logins errados em 15 min"],
  ["500", "internal_error", "falha no servidor; informe o requestId"],
];

export function ApiDocs({
  catalog,
  baseUrl,
  onTry,
  onManual,
}: {
  catalog: PublicApiCatalog;
  baseUrl: string;
  onTry: (endpointId: string) => void;
  onManual?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [module, setModule] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return catalog.endpoints.filter(
      (e) =>
        (module === "all" || e.module === module) &&
        (!term || `${e.method} ${e.path} ${e.summary} ${e.description}`.toLowerCase().includes(term)),
    );
  }, [catalog.endpoints, module, search]);

  return (
    <div className="space-y-5">
      {onManual ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-zinc-900 p-4 text-white sm:flex-row sm:items-center">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
            <BookOpenText className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Manual de integração para o app</p>
            <p className="text-xs text-zinc-300">
              Autenticação, todos os endpoints, exemplos, erros e a chave de acesso em PDF, Markdown ou OpenAPI.
            </p>
          </div>
          <Button type="button" size="sm" variant="secondary" className="shrink-0 gap-1.5" onClick={onManual}>
            <BookOpenText className="h-3.5 w-3.5" /> Gerar manual
          </Button>
        </div>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-3">
        <InfoCard
          icon={KeyRound}
          title="1. Chave de API"
          text="Toda requisição envia o cabeçalho X-API-Key. A chave define quais endpoints e propriedades podem ser acessados."
        />
        <InfoCard
          icon={ShieldCheck}
          title="2. Token de sessão"
          text="Endpoints de gestor e hóspede pedem Authorization: Bearer, obtido em POST /auth/login e renovado em /auth/refresh."
        />
        <InfoCard
          icon={Lock}
          title="3. Respostas padronizadas"
          text='Sucesso em { "success": true, "data": … } e erros em { "success": false, "error": { code, message, requestId } }.'
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Cabeçalhos</p>
          <dl className="space-y-1.5 text-xs">
            {HEADERS.map(([name, text]) => (
              <div key={name} className="flex gap-3">
                <dt className="w-40 shrink-0 font-mono font-semibold text-zinc-900">{name}</dt>
                <dd className="text-zinc-500">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Códigos de erro</p>
          <dl className="space-y-1.5 text-xs">
            {ERRORS.map(([status, code, text]) => (
              <div key={code} className="flex gap-3">
                <dt className="w-10 shrink-0 font-mono font-bold text-zinc-900">{status}</dt>
                <dd className="min-w-0">
                  <code className="font-mono text-zinc-700">{code}</code>
                  <span className="text-zinc-500"> · {text}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar endpoint, método ou descrição…" className="h-10 pl-9" />
        </div>
      </div>
      <div className="-mt-1 flex flex-wrap gap-1.5">
        {[{ id: "all", name: "Todos" }, ...catalog.modules].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setModule(m.id)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              module === m.id ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200",
            )}
          >
            {m.name}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {filtered.map((endpoint) => (
          <EndpointDoc
            key={endpoint.id}
            endpoint={endpoint}
            baseUrl={baseUrl}
            moduleName={catalog.modules.find((m) => m.id === endpoint.module)?.name || endpoint.module}
            open={open === endpoint.id}
            onToggle={() => setOpen((prev) => (prev === endpoint.id ? null : endpoint.id))}
            onTry={() => onTry(endpoint.id)}
          />
        ))}
        {!filtered.length ? (
          <p className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-sm text-zinc-500">
            Nenhum endpoint encontrado para esta busca.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function InfoCard({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-gradient-to-br from-white to-zinc-50 p-4">
      <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
        <Icon className="h-4 w-4" />
      </div>
      <p className="text-sm font-semibold text-zinc-800">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{text}</p>
    </div>
  );
}

function EndpointDoc({
  endpoint,
  baseUrl,
  moduleName,
  open,
  onToggle,
  onTry,
}: {
  endpoint: PublicApiEndpointInfo;
  baseUrl: string;
  moduleName: string;
  open: boolean;
  onToggle: () => void;
  onTry: () => void;
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-white transition-shadow", open ? "border-zinc-300 shadow-sm" : "border-zinc-200")}>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <MethodBadge method={endpoint.method} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-sm font-semibold text-zinc-800">{endpoint.path}</span>
          <span className="block truncate text-xs text-zinc-500">{endpoint.summary}</span>
        </span>
        <span className="hidden rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 sm:inline">{moduleName}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-zinc-400 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-zinc-100 bg-zinc-50/60 p-4">
          <p className="text-sm text-zinc-600">{endpoint.description}</p>
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <Meta
              label="Permissão"
              value={endpoint.alwaysAllowed ? "Sempre liberado para qualquer chave" : `${moduleName} · ${ACTION_LABEL[endpoint.action]}`}
            />
            <Meta label="Autenticação" value={AUTH_LABEL[endpoint.auth]} />
            <Meta label="Altera dados" value={endpoint.mutates ? "Sim (simulado em sandbox)" : "Não"} />
          </div>
          {endpoint.query?.length ? (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Parâmetros de consulta</p>
              <div className="flex flex-wrap gap-1.5">
                {endpoint.query.map((q) => (
                  <code key={q} className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-700 ring-1 ring-zinc-200">
                    {q}
                  </code>
                ))}
              </div>
            </div>
          ) : null}
          {endpoint.body ? (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Corpo (JSON)</p>
              <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
                {Object.entries(endpoint.body).map(([field, type]) => (
                  <div key={field} className="flex gap-3 border-b border-zinc-100 px-3 py-1.5 text-xs last:border-0">
                    <code className="w-36 shrink-0 font-mono font-semibold text-zinc-800">{field}</code>
                    <span className="text-zinc-500">{type}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Exemplo cURL</p>
              <CopyButton value={`${baseUrl}${endpoint.path}`} text="Copiar URL" label="URL copiada" />
            </div>
            <CodeBlock code={buildCurl(baseUrl, endpoint)} />
          </div>
          <div className="flex justify-end">
            <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onTry}>
              <TerminalSquare className="h-3.5 w-3.5" /> Testar no console
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-zinc-200">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{label}</p>
      <p className="mt-0.5 font-medium text-zinc-700">{value}</p>
    </div>
  );
}
