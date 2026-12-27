import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Eye, EyeOff, Loader2, Play, Server } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { api, type ApiKeyItem, type PublicApiCatalog } from "@/lib/api";
import { CodeBlock, MethodBadge, sampleBody } from "./apiConfigShared";

interface ConsoleResult {
  status: number;
  ms: number;
  body: string;
  rate: { limit: string | null; remaining: string | null };
  requestId?: string | null;
}

export function ApiConsole({
  catalog,
  officialUrl,
  proxyUrl,
  endpointId,
  onEndpointChange,
  keys = [],
}: {
  catalog: PublicApiCatalog;
  officialUrl: string;
  proxyUrl: string;
  endpointId: string;
  onEndpointChange: (id: string) => void;
  keys?: ApiKeyItem[];
}) {
  const [savedKeyId, setSavedKeyId] = useState("");
  const [loadingKey, setLoadingKey] = useState(false);
  const usableKeys = keys.filter((k) => k.isActive && k.hasSecret);

  const loadSavedKey = async (id: string) => {
    setSavedKeyId(id);
    if (!id) return;
    setLoadingKey(true);
    const response = await api.revealApiKey(Number(id));
    setLoadingKey(false);
    if (!response.success || !response.data) {
      toast.error(response.error?.message || "Não foi possível carregar a chave.");
      setSavedKeyId("");
      return;
    }
    setApiKey(response.data.secret);
    setBearer("");
    toast.success("Chave carregada no console");
  };
  const endpoint = catalog.endpoints.find((e) => e.id === endpointId) || catalog.endpoints[0];
  const [target, setTarget] = useState<"proxy" | "official">("proxy");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [bearer, setBearer] = useState("");
  const [idParam, setIdParam] = useState("");
  const [query, setQuery] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ConsoleResult | null>(null);

  useEffect(() => {
    const sample = endpoint ? sampleBody(endpoint) : null;
    setBody(sample ? JSON.stringify(sample, null, 2) : "");
    setQuery("");
    setResult(null);
  }, [endpoint]);

  const baseUrl = target === "proxy" ? proxyUrl : officialUrl;
  const hasId = endpoint?.path.includes("{id}");
  const hasBody = endpoint ? endpoint.method !== "GET" && endpoint.method !== "DELETE" : false;
  const url = useMemo(() => {
    if (!endpoint) return baseUrl;
    const path = endpoint.path.replace("{id}", encodeURIComponent(idParam || "{id}"));
    const qs = query.trim().replace(/^\?/, "");
    return `${baseUrl}${path}${qs ? `?${qs}` : ""}`;
  }, [baseUrl, endpoint, idParam, query]);

  const send = async () => {
    if (!endpoint) return;
    if (hasId && !idParam.trim()) {
      setResult({ status: 0, ms: 0, body: "Informe o {id} da rota.", rate: { limit: null, remaining: null } });
      return;
    }
    let payload: string | undefined;
    if (hasBody && body.trim()) {
      try {
        payload = JSON.stringify(JSON.parse(body));
      } catch {
        setResult({ status: 0, ms: 0, body: "JSON do corpo inválido.", rate: { limit: null, remaining: null } });
        return;
      }
    }
    setLoading(true);
    const started = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (apiKey.trim()) headers["X-API-Key"] = apiKey.trim();
      if (bearer.trim()) headers.Authorization = `Bearer ${bearer.trim()}`;
      if (payload) headers["Content-Type"] = "application/json";
      const response = await fetch(url, { method: endpoint.method, headers, body: payload });
      const text = await response.text();
      let pretty = text;
      try {
        const json = JSON.parse(text);
        pretty = JSON.stringify(json, null, 2);
        if (endpoint.id === "auth.login" || endpoint.id === "auth.refresh") {
          const token = json?.data?.accessToken;
          if (response.ok && typeof token === "string") setBearer(token);
        }
      } catch {
        /* resposta não-JSON */
      }
      setResult({
        status: response.status,
        ms: Math.round(performance.now() - started),
        body: pretty,
        rate: {
          limit: response.headers.get("X-RateLimit-Limit"),
          remaining: response.headers.get("X-RateLimit-Remaining"),
        },
        requestId: response.headers.get("X-Request-Id"),
      });
    } catch (error) {
      setResult({
        status: 0,
        ms: Math.round(performance.now() - started),
        body:
          target === "official"
            ? `Não foi possível alcançar ${officialUrl}. Verifique o registro DNS do subdomínio api e o proxy do servidor.`
            : String((error as Error)?.message || error),
        rate: { limit: null, remaining: null },
      });
    } finally {
      setLoading(false);
    }
  };

  if (!endpoint) return null;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Endpoint</Label>
            <Select value={endpoint.id} onValueChange={onEndpointChange}>
              <SelectTrigger className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                {catalog.endpoints.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    <span className="flex items-center gap-2">
                      <MethodBadge method={e.method} className="w-12" />
                      <span className="font-mono text-xs">{e.path}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Destino</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["proxy", "official"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTarget(option)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-left transition-colors",
                    target === option ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:border-zinc-300",
                  )}
                >
                  <p className="text-xs font-semibold text-zinc-800">{option === "proxy" ? "Servidor atual" : "Domínio oficial"}</p>
                  <p className="truncate font-mono text-[10px] text-zinc-500">{option === "proxy" ? proxyUrl : officialUrl}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">X-API-Key</Label>
              {usableKeys.length ? (
                <Select value={savedKeyId} onValueChange={(v) => void loadSavedKey(v)}>
                  <SelectTrigger className="h-7 w-auto min-w-[190px] gap-1.5 border-zinc-300 text-xs">
                    {loadingKey ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    <SelectValue placeholder="Usar chave cadastrada…" />
                  </SelectTrigger>
                  <SelectContent>
                    {usableKeys.map((k) => (
                      <SelectItem key={k.id} value={String(k.id)}>
                        <span className="text-xs">
                          {k.name} <span className="text-zinc-400">· {k.environment === "sandbox" ? "sandbox" : "produção"}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
            <div className="relative">
              <Input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setSavedKeyId("");
                }}
                placeholder="usk_live_…"
                autoComplete="off"
                className="h-10 pr-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Escolha uma chave cadastrada ou cole uma chave. Ela fica só nesta tela e some ao fechar.
            </p>
          </div>

          {endpoint.auth !== "key" ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Bearer token ({endpoint.auth === "guest" ? "hóspede" : "usuário"})</Label>
              <Input
                value={bearer}
                onChange={(e) => setBearer(e.target.value)}
                placeholder="Preenchido automaticamente após POST /auth/login"
                autoComplete="off"
                className="h-10 font-mono text-xs"
              />
            </div>
          ) : null}

          {hasId ? (
            <div className="space-y-1.5">
              <Label className="text-xs">{"{id}"}</Label>
              <Input value={idParam} onChange={(e) => setIdParam(e.target.value)} placeholder="123" className="h-10 font-mono text-xs" />
            </div>
          ) : null}

          {endpoint.query?.length ? (
            <div className={cn("space-y-1.5", hasId ? "" : "sm:col-span-2")}>
              <Label className="text-xs">Query string</Label>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={endpoint.query.map((q) => `${q}=`).slice(0, 3).join("&")}
                className="h-10 font-mono text-xs"
              />
            </div>
          ) : null}
        </div>

        {hasBody ? (
          <div className="space-y-1.5">
            <Label className="text-xs">Corpo JSON</Label>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={7} className="font-mono text-xs" spellCheck={false} />
          </div>
        ) : null}

        {endpoint.mutates ? (
          <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Este endpoint altera dados reais com chave de produção. Use uma chave sandbox para validar sem gravar nada.
          </div>
        ) : null}

        <div className="flex items-center gap-2 rounded-xl bg-zinc-900 px-3 py-2">
          <MethodBadge method={endpoint.method} />
          <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-200">{url}</code>
        </div>
        <Button type="button" onClick={send} disabled={loading} className="h-10 w-full gap-2 bg-zinc-900 hover:bg-zinc-800">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Enviar requisição
        </Button>
      </div>

      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Resposta</p>
          {result ? (
            <div className="flex items-center gap-2 text-[11px]">
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 font-mono font-bold",
                  result.status >= 200 && result.status < 300
                    ? "bg-emerald-100 text-emerald-700"
                    : result.status === 0
                      ? "bg-zinc-200 text-zinc-600"
                      : "bg-rose-100 text-rose-700",
                )}
              >
                {result.status || "—"}
              </span>
              <span className="text-zinc-500">{result.ms} ms</span>
              {result.rate.limit ? (
                <span className="text-zinc-500">
                  {result.rate.remaining}/{result.rate.limit} req/min
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {result?.requestId ? (
          <p className="truncate font-mono text-[11px] text-zinc-400">Request ID {result.requestId}</p>
        ) : null}
        {result ? (
          <CodeBlock code={result.body || "(sem conteúdo)"} className="max-h-[560px] overflow-y-auto" />
        ) : (
          <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/60 p-8 text-center">
            <Server className="mb-3 h-8 w-8 text-zinc-300" />
            <p className="text-sm font-medium text-zinc-600">Envie uma requisição para ver a resposta</p>
            <p className="mt-1 max-w-xs text-xs text-zinc-500">
              Comece por POST /auth/login: o token retornado é preenchido automaticamente nos próximos testes.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
