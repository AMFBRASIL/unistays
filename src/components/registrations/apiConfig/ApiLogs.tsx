import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { api, type ApiKeyItem, type ApiRequestLog } from "@/lib/api";
import { CopyButton, MethodBadge, formatDateTime } from "./apiConfigShared";

export function ApiLogs({ keys, initialKeyId }: { keys: ApiKeyItem[]; initialKeyId?: number | null }) {
  const [keyId, setKeyId] = useState<string>(initialKeyId ? String(initialKeyId) : "all");
  const [status, setStatus] = useState<"all" | "errors" | "success">("all");
  const [logs, setLogs] = useState<ApiRequestLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    if (initialKeyId) setKeyId(String(initialKeyId));
  }, [initialKeyId]);

  const load = useCallback(async () => {
    setLoading(true);
    const response = await api.getApiRequestLogs({
      keyId: keyId !== "all" ? Number(keyId) : undefined,
      status: status !== "all" ? status : undefined,
      limit: 100,
    });
    setLogs(response.success && Array.isArray(response.data) ? response.data : []);
    setLoading(false);
  }, [keyId, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Select value={keyId} onValueChange={setKeyId}>
          <SelectTrigger className="h-9 sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as chaves</SelectItem>
            {keys.map((key) => (
              <SelectItem key={key.id} value={String(key.id)}>
                {key.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex rounded-lg bg-zinc-100 p-0.5">
          {(
            [
              ["all", "Todas"],
              ["success", "Sucesso"],
              ["errors", "Erros"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatus(value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                status === value ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 sm:ml-auto" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Atualizar
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-200">
        <div className="hidden grid-cols-[130px_64px_minmax(0,1fr)_minmax(0,160px)_64px_70px] gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 lg:grid">
          <span>Data</span>
          <span>Método</span>
          <span>Rota</span>
          <span>Chave</span>
          <span className="text-center">Status</span>
          <span className="text-right">Tempo</span>
        </div>
        {logs.length ? (
          <div className="divide-y divide-zinc-100">
            {logs.map((log) => (
              <div key={log.id}>
              <button
                type="button"
                onClick={() => setOpenId((current) => (current === log.id ? null : log.id))}
                className={cn(
                  "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-xs transition-colors hover:bg-zinc-50 lg:grid-cols-[130px_64px_minmax(0,1fr)_minmax(0,160px)_64px_70px]",
                  openId === log.id && "bg-zinc-50",
                )}
              >
                <span className="col-span-3 text-[11px] text-zinc-500 lg:col-span-1">{formatDateTime(log.createdAt)}</span>
                <MethodBadge method={log.method} />
                <div className="min-w-0">
                  <p className="truncate font-mono text-zinc-800">{log.path}</p>
                  {log.error ? <p className="truncate text-[11px] text-rose-600">{log.error}</p> : null}
                </div>
                <span className="hidden truncate text-zinc-600 lg:block">{log.keyName || "Sem chave válida"}</span>
                <span
                  className={cn(
                    "justify-self-center rounded-md px-2 py-0.5 font-mono text-[11px] font-bold",
                    log.statusCode < 300
                      ? "bg-emerald-100 text-emerald-700"
                      : log.statusCode < 500
                        ? "bg-amber-100 text-amber-700"
                        : "bg-rose-100 text-rose-700",
                  )}
                >
                  {log.statusCode}
                </span>
                <span className="hidden text-right text-zinc-500 lg:block">{log.durationMs} ms</span>
              </button>
              {openId === log.id ? (
                <dl className="grid gap-x-6 gap-y-2 border-t border-zinc-100 bg-zinc-50/70 px-4 py-3 text-xs sm:grid-cols-2">
                  {[
                    ["Request ID", log.requestId || "—", true],
                    ["Chave", log.keyName ? `${log.keyName} (${log.keyPrefix || ""}…)` : "Sem chave válida", false],
                    ["Endpoint", log.endpointId || "—", true],
                    ["IP de origem", log.ip || "—", true],
                    ["Tempo de resposta", `${log.durationMs} ms`, false],
                    ["User agent", log.userAgent || "—", false],
                  ].map(([label, value, mono]) => (
                    <div key={String(label)} className="min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{label}</dt>
                      <dd className="mt-0.5 flex items-center gap-1 text-zinc-800">
                        <span className={cn("min-w-0 break-all", mono && "font-mono text-[11px]")}>{value}</span>
                        {label === "Request ID" && log.requestId ? (
                          <CopyButton value={log.requestId} label="Request ID copiado" className="h-6 w-6" />
                        ) : null}
                      </dd>
                    </div>
                  ))}
                  {log.error ? (
                    <div className="sm:col-span-2">
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Erro</dt>
                      <dd className="mt-0.5 rounded-lg bg-rose-50 px-2.5 py-1.5 font-mono text-[11px] text-rose-700">{log.error}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center p-10 text-center">
            {loading ? (
              <Loader2 className="h-6 w-6 animate-spin text-zinc-300" />
            ) : (
              <>
                <Activity className="mb-2 h-8 w-8 text-zinc-300" />
                <p className="text-sm font-medium text-zinc-600">Nenhuma requisição registrada</p>
                <p className="mt-1 text-xs text-zinc-500">As chamadas à API pública aparecem aqui em tempo real, com status e latência.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
