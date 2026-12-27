import { useEffect, useMemo, useState } from "react";
import { BookOpenText, Braces, ClipboardCopy, FileCode2, FileText, KeyRound, Loader2, Printer, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { api, type ApiKeyItem, type PublicApiCatalog } from "@/lib/api";
import { buildManualHtml, buildManualMarkdown, buildOpenApiSpec, manualFileBase, type ManualOptions } from "./apiManual";

type Format = "pdf" | "md" | "html" | "openapi" | "copy";

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printHtml(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc || !frame.contentWindow) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 60000);
  }, 300);
  return true;
}

export function ApiManualDialog({
  open,
  onOpenChange,
  catalog,
  baseUrl,
  keys,
  properties,
  initialKeyId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: PublicApiCatalog;
  baseUrl: string;
  keys: ApiKeyItem[];
  properties: Array<{ id: number; name: string }>;
  initialKeyId?: number | null;
}) {
  const [appName, setAppName] = useState("");
  const [keyId, setKeyId] = useState<string>("none");
  const [includeSecret, setIncludeSecret] = useState(true);
  const [onlyAllowed, setOnlyAllowed] = useState(true);
  const [busy, setBusy] = useState<Format | null>(null);
  const [secrets, setSecrets] = useState<Record<number, string>>({});

  const activeKeys = useMemo(() => keys.filter((k) => k.isActive), [keys]);
  const key = keyId === "none" ? null : keys.find((k) => String(k.id) === keyId) || null;
  const canIncludeSecret = !!key?.hasSecret;

  useEffect(() => {
    if (!open) return;
    const preferred = initialKeyId ? keys.find((k) => k.id === initialKeyId) : activeKeys.find((k) => k.hasSecret) || activeKeys[0];
    setKeyId(preferred ? String(preferred.id) : "none");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialKeyId]);

  useEffect(() => {
    if (!open) setSecrets({});
  }, [open]);

  const baseOptions = (secret: string | null, previewMask = false): ManualOptions => ({
    previewMask: previewMask && includeSecret && canIncludeSecret,
    catalog,
    baseUrl,
    appName: appName.trim(),
    key,
    secret,
    onlyAllowed,
    propertyNames: (key?.propertyIds || []).map((id) => properties.find((p) => p.id === id)?.name || `#${id}`),
  });

  const preview = useMemo(() => buildManualHtml(baseOptions(null, true)), [catalog, baseUrl, appName, key, onlyAllowed, includeSecret, properties]); // eslint-disable-line react-hooks/exhaustive-deps
  const endpointCount = key && onlyAllowed
    ? catalog.endpoints.filter((e) => e.alwaysAllowed || key.permissions.includes(e.id)).length
    : catalog.endpoints.length;

  const resolveSecret = async (): Promise<string | null | false> => {
    if (!key || !includeSecret || !canIncludeSecret) return null;
    if (secrets[key.id]) return secrets[key.id];
    const response = await api.revealApiKey(key.id);
    if (!response.success || !response.data) {
      toast.error(response.error?.message || "Não foi possível obter a chave completa.");
      return false;
    }
    setSecrets((prev) => ({ ...prev, [key.id]: response.data!.secret }));
    return response.data.secret;
  };

  const generate = async (format: Format) => {
    setBusy(format);
    try {
      const secret = await resolveSecret();
      if (secret === false) return;
      const options = baseOptions(secret);
      const file = manualFileBase(options);
      if (format === "pdf") {
        if (!printHtml(buildManualHtml(options))) toast.error("Não foi possível abrir a impressão.");
        else toast.success("Na janela de impressão, escolha “Salvar como PDF”.");
      } else if (format === "html") {
        download(`${file}.html`, buildManualHtml(options), "text/html;charset=utf-8");
        toast.success("Manual HTML baixado");
      } else if (format === "md") {
        download(`${file}.md`, buildManualMarkdown(options), "text/markdown;charset=utf-8");
        toast.success("Manual Markdown baixado");
      } else if (format === "openapi") {
        download(`${file}.openapi.json`, JSON.stringify(buildOpenApiSpec(options), null, 2), "application/json");
        toast.success("Especificação OpenAPI baixada");
      } else {
        await navigator.clipboard.writeText(buildManualMarkdown(options));
        toast.success("Manual copiado em Markdown");
      }
    } catch {
      toast.error("Não foi possível gerar o manual.");
    } finally {
      setBusy(null);
    }
  };

  const actions: Array<{ id: Format; label: string; hint: string; icon: React.ComponentType<{ className?: string }>; primary?: boolean }> = [
    { id: "pdf", label: "PDF", hint: "Imprimir ou salvar como PDF", icon: Printer, primary: true },
    { id: "md", label: "Markdown", hint: "Para a equipe do app ou IA", icon: FileText },
    { id: "html", label: "HTML", hint: "Abrir no navegador", icon: FileCode2 },
    { id: "openapi", label: "OpenAPI", hint: "Postman / Insomnia / Swagger", icon: Braces },
    { id: "copy", label: "Copiar", hint: "Markdown na área de transferência", icon: ClipboardCopy },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-6xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-zinc-200 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <BookOpenText className="h-5 w-5 text-zinc-900" /> Manual de integração da API
          </DialogTitle>
          <DialogDescription className="text-xs">
            Gere um documento com autenticação, todos os endpoints, exemplos e códigos de erro para entregar à equipe do app.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-4 overflow-y-auto border-b border-zinc-200 p-5 lg:border-b-0 lg:border-r">
            <div className="space-y-1.5">
              <Label className="text-xs">Nome do app</Label>
              <Input value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="Ex.: App Unistays Gestor" className="h-9" />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Chave de API</Label>
              <Select value={keyId} onValueChange={setKeyId}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem chave (modelo genérico)</SelectItem>
                  {keys.map((k) => (
                    <SelectItem key={k.id} value={String(k.id)}>
                      {k.name} · {k.environment === "sandbox" ? "sandbox" : "produção"}
                      {k.isActive ? "" : " · desligada"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {key ? (
              <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                <label className="flex items-start justify-between gap-3">
                  <span>
                    <span className="block text-xs font-semibold text-zinc-800">Incluir a chave completa</span>
                    <span className="block text-[11px] text-zinc-500">
                      {canIncludeSecret ? "Entra no arquivo gerado, pronta para conectar." : "Esta chave foi criada antes do cofre. Rotacione para poder incluí-la."}
                    </span>
                  </span>
                  <Switch
                    checked={includeSecret && canIncludeSecret}
                    disabled={!canIncludeSecret}
                    onCheckedChange={setIncludeSecret}
                    className="data-[state=checked]:bg-zinc-900"
                  />
                </label>
                <label className="flex items-start justify-between gap-3">
                  <span>
                    <span className="block text-xs font-semibold text-zinc-800">Só endpoints liberados</span>
                    <span className="block text-[11px] text-zinc-500">Desligado, lista todos e marca os não liberados.</span>
                  </span>
                  <Switch checked={onlyAllowed} onCheckedChange={setOnlyAllowed} className="data-[state=checked]:bg-zinc-900" />
                </label>
                {!key.isActive ? <p className="text-[11px] font-medium text-amber-700">A chave está desligada; ative-a antes de o app usar.</p> : null}
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ["Endpoints", String(endpointCount)],
                ["Módulos", String(new Set(catalog.endpoints.filter((e) => !key || !onlyAllowed || e.alwaysAllowed || key.permissions.includes(e.id)).map((e) => e.module)).size)],
                ["Ambiente", key ? (key.environment === "sandbox" ? "Sandbox" : "Produção") : "—"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-zinc-100 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">{label}</p>
                  <p className="text-sm font-semibold text-zinc-800">{value}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Gerar</p>
              <div className="grid grid-cols-2 gap-2">
                {actions.map(({ id, label, hint, icon: Icon, primary }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void generate(id)}
                    disabled={!!busy}
                    className={cn(
                      "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-60",
                      primary ? "col-span-2 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800" : "border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50",
                    )}
                  >
                    {busy === id ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{label}</span>
                      <span className={cn("block truncate text-[10px]", primary ? "text-zinc-300" : "text-zinc-500")}>{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {key && includeSecret && canIncludeSecret ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                O arquivo terá a chave completa. Envie só para a equipe do app, por canal seguro.
              </div>
            ) : null}
          </div>

          <div className="flex min-h-[420px] flex-col bg-zinc-100">
            <div className="flex items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2 text-[11px] text-zinc-500">
              <KeyRound className="h-3.5 w-3.5" />
              Pré-visualização{key ? " — a chave aparece mascarada aqui e completa no arquivo gerado" : ""}
            </div>
            <iframe title="Pré-visualização do manual" srcDoc={preview} className="min-h-0 w-full flex-1 bg-white" sandbox="allow-same-origin" />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
