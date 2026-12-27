import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenText,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Gauge,
  Globe2,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TerminalSquare,
  Timer,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import {
  api,
  PUBLIC_API_PROXY_URL,
  type ApiDomainCheck,
  type ApiKeyItem,
  type ApiKeyPayload,
  type ApiKeyStats,
  type PublicApiCatalog,
} from "@/lib/api";
import { LateralSheet } from "./LateralSheet";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { PermissionMatrix } from "./apiConfig/PermissionMatrix";
import { ApiDocs } from "./apiConfig/ApiDocs";
import { ApiConsole } from "./apiConfig/ApiConsole";
import { ApiLogs } from "./apiConfig/ApiLogs";
import { ApiManualDialog } from "./apiConfig/ApiManualDialog";
import {
  CodeBlock,
  CopyButton,
  MethodBadge,
  formatDateTime,
  formatNumber,
  relativeTime,
} from "./apiConfig/apiConfigShared";

interface APIConfigModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type View = "overview" | "keys" | "docs" | "console" | "logs" | "editor" | "secret";
type DnsStatus = "checking" | "online" | "partial" | "offline";

const DNS_LABEL: Record<DnsStatus, string> = {
  checking: "Verificando…",
  online: "Online",
  partial: "Configuração pendente",
  offline: "DNS não encontrado",
};

interface KeyForm {
  name: string;
  description: string;
  environment: "production" | "sandbox";
  permissions: string[];
  propertyMode: "all" | "selected";
  propertyIds: number[];
  allowedIps: string;
  requireUserToken: boolean;
  rateLimit: number;
  expiration: "never" | "30" | "90" | "365" | "custom";
  expiresAt: string;
}

const DEFAULT_BASE_URL = "https://api.unistays.com.br/v1";
const PROXY_URL = /^https?:\/\//i.test(PUBLIC_API_PROXY_URL)
  ? PUBLIC_API_PROXY_URL
  : `${typeof window !== "undefined" ? window.location.origin : ""}${PUBLIC_API_PROXY_URL}`;

const EMPTY_FORM: KeyForm = {
  name: "",
  description: "",
  environment: "production",
  permissions: [],
  propertyMode: "all",
  propertyIds: [],
  allowedIps: "",
  requireUserToken: true,
  rateLimit: 120,
  expiration: "never",
  expiresAt: "",
};

const EDITOR_STEPS = [
  { id: "identity", title: "Identificação", description: "Nome e ambiente", icon: KeyRound },
  { id: "permissions", title: "Permissões", description: "Módulos e endpoints", icon: ShieldCheck },
  { id: "security", title: "Segurança", description: "Limites, IPs e validade", icon: Gauge },
  { id: "review", title: "Revisão", description: "Conferir e gerar", icon: ClipboardCheck },
];

const NAV = [
  { id: "overview" as const, label: "Visão geral", icon: LayoutDashboard },
  { id: "keys" as const, label: "Chaves de API", icon: KeyRound },
  { id: "docs" as const, label: "Endpoints", icon: BookOpen },
  { id: "console" as const, label: "Console de testes", icon: TerminalSquare },
  { id: "logs" as const, label: "Logs de requisições", icon: Activity },
];

const DAY_MS = 86_400_000;

function daysUntil(iso: string | null | undefined) {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? null : Math.ceil((time - Date.now()) / DAY_MS);
}

function keyState(key: ApiKeyItem): { label: string; tone: string } {
  const days = daysUntil(key.expiresAt);
  if (days != null && days <= 0) return { label: "Expirada", tone: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" };
  if (!key.isActive) return { label: "Desativada", tone: "bg-zinc-100 text-zinc-500 ring-1 ring-zinc-200" };
  if (days != null && days <= 14) {
    return { label: `Expira em ${days} ${days === 1 ? "dia" : "dias"}`, tone: "bg-amber-50 text-amber-700 ring-1 ring-amber-200" };
  }
  return { label: "Ativa", tone: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" };
}

function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Finding {
  level: "ok" | "warn" | "risk";
  title: string;
  detail: string;
}

const FINDING_STYLE: Record<Finding["level"], { icon: React.ComponentType<{ className?: string }>; dot: string; text: string }> = {
  ok: { icon: CheckCircle2, dot: "text-emerald-600", text: "text-zinc-700" },
  warn: { icon: AlertTriangle, dot: "text-amber-600", text: "text-zinc-800" },
  risk: { icon: ShieldAlert, dot: "text-rose-600", text: "text-zinc-900" },
};

function FindingList({ items }: { items: Finding[] }) {
  return (
    <ul className="divide-y divide-zinc-100">
      {items.map((item) => {
        const style = FINDING_STYLE[item.level];
        return (
          <li key={item.title} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
            <style.icon className={cn("mt-0.5 h-4 w-4 shrink-0", style.dot)} />
            <div className="min-w-0">
              <p className={cn("text-sm font-medium", style.text)}>{item.title}</p>
              <p className="text-xs text-zinc-500">{item.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function plusDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(23, 59, 59, 0);
  return date.toISOString();
}

export function APIConfigModal({ open, onOpenChange }: APIConfigModalProps) {
  const [view, setView] = useState<View>("overview");
  const [catalog, setCatalog] = useState<PublicApiCatalog | null>(null);
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [stats, setStats] = useState<ApiKeyStats | null>(null);
  const [properties, setProperties] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [domain, setDomain] = useState<ApiDomainCheck | null>(null);
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [, setTick] = useState(0);
  const dnsStatus: DnsStatus = checkingDomain && !domain ? "checking" : domain?.overall || "checking";

  const [editing, setEditing] = useState<ApiKeyItem | null>(null);
  const [form, setForm] = useState<KeyForm>(EMPTY_FORM);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [secret, setSecret] = useState<{ value: string; key: ApiKeyItem; rotated: boolean } | null>(null);
  const [secretSaved, setSecretSaved] = useState(false);
  const [confirm, setConfirm] = useState<{ type: "rotate" | "delete"; key: ApiKeyItem } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const [keySearch, setKeySearch] = useState("");
  const [keyFilter, setKeyFilter] = useState<"all" | "active" | "inactive">("all");
  const [consoleEndpoint, setConsoleEndpoint] = useState("auth.login");
  const [logsKeyId, setLogsKeyId] = useState<number | null>(null);
  const [manual, setManual] = useState<{ keyId: number | null } | null>(null);

  const baseUrl = catalog?.baseUrl || stats?.baseUrl || DEFAULT_BASE_URL;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [catalogRes, keysRes, statsRes] = await Promise.all([
      api.getPublicApiCatalog(),
      api.getApiKeys(),
      api.getApiKeyStats(),
    ]);
    if (catalogRes.success && catalogRes.data) setCatalog(catalogRes.data);
    if (keysRes.success && Array.isArray(keysRes.data)) setKeys(keysRes.data);
    if (statsRes.success && statsRes.data) setStats(statsRes.data);
    const failed = [catalogRes, keysRes, statsRes].find((r) => !r.success);
    if (failed) setLoadError(failed.error?.message || "Não foi possível carregar a configuração da API.");
    setLoading(false);
    setLastRefresh(new Date());
  }, []);

  const checkDomain = useCallback(async () => {
    setCheckingDomain(true);
    const response = await api.getApiDomainCheck();
    setCheckingDomain(false);
    if (response.success && response.data) {
      setDomain(response.data);
      return response.data;
    }
    toast.error(response.error?.message || "Não foi possível verificar o domínio.");
    return null;
  }, []);

  const refreshAll = useCallback(async () => {
    const [, result] = await Promise.all([loadAll(), checkDomain()]);
    if (!result) return;
    if (result.overall === "online") toast.success(`${result.host} está online e respondendo`);
    else toast.warning(result.steps.find((s) => s.status === "error")?.title || "Domínio com configuração pendente");
  }, [loadAll, checkDomain]);

  const refreshKeysAndStats = useCallback(async () => {
    const [keysRes, statsRes] = await Promise.all([api.getApiKeys(), api.getApiKeyStats()]);
    if (keysRes.success && Array.isArray(keysRes.data)) setKeys(keysRes.data);
    if (statsRes.success && statsRes.data) setStats(statsRes.data);
  }, []);

  useEffect(() => {
    if (!open) return;
    setView("overview");
    void loadAll();
    void (async () => {
      const response = await api.getProperties();
      const raw = response.data as unknown;
      const list = Array.isArray(raw) ? raw : ((raw as { properties?: unknown[] })?.properties ?? []);
      setProperties(
        (list as Array<{ id: number; name: string }>).map((p) => ({ id: Number(p.id), name: String(p.name) })),
      );
    })();
  }, [open, loadAll]);

  useEffect(() => {
    if (!open) return;
    void checkDomain();
    const timer = window.setInterval(() => setTick((t) => t + 1), 30000);
    return () => window.clearInterval(timer);
  }, [open, checkDomain]);

  const refreshing = loading || checkingDomain;

  const endpointById = useMemo(() => new Map((catalog?.endpoints || []).map((e) => [e.id, e])), [catalog]);
  const moduleName = useCallback(
    (id: string) => catalog?.modules.find((m) => m.id === id)?.name || id,
    [catalog],
  );

  const filteredKeys = useMemo(() => {
    const term = keySearch.trim().toLowerCase();
    return keys.filter((key) => {
      if (keyFilter === "active" && !key.isActive) return false;
      if (keyFilter === "inactive" && key.isActive) return false;
      return !term || `${key.name} ${key.description || ""} ${key.keyPrefix}`.toLowerCase().includes(term);
    });
  }, [keys, keyFilter, keySearch]);

  const openEditor = (key?: ApiKeyItem) => {
    setEditing(key || null);
    setStep(0);
    if (key) {
      setForm({
        name: key.name,
        description: key.description || "",
        environment: key.environment,
        permissions: key.permissions,
        propertyMode: key.propertyIds?.length ? "selected" : "all",
        propertyIds: key.propertyIds || [],
        allowedIps: (key.allowedIps || []).join("\n"),
        requireUserToken: key.requireUserToken,
        rateLimit: key.rateLimit,
        expiration: key.expiresAt ? "custom" : "never",
        expiresAt: key.expiresAt ? key.expiresAt.slice(0, 10) : "",
      });
    } else {
      setForm({ ...EMPTY_FORM, permissions: (catalog?.endpoints || []).filter((e) => e.module !== "guest").map((e) => e.id) });
    }
    setView("editor");
  };

  const stepError = (index: number): string | null => {
    if (index === 0 && form.name.trim().length < 3) return "Dê um nome com pelo menos 3 caracteres para identificar a chave.";
    if (index === 1 && !form.permissions.length) return "Selecione pelo menos um endpoint.";
    if (index === 2) {
      if (!Number.isFinite(form.rateLimit) || form.rateLimit < 10 || form.rateLimit > 10000) {
        return "O limite por minuto deve ficar entre 10 e 10.000.";
      }
      if (form.propertyMode === "selected" && !form.propertyIds.length) return "Escolha ao menos uma propriedade.";
      if (form.expiration === "custom") {
        if (!form.expiresAt) return "Informe a data de expiração.";
        if (new Date(`${form.expiresAt}T23:59:59`).getTime() < Date.now()) return "A expiração deve ser uma data futura.";
      }
    }
    return null;
  };

  const goToStep = (target: number) => {
    for (let i = 0; i < target; i += 1) {
      const error = stepError(i);
      if (error) {
        setStep(i);
        toast.error(error);
        return;
      }
    }
    setStep(target);
  };

  const buildPayload = (): ApiKeyPayload => ({
    name: form.name.trim(),
    description: form.description.trim() || null,
    environment: form.environment,
    permissions: form.permissions,
    propertyIds: form.propertyMode === "selected" ? form.propertyIds : null,
    allowedIps: form.allowedIps
      .split(/[\s,;]+/)
      .map((ip) => ip.trim())
      .filter(Boolean),
    requireUserToken: form.requireUserToken,
    rateLimit: Math.floor(form.rateLimit),
    expiresAt:
      form.expiration === "never"
        ? null
        : form.expiration === "custom"
          ? new Date(`${form.expiresAt}T23:59:59`).toISOString()
          : plusDays(Number(form.expiration)),
  });

  const save = async () => {
    for (let i = 0; i < 3; i += 1) {
      const error = stepError(i);
      if (error) {
        setStep(i);
        toast.error(error);
        return;
      }
    }
    setSaving(true);
    const payload = buildPayload();
    if (editing) {
      const { environment: _environment, ...changes } = payload;
      const response = await api.updateApiKey(editing.id, changes);
      setSaving(false);
      if (!response.success) {
        toast.error(response.error?.message || "Não foi possível salvar a chave.");
        return;
      }
      toast.success("Chave atualizada");
      await refreshKeysAndStats();
      setView("keys");
      return;
    }
    const response = await api.createApiKey(payload);
    setSaving(false);
    if (!response.success || !response.data) {
      toast.error(response.error?.message || "Não foi possível criar a chave.");
      return;
    }
    setSecret({ value: response.data.secret, key: response.data.key, rotated: false });
    setSecretSaved(false);
    setView("secret");
    void refreshKeysAndStats();
  };

  const toggleActive = async (key: ApiKeyItem, active: boolean) => {
    setKeys((prev) => prev.map((k) => (k.id === key.id ? { ...k, isActive: active } : k)));
    const response = await api.setApiKeyStatus(key.id, active);
    if (!response.success) {
      setKeys((prev) => prev.map((k) => (k.id === key.id ? { ...k, isActive: !active } : k)));
      toast.error(response.error?.message || "Não foi possível alterar o status.");
      return;
    }
    toast.success(active ? `"${key.name}" ativada` : `"${key.name}" desativada`);
    void refreshKeysAndStats();
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirming(true);
    if (confirm.type === "rotate") {
      const response = await api.rotateApiKey(confirm.key.id);
      setConfirming(false);
      setConfirm(null);
      if (!response.success || !response.data) {
        toast.error(response.error?.message || "Não foi possível rotacionar a chave.");
        return;
      }
      setSecret({ value: response.data.secret, key: response.data.key, rotated: true });
      setSecretSaved(false);
      setView("secret");
      void refreshKeysAndStats();
      return;
    }
    const response = await api.deleteApiKey(confirm.key.id);
    setConfirming(false);
    setConfirm(null);
    if (!response.success) {
      toast.error(response.error?.message || "Não foi possível revogar a chave.");
      return;
    }
    toast.success("Chave revogada definitivamente");
    void refreshKeysAndStats();
  };

  const isEditor = view === "editor";
  const progress = isEditor ? ((step + 1) / EDITOR_STEPS.length) * 100 : null;
  const activeKeys = stats?.keys.active ?? keys.filter((k) => k.isActive).length;
  const grantableCount = (catalog?.endpoints || []).filter((e) => !e.alwaysAllowed).length;

  const sidebar = isEditor ? (
    <div className="flex h-full flex-col overflow-y-auto">
      <p className="px-4 pt-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
        {editing ? "Editar chave" : "Nova chave"}
      </p>
      <nav className="space-y-1 p-4 pt-2">
        {EDITOR_STEPS.map((s, index) => {
          const active = index === step;
          const done = index < step;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToStep(index)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                active ? "bg-white shadow-sm ring-1 ring-zinc-200" : "hover:bg-white/70",
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
                  active ? "bg-zinc-900 text-white" : done ? "bg-zinc-200 text-zinc-800" : "bg-zinc-100 text-zinc-400",
                )}
              >
                {done ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <span className={cn("block truncate text-sm font-medium", active ? "text-zinc-900" : "text-zinc-600")}>{s.title}</span>
                <span className="block truncate text-[11px] text-zinc-400">{s.description}</span>
              </span>
            </button>
          );
        })}
      </nav>
      <SidebarSummary
        rows={[
          { label: "Nome", value: form.name || "—" },
          { label: "Ambiente", value: form.environment === "sandbox" ? "Sandbox" : "Produção" },
          { label: "Limite", value: `${form.rateLimit} req/min` },
          { label: "Endpoints", value: `${form.permissions.length}/${grantableCount}` },
        ]}
      />
    </div>
  ) : (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="p-4 pb-2">
        <BaseUrlCard baseUrl={baseUrl} status={dnsStatus} compact />
      </div>
      <nav className="space-y-1 p-4 pt-2">
        {NAV.map((item) => {
          const active = view === item.id || (view === "secret" && item.id === "keys");
          const count =
            item.id === "keys" ? keys.length : item.id === "docs" ? catalog?.endpoints.length : undefined;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                active ? "bg-white shadow-sm ring-1 ring-zinc-200" : "hover:bg-white/80",
              )}
            >
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                  active ? "bg-zinc-900 text-white" : "bg-zinc-200/80 text-zinc-500",
                )}
              >
                <item.icon className="h-4 w-4" />
              </span>
              <span className={cn("flex-1 truncate font-medium", active ? "text-zinc-900" : "text-zinc-700")}>{item.label}</span>
              {count != null ? (
                <span className="rounded-full bg-zinc-200/80 px-2 py-0.5 text-[11px] font-semibold text-zinc-600">{count}</span>
              ) : null}
            </button>
          );
        })}
      </nav>
      <SidebarSummary
        title="Hoje"
        rows={[
          { label: "Chaves ativas", value: String(activeKeys) },
          { label: "Requisições", value: formatNumber(stats?.today.requests || 0) },
          { label: "Latência média", value: `${stats?.today.avgLatency || 0} ms` },
          { label: "Taxa de sucesso", value: `${stats?.today.successRate ?? 100}%` },
        ]}
      />
    </div>
  );

  const mobileNav = isEditor ? (
    <div className="flex gap-1.5 p-2">
      {EDITOR_STEPS.map((s, index) => (
        <button
          key={s.id}
          type="button"
          onClick={() => goToStep(index)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
            index === step ? "bg-zinc-900 text-white" : index < step ? "bg-zinc-200 text-zinc-800" : "bg-zinc-100 text-zinc-500",
          )}
        >
          {index < step ? <Check className="h-3 w-3" /> : <span>{index + 1}</span>}
          {s.title}
        </button>
      ))}
    </div>
  ) : (
    <div className="flex gap-1.5 p-2">
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setView(item.id)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
            view === item.id ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600",
          )}
        >
          <item.icon className="h-3.5 w-3.5" />
          {item.label}
        </button>
      ))}
    </div>
  );

  const footer = isEditor ? (
    <div className="flex items-center justify-between gap-2">
      <Button type="button" variant="ghost" onClick={() => setView(editing ? "keys" : "overview")}>
        Cancelar
      </Button>
      <div className="flex gap-2">
        {step > 0 ? (
          <Button type="button" variant="outline" className="gap-1.5" onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft className="h-4 w-4" /> Voltar
          </Button>
        ) : null}
        {step < EDITOR_STEPS.length - 1 ? (
          <Button type="button" className="gap-1.5 bg-zinc-900 hover:bg-zinc-800" onClick={() => goToStep(step + 1)}>
            Próximo <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button type="button" className="gap-1.5 bg-zinc-900 hover:bg-zinc-800" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {editing ? "Salvar alterações" : "Gerar chave"}
          </Button>
        )}
      </div>
    </div>
  ) : view === "secret" ? (
    <div className="flex items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-sm text-zinc-600">
        <Checkbox checked={secretSaved} onCheckedChange={(v) => setSecretSaved(v === true)} />
        Guardei a chave em local seguro
      </label>
      <Button
        type="button"
        className="bg-zinc-900 hover:bg-zinc-800"
        disabled={!secretSaved}
        onClick={() => {
          setSecret(null);
          setView("keys");
        }}
      >
        Concluir
      </Button>
    </div>
  ) : (
    <div className="flex items-center justify-between gap-2">
      <p className="hidden truncate text-xs text-zinc-500 sm:block">
        Autenticação por <code className="font-mono">X-API-Key</code> · JSON · versão {catalog?.version || "v1"}
      </p>
      <div className="flex w-full gap-2 sm:w-auto">
        <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => onOpenChange(false)}>
          Fechar
        </Button>
        <Button type="button" className="flex-1 gap-1.5 bg-zinc-900 hover:bg-zinc-800 sm:flex-none" onClick={() => openEditor()} disabled={!catalog}>
          <Plus className="h-4 w-4" /> Nova chave
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={onOpenChange}
        title={isEditor ? (editing ? `Editar "${editing.name}"` : "Nova chave de API") : "Configuração de API"}
        subtitle={
          isEditor
            ? "Defina quem usa a chave, quais endpoints pode acessar e os limites de segurança."
            : "Gerencie as chaves, as permissões por endpoint e o tráfego da API pública da Unistays."
        }
        badge="API pública v1"
        badgeIcon={Code2}
        headerImage={INTEGRATION_HEADER_IMAGE}
        progress={progress}
        headerMeta={
          isEditor
            ? `Etapa ${step + 1} de ${EDITOR_STEPS.length} — ${Math.round(progress || 0)}%`
            : `${activeKeys} ${activeKeys === 1 ? "chave ativa" : "chaves ativas"} · ${formatNumber(stats?.today.requests || 0)} req. hoje`
        }
        sidebar={sidebar}
        mobileNav={mobileNav}
        footer={footer}
        maxWidthClass="sm:max-w-7xl"
        tone="graphite"
      >
        <div className="sticky top-0 z-10 border-b border-zinc-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Globe2 className="h-4 w-4 shrink-0 text-zinc-900" />
            <span className="hidden text-xs font-medium text-zinc-500 sm:inline">URL base</span>
            <code className="min-w-0 flex-1 truncate font-mono text-sm font-semibold text-zinc-900">{baseUrl}/</code>
            <DnsPill status={dnsStatus} />
            <CopyButton value={`${baseUrl}/`} label="URL base copiada" />
            {!isEditor && catalog ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 border-zinc-300 px-2.5 text-xs font-medium sm:px-3"
                onClick={() => setManual({ keyId: null })}
                title="Gerar manual de integração dos endpoints"
              >
                <BookOpenText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Manual</span>
              </Button>
            ) : null}
            {!isEditor ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 border-zinc-300 px-2.5 text-xs font-medium sm:px-3"
                onClick={() => void refreshAll()}
                disabled={refreshing}
                title={lastRefresh ? `Atualizado ${relativeTime(lastRefresh.toISOString())}` : undefined}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                <span className="hidden sm:inline">{refreshing ? "Verificando…" : "Atualizar"}</span>
              </Button>
            ) : null}
          </div>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          {loadError ? (
            <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p className="font-medium">{loadError}</p>
                <p className="text-xs text-rose-700">Verifique se o backend está rodando e se o seu perfil tem acesso de administrador.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void loadAll()}>
                Tentar novamente
              </Button>
            </div>
          ) : null}

          {loading && !catalog ? (
            <div className="flex min-h-[320px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-zinc-300" />
            </div>
          ) : null}

          {catalog && view === "overview" ? (
            <OverviewView
              stats={stats}
              keys={keys}
              grantableCount={grantableCount}
              baseUrl={baseUrl}
              dnsStatus={dnsStatus}
              domain={domain}
              checkingDomain={checkingDomain}
              onCheckDomain={() => void checkDomain()}
              endpointLabel={(id) => {
                const e = endpointById.get(id);
                return e ? { method: e.method, path: e.path } : { method: "GET", path: id };
              }}
              onCreate={() => openEditor()}
              onSeeKeys={() => setView("keys")}
              onRefresh={() => void refreshAll()}
              refreshing={refreshing}
            />
          ) : null}

          {catalog && view === "keys" ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <Input value={keySearch} onChange={(e) => setKeySearch(e.target.value)} placeholder="Buscar por nome, descrição ou prefixo…" className="h-10 pl-9" />
                </div>
                <div className="flex rounded-lg bg-zinc-100 p-0.5">
                  {(
                    [
                      ["all", `Todas (${keys.length})`],
                      ["active", "Ativas"],
                      ["inactive", "Desativadas"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setKeyFilter(value)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-xs font-medium",
                        keyFilter === value ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredKeys.length ? (
                <div className="grid gap-3 2xl:grid-cols-2">
                  {filteredKeys.map((key) => (
                    <KeyCard
                      key={key.id}
                      apiKey={key}
                      totalEndpoints={grantableCount}
                      modules={[...new Set(key.permissions.map((id) => endpointById.get(id)?.module).filter(Boolean) as string[])].map(moduleName)}
                      propertyNames={(key.propertyIds || []).map((id) => properties.find((p) => p.id === id)?.name || `#${id}`)}
                      onToggle={(active) => void toggleActive(key, active)}
                      onEdit={() => openEditor(key)}
                      onRotate={() => {
                        setConfirmText("");
                        setConfirm({ type: "rotate", key });
                      }}
                      onDelete={() => {
                        setConfirmText("");
                        setConfirm({ type: "delete", key });
                      }}
                      onLogs={() => {
                        setLogsKeyId(key.id);
                        setView("logs");
                      }}
                      onManual={() => setManual({ keyId: key.id })}
                    />
                  ))}
                </div>
              ) : (
                <EmptyKeys hasKeys={keys.length > 0} onCreate={() => openEditor()} />
              )}
            </div>
          ) : null}

          {catalog && view === "docs" ? (
            <ApiDocs
              catalog={catalog}
              baseUrl={baseUrl}
              onTry={(id) => {
                setConsoleEndpoint(id);
                setView("console");
              }}
              onManual={() => setManual({ keyId: null })}
            />
          ) : null}

          {catalog && view === "console" ? (
            <ApiConsole
              catalog={catalog}
              officialUrl={baseUrl}
              proxyUrl={PROXY_URL}
              endpointId={consoleEndpoint}
              onEndpointChange={setConsoleEndpoint}
              keys={keys}
            />
          ) : null}

          {catalog && view === "logs" ? <ApiLogs keys={keys} initialKeyId={logsKeyId} /> : null}

          {catalog && isEditor ? (
            <div className="mx-auto max-w-5xl">
              {step === 0 ? <IdentityStep form={form} setForm={setForm} editing={!!editing} /> : null}
              {step === 1 ? (
                <PermissionMatrix
                  modules={catalog.modules}
                  endpoints={catalog.endpoints}
                  value={form.permissions}
                  onChange={(permissions) => setForm((f) => ({ ...f, permissions }))}
                />
              ) : null}
              {step === 2 ? <SecurityStep form={form} setForm={setForm} properties={properties} /> : null}
              {step === 3 ? (
                <ReviewStep
                  form={form}
                  catalog={catalog}
                  properties={properties}
                  editing={editing}
                  moduleName={moduleName}
                  onJump={setStep}
                />
              ) : null}
            </div>
          ) : null}

          {view === "secret" && secret ? <SecretView secret={secret} baseUrl={baseUrl} /> : null}
        </div>
      </LateralSheet>

      {catalog ? (
        <ApiManualDialog
          open={!!manual}
          onOpenChange={(value) => !value && setManual(null)}
          catalog={catalog}
          baseUrl={baseUrl}
          keys={keys}
          properties={properties}
          initialKeyId={manual?.keyId ?? null}
        />
      ) : null}

      <AlertDialog open={!!confirm} onOpenChange={(value) => !value && !confirming && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.type === "rotate" ? `Rotacionar "${confirm.key.name}"?` : `Revogar "${confirm?.key.name}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.type === "rotate"
                ? "Uma nova chave será gerada e a atual deixa de funcionar imediatamente. Atualize os sistemas que usam esta chave logo em seguida."
                : "A chave para de funcionar na hora e some da lista. Essa ação não pode ser desfeita; os logs antigos continuam disponíveis."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm?.type === "delete" ? (
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-600">
                Digite <span className="font-semibold text-zinc-900">{confirm.key.name}</span> para confirmar
              </Label>
              <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" className="h-10" />
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirming}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirming || (confirm?.type === "delete" && confirmText.trim() !== confirm.key.name.trim())}
              onClick={(event) => {
                event.preventDefault();
                void runConfirm();
              }}
              className={confirm?.type === "delete" ? "bg-rose-600 hover:bg-rose-700" : "bg-zinc-900 hover:bg-zinc-800"}
            >
              {confirming ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {confirm?.type === "rotate" ? "Gerar nova chave" : "Revogar chave"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SidebarSummary({ title = "Resumo", rows }: { title?: string; rows: Array<{ label: string; value: string }> }) {
  return (
    <div className="mx-4 mb-4 mt-auto rounded-2xl border border-zinc-200 bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{title}</p>
      <dl className="mt-3 space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 text-xs">
            <dt className="text-zinc-500">{row.label}</dt>
            <dd className="min-w-0 truncate font-semibold text-zinc-900">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const DNS_PILL: Record<DnsStatus, { pill: string; dot: string; dark: string; darkDot: string }> = {
  checking: { pill: "bg-zinc-100 text-zinc-500", dot: "animate-pulse bg-zinc-400", dark: "bg-white/10 text-zinc-300", darkDot: "animate-pulse bg-zinc-400" },
  online: { pill: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500", dark: "bg-emerald-400/20 text-emerald-200", darkDot: "bg-emerald-400" },
  partial: { pill: "bg-amber-50 text-amber-700", dot: "bg-amber-500", dark: "bg-amber-400/20 text-amber-200", darkDot: "bg-amber-400" },
  offline: { pill: "bg-rose-50 text-rose-700", dot: "bg-rose-500", dark: "bg-rose-400/20 text-rose-200", darkDot: "bg-rose-400" },
};

function DnsPill({ status }: { status: DnsStatus }) {
  return (
    <span
      className={cn(
        "hidden shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline-flex",
        DNS_PILL[status].pill,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", DNS_PILL[status].dot)} />
      {DNS_LABEL[status]}
    </span>
  );
}

function BaseUrlCard({ baseUrl, status, compact }: { baseUrl: string; status: DnsStatus; compact?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-800 p-4 text-white shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">URL base</p>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
            DNS_PILL[status].dark,
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", DNS_PILL[status].darkDot)} />
          {status === "partial" ? "Pendente" : DNS_LABEL[status]}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-1">
        <code className={cn("min-w-0 flex-1 break-all font-mono font-semibold", compact ? "text-[12px]" : "text-base")}>{baseUrl}/</code>
        <CopyButton value={`${baseUrl}/`} tone="dark" label="URL base copiada" />
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  status,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint: string;
  status?: Finding["level"];
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-zinc-500">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <p className="text-2xl font-semibold tracking-tight text-zinc-900">{value}</p>
        {status ? (
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              status === "ok" ? "bg-emerald-500" : status === "warn" ? "bg-amber-500" : "bg-rose-500",
            )}
          />
        ) : null}
      </div>
      <p className="mt-0.5 text-[11px] text-zinc-500">{hint}</p>
    </div>
  );
}

function formatUptime(seconds: number) {
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h`;
  return `${Math.round(seconds / 86400)} dias`;
}

function buildHealthFindings(
  stats: ApiKeyStats | null,
  keys: ApiKeyItem[],
  domain: ApiDomainCheck | null,
  grantableCount: number,
): Finding[] {
  const items: Finding[] = [];
  const today = stats?.today;
  if (domain?.overall === "online") {
    items.push({ level: "ok", title: "Domínio oficial respondendo", detail: `${domain.host} com DNS, SSL e API funcionando.` });
  } else if (domain) {
    const failing = domain.steps.find((s) => s.status === "error") || domain.steps.find((s) => s.status === "warn");
    items.push({
      level: "warn",
      title: `Domínio oficial: ${failing?.title.toLowerCase() || "configuração pendente"}`,
      detail: "Veja o diagnóstico em “Domínio da API” abaixo. Enquanto isso, a API funciona pelo endereço do painel.",
    });
  }
  if (today?.serverErrors) {
    items.push({ level: "risk", title: `${today.serverErrors} erro(s) interno(s) hoje`, detail: "Respostas 5xx. Abra os logs e filtre por erros para ver o Request ID e a mensagem." });
  } else {
    items.push({ level: "ok", title: "Nenhum erro interno hoje", detail: "Nenhuma resposta 5xx registrada desde 00:00." });
  }
  if (today?.throttled) {
    items.push({ level: "warn", title: `${today.throttled} requisição(ões) barradas pelo limite`, detail: "Respostas 429. Se for tráfego legítimo, aumente o limite por minuto da chave." });
  }
  if (today?.denied && today.denied >= 10) {
    items.push({ level: "warn", title: `${today.denied} acessos negados hoje`, detail: "Respostas 401/403: chave inválida, desativada, IP fora da lista ou endpoint sem permissão." });
  }
  const now = Date.now();
  const active = keys.filter((k) => k.isActive && !(k.expiresAt && new Date(k.expiresAt).getTime() < now));
  const exposed = active.filter(
    (k) => k.environment === "production" && k.permissions.length >= grantableCount && !k.allowedIps?.length,
  );
  if (exposed.length) {
    items.push({
      level: "risk",
      title: `${exposed.length} chave(s) com acesso total e sem restrição de IP`,
      detail: `${exposed.map((k) => k.name).join(", ")}. Restrinja os endpoints ao necessário ou limite os IPs de origem.`,
    });
  }
  const expiring = active.filter((k) => {
    const days = daysUntil(k.expiresAt);
    return days != null && days <= 14;
  });
  if (expiring.length) {
    items.push({ level: "warn", title: `${expiring.length} chave(s) expirando em até 14 dias`, detail: `${expiring.map((k) => k.name).join(", ")}. Edite a validade antes que as integrações parem.` });
  }
  const idle = active.filter((k) => new Date(k.lastUsedAt || k.createdAt).getTime() < now - 30 * DAY_MS);
  if (idle.length) {
    items.push({ level: "warn", title: `${idle.length} chave(s) ativas sem uso há mais de 30 dias`, detail: `${idle.map((k) => k.name).join(", ")}. Desative as que não estão mais em uso.` });
  }
  if (!exposed.length && !expiring.length && !idle.length && active.length) {
    items.push({ level: "ok", title: "Chaves com boa higiene", detail: "Nenhuma chave exposta, ociosa ou perto de expirar." });
  }
  return items;
}

function OverviewView({
  stats,
  keys,
  grantableCount,
  baseUrl,
  dnsStatus,
  domain,
  checkingDomain,
  onCheckDomain,
  endpointLabel,
  onCreate,
  onSeeKeys,
  onRefresh,
  refreshing,
}: {
  stats: ApiKeyStats | null;
  keys: ApiKeyItem[];
  grantableCount: number;
  baseUrl: string;
  dnsStatus: DnsStatus;
  domain: ApiDomainCheck | null;
  checkingDomain: boolean;
  onCheckDomain: () => void;
  endpointLabel: (id: string) => { method: string; path: string };
  onCreate: () => void;
  onSeeKeys: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const series = stats?.last7Days || [];
  const max = Math.max(1, ...series.map((d) => d.requests));
  const host = baseUrl.replace(/^https?:\/\//, "").split("/")[0];
  const rootDomain = host.split(".").slice(1).join(".");
  const findings = buildHealthFindings(stats, keys, domain, grantableCount);
  const worst = findings.some((f) => f.level === "risk") ? "risk" : findings.some((f) => f.level === "warn") ? "warn" : "ok";
  const successRate = stats?.today.successRate ?? 100;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={KeyRound}
          label="Chaves ativas"
          value={String(stats?.keys.active ?? 0)}
          hint={`${stats?.keys.total ?? 0} no total · ${stats?.keys.sandbox ?? 0} sandbox`}
        />
        <StatCard
          icon={Zap}
          label="Requisições hoje"
          value={formatNumber(stats?.today.requests || 0)}
          hint={`${formatNumber(stats?.today.errors || 0)} com erro · ${formatNumber(stats?.today.throttled || 0)} limitadas`}
        />
        <StatCard
          icon={CheckCircle2}
          label="Taxa de sucesso"
          value={`${successRate}%`}
          hint="Respostas 2xx e 3xx hoje"
          status={successRate >= 98 ? "ok" : successRate >= 90 ? "warn" : "risk"}
        />
        <StatCard
          icon={Timer}
          label="Latência média"
          value={`${stats?.today.avgLatency || 0} ms`}
          hint={`Pico de ${stats?.today.maxLatency || 0} ms hoje`}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-5 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white">
            <HeartPulse className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-zinc-900">Saúde e segurança</p>
            <p className="text-xs text-zinc-500">Diagnóstico automático do tráfego de hoje e da configuração das chaves</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1",
              worst === "risk"
                ? "bg-rose-50 text-rose-700 ring-rose-200"
                : worst === "warn"
                  ? "bg-amber-50 text-amber-700 ring-amber-200"
                  : "bg-emerald-50 text-emerald-700 ring-emerald-200",
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", worst === "risk" ? "bg-rose-500" : worst === "warn" ? "bg-amber-500" : "bg-emerald-500")} />
            {worst === "risk" ? "Atenção necessária" : worst === "warn" ? "Pontos de melhoria" : "Tudo certo"}
          </span>
        </div>
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="p-5">
            <FindingList items={findings} />
          </div>
          <dl className="grid grid-cols-2 gap-px border-t border-zinc-100 bg-zinc-100 lg:grid-cols-1 lg:border-l lg:border-t-0">
            {[
              ["Banco de dados", stats?.health ? `${stats.health.databaseLatency} ms` : "—"],
              ["Servidor no ar há", stats?.health ? formatUptime(stats.health.uptimeSeconds) : "—"],
              ["Erros 5xx hoje", formatNumber(stats?.today.serverErrors || 0)],
              ["Negadas 401/403", formatNumber(stats?.today.denied || 0)],
            ].map(([label, value]) => (
              <div key={label} className="bg-zinc-50/80 px-5 py-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{label}</dt>
                <dd className="mt-0.5 text-sm font-semibold text-zinc-900">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-zinc-800">Tráfego dos últimos 7 dias</p>
              <p className="text-xs text-zinc-500">Requisições por dia, com a parcela de erros em vermelho</p>
            </div>
            <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={onRefresh} disabled={refreshing}>
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Atualizar
            </Button>
          </div>
          <div className="flex h-44 items-end gap-2 sm:gap-3">
            {series.map((day) => {
              const height = (day.requests / max) * 100;
              const errorShare = day.requests ? (day.errors / day.requests) * 100 : 0;
              const label = new Date(`${day.day}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
              return (
                <div key={day.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[10px] font-semibold text-zinc-500">{day.requests || ""}</span>
                  <div
                    className="flex w-full max-w-[44px] flex-col justify-end overflow-hidden rounded-t-lg bg-gradient-to-t from-zinc-900 to-zinc-600"
                    style={{ height: `${Math.max(day.requests ? 4 : 1.5, height)}%`, opacity: day.requests ? 1 : 0.25 }}
                    title={`${day.requests} requisições, ${day.errors} erros`}
                  >
                    {errorShare > 0 ? <div className="w-full bg-rose-500" style={{ height: `${errorShare}%` }} /> : null}
                  </div>
                  <span className="text-[10px] capitalize text-zinc-400">{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-semibold text-zinc-800">Endpoints mais usados</p>
          <p className="mb-3 text-xs text-zinc-500">Últimos 7 dias</p>
          {stats?.topEndpoints.length ? (
            <div className="space-y-2">
              {stats.topEndpoints.map((item) => {
                const label = endpointLabel(item.endpointId);
                const share = (item.requests / Math.max(1, stats.topEndpoints[0].requests)) * 100;
                return (
                  <div key={item.endpointId} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <MethodBadge method={label.method} />
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-700">{label.path}</span>
                      <span className="text-xs font-semibold text-zinc-700">{formatNumber(item.requests)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                      <div className="h-full rounded-full bg-zinc-800" style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 text-center">
              <Activity className="mb-2 h-6 w-6 text-zinc-300" />
              <p className="text-xs text-zinc-500">Sem tráfego ainda. As chamadas aparecem aqui automaticamente.</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="mb-1 flex items-center gap-2">
            <Network className="h-4 w-4 text-zinc-900" />
            <p className="text-sm font-semibold text-zinc-800">Domínio da API</p>
            <span className="ml-auto">
              <DnsPill status={dnsStatus} />
            </span>
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 border-zinc-300 px-2.5 text-xs" onClick={onCheckDomain} disabled={checkingDomain}>
              <RefreshCw className={cn("h-3 w-3", checkingDomain && "animate-spin")} />
              {checkingDomain ? "Verificando…" : "Verificar DNS"}
            </Button>
          </div>
          <p className="mb-4 text-[11px] text-zinc-500">
            {domain ? `Verificado ${relativeTime(domain.checkedAt)} · ` : ""}
            Teste feito pelo servidor nos resolvedores públicos 1.1.1.1 e 8.8.8.8
          </p>

          <ol className="space-y-3">
            {(domain?.steps || DOMAIN_PLACEHOLDER).map((step, index) => (
              <li key={step.id} className="flex gap-3">
                <DomainStepIcon status={checkingDomain ? "checking" : step.status} index={index} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-zinc-900">{step.title}</p>
                  <p className="mt-0.5 break-words text-[11px] leading-relaxed text-zinc-500">{step.detail}</p>
                  {step.id === "dns" && domain?.dns.addresses.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {domain.dns.addresses.map((ip) => (
                        <code key={ip} className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
                          A {ip}
                        </code>
                      ))}
                      {domain.dns.cname.map((name) => (
                        <code key={name} className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
                          CNAME {name}
                        </code>
                      ))}
                      <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {domain.dns.cloudflare ? "Proxy Cloudflare" : "Somente DNS"}
                      </span>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>

          {domain?.hints.length ? (
            <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Como resolver</p>
              <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-700">
                {domain.hints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ol>
            </div>
          ) : null}

          {domain?.overall !== "online" ? (
            <p className="mt-3 text-[11px] text-zinc-500">
              Enquanto isso, a mesma API funciona em <code className="break-all font-mono text-zinc-700">{PROXY_URL}</code>
              {rootDomain ? ` (registro esperado: A ou CNAME "api" → ${rootDomain})` : ""}.
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-zinc-900" />
              <p className="text-sm font-semibold text-zinc-800">Chaves recentes</p>
            </div>
            {keys.length ? (
              <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={onSeeKeys}>
                Ver todas
              </Button>
            ) : null}
          </div>
          {keys.length ? (
            <div className="space-y-2">
              {keys.slice(0, 4).map((key) => {
                const state = keyState(key);
                return (
                  <div key={key.id} className="flex items-center gap-3 rounded-xl border border-zinc-100 bg-zinc-50/60 px-3 py-2">
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", key.isActive ? "bg-emerald-500" : "bg-zinc-300")} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-800">{key.name}</p>
                      <p className="truncate font-mono text-[11px] text-zinc-500">
                        {key.keyPrefix}…{key.keyLast4}
                      </p>
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", state.tone)}>{state.label}</span>
                    <span className="hidden text-[11px] text-zinc-500 sm:inline">{relativeTime(key.lastUsedAt)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 p-6 text-center">
              <KeyRound className="mb-2 h-7 w-7 text-zinc-300" />
              <p className="text-sm font-medium text-zinc-700">Nenhuma chave criada</p>
              <p className="mt-1 text-xs text-zinc-500">Crie a primeira chave para o app do gestor, do hóspede ou uma integração.</p>
              <Button type="button" size="sm" className="mt-3 gap-1.5 bg-zinc-900 hover:bg-zinc-800" onClick={onCreate}>
                <Plus className="h-3.5 w-3.5" /> Criar chave
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const DOMAIN_PLACEHOLDER: ApiDomainCheck["steps"] = [
  { id: "dns", status: "warn", title: "DNS do subdomínio", detail: "Registro A ou CNAME apontando para o servidor da Unistays." },
  { id: "ssl", status: "warn", title: "Certificado SSL", detail: "Certificado válido emitido para o subdomínio." },
  { id: "api", status: "warn", title: "API respondendo", detail: "O endereço devolve o JSON da API v1." },
];

function DomainStepIcon({ status, index }: { status: "ok" | "warn" | "error" | "checking"; index: number }) {
  return (
    <span
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
        status === "ok"
          ? "bg-emerald-100 text-emerald-700"
          : status === "error"
            ? "bg-rose-100 text-rose-700"
            : status === "warn"
              ? "bg-amber-100 text-amber-700"
              : "bg-zinc-100 text-zinc-500",
      )}
    >
      {status === "checking" ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : status === "ok" ? (
        <Check className="h-3 w-3" />
      ) : status === "error" ? (
        <XCircle className="h-3.5 w-3.5" />
      ) : (
        index + 1
      )}
    </span>
  );
}

function KeyCard({
  apiKey,
  totalEndpoints,
  modules,
  propertyNames,
  onToggle,
  onEdit,
  onRotate,
  onDelete,
  onLogs,
  onManual,
}: {
  apiKey: ApiKeyItem;
  totalEndpoints: number;
  modules: string[];
  propertyNames: string[];
  onToggle: (active: boolean) => void;
  onEdit: () => void;
  onRotate: () => void;
  onDelete: () => void;
  onLogs: () => void;
  onManual: () => void;
}) {
  const state = keyState(apiKey);
  const [secret, setSecret] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [loadingSecret, setLoadingSecret] = useState(false);

  useEffect(() => {
    setSecret(null);
    setVisible(false);
  }, [apiKey.keyPrefix, apiKey.keyLast4]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), 30000);
    return () => window.clearTimeout(timer);
  }, [visible]);

  const fetchSecret = async () => {
    if (secret) return secret;
    setLoadingSecret(true);
    const response = await api.revealApiKey(apiKey.id);
    setLoadingSecret(false);
    if (!response.success || !response.data) {
      toast.error(response.error?.message || "Não foi possível abrir a chave.");
      return null;
    }
    setSecret(response.data.secret);
    return response.data.secret;
  };

  const toggleVisible = async () => {
    if (visible) {
      setVisible(false);
      return;
    }
    if (await fetchSecret()) setVisible(true);
  };

  const copySecret = async () => {
    const value = await fetchSecret();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Chave copiada para a área de transferência");
    } catch {
      setVisible(true);
      toast.error("Não foi possível copiar automaticamente. A chave foi exibida para copiar manualmente.");
    }
  };

  return (
    <div
      className={cn(
        "rounded-2xl border bg-white p-4 shadow-sm transition-colors sm:p-5",
        apiKey.isActive ? "border-zinc-200" : "border-dashed border-zinc-300 bg-zinc-50/60",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
            apiKey.environment === "sandbox" ? "bg-zinc-200 text-zinc-700" : "bg-zinc-900 text-white",
          )}
        >
          {apiKey.environment === "sandbox" ? <FlaskConical className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-zinc-900">{apiKey.name}</p>
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", state.tone)}>{state.label}</span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                apiKey.environment === "sandbox" ? "bg-zinc-100 text-zinc-500" : "bg-zinc-100 text-zinc-700",
              )}
            >
              {apiKey.environment === "sandbox" ? "Sandbox" : "Produção"}
            </span>
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-1">
            <p
              className={cn(
                "min-w-0 font-mono text-xs",
                visible && secret ? "select-all break-all rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-800" : "truncate text-zinc-500",
              )}
            >
              {visible && secret ? secret : `${apiKey.keyPrefix}••••••••••••${apiKey.keyLast4}`}
            </p>
            {apiKey.hasSecret ? (
              <>
                <button
                  type="button"
                  onClick={() => void toggleVisible()}
                  disabled={loadingSecret}
                  title={visible ? "Ocultar chave" : "Mostrar chave"}
                  className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50"
                >
                  {loadingSecret ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : visible ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void copySecret()}
                  disabled={loadingSecret}
                  title="Copiar chave"
                  className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </>
            ) : null}
          </div>
          {!apiKey.hasSecret ? (
            <p className="mt-0.5 text-[10px] text-zinc-400">
              Criada antes do cofre de chaves — use <button type="button" onClick={onRotate} className="font-semibold text-zinc-600 underline-offset-2 hover:underline">Rotacionar</button> para poder copiá-la depois.
            </p>
          ) : null}
          {apiKey.description ? <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{apiKey.description}</p> : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Switch checked={apiKey.isActive} onCheckedChange={onToggle} aria-label="Ativar chave" />
          <span className="text-[10px] text-zinc-400">{apiKey.isActive ? "Ligada" : "Desligada"}</span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Chip icon={ShieldCheck}>
          {apiKey.permissions.length}/{totalEndpoints} endpoints
        </Chip>
        {modules.slice(0, 4).map((m) => (
          <Chip key={m}>{m}</Chip>
        ))}
        {modules.length > 4 ? <Chip>+{modules.length - 4}</Chip> : null}
        <Chip icon={Gauge}>{apiKey.rateLimit} req/min</Chip>
        <Chip icon={Globe2}>{apiKey.allowedIps?.length ? `${apiKey.allowedIps.length} IP(s)` : "Qualquer IP"}</Chip>
        <Chip icon={Cloud}>{propertyNames.length ? propertyNames.slice(0, 2).join(", ") + (propertyNames.length > 2 ? "…" : "") : "Todas as propriedades"}</Chip>
        {apiKey.expiresAt ? <Chip icon={CalendarClock}>Expira {formatDateTime(apiKey.expiresAt).slice(0, 10)}</Chip> : null}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-zinc-50 p-2.5 text-center">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-zinc-400">Hoje</p>
          <p className="text-sm font-semibold text-zinc-800">{formatNumber(apiKey.requestsToday || 0)}</p>
          {apiKey.errorsToday ? <p className="text-[10px] text-rose-600">{apiKey.errorsToday} erros</p> : null}
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-zinc-400">Total</p>
          <p className="text-sm font-semibold text-zinc-800">{formatNumber(apiKey.totalRequests)}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400">Último uso</p>
          <p className="truncate text-sm font-semibold text-zinc-800">{relativeTime(apiKey.lastUsedAt)}</p>
          {apiKey.lastUsedIp ? <p className="truncate font-mono text-[10px] text-zinc-400">{apiKey.lastUsedIp}</p> : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-3">
        <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" /> Editar
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={onLogs}>
          <ListChecks className="h-3.5 w-3.5" /> Logs
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={onManual}>
          <BookOpenText className="h-3.5 w-3.5" /> Manual
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={onRotate}>
          <RotateCw className="h-3.5 w-3.5" /> Rotacionar
        </Button>
        <Button type="button" size="sm" variant="ghost" className="ml-auto h-8 gap-1.5 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" /> Revogar
        </Button>
      </div>
      <p className="mt-2 text-[10px] text-zinc-400">
        Criada em {formatDateTime(apiKey.createdAt)}
        {apiKey.createdByName ? ` por ${apiKey.createdByName}` : ""}
        {apiKey.rotatedAt ? ` · rotacionada em ${formatDateTime(apiKey.rotatedAt)}` : ""}
        {apiKey.revealedAt ? ` · copiada/exibida em ${formatDateTime(apiKey.revealedAt)}` : ""}
      </p>
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
      {Icon ? <Icon className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

function EmptyKeys({ hasKeys, onCreate }: { hasKeys: boolean; onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 p-10 text-center">
      <KeyRound className="mb-3 h-9 w-9 text-zinc-300" />
      <p className="text-sm font-semibold text-zinc-700">{hasKeys ? "Nenhuma chave neste filtro" : "Nenhuma chave de API ainda"}</p>
      <p className="mt-1 max-w-sm text-xs text-zinc-500">
        {hasKeys
          ? "Ajuste a busca ou o filtro para ver as outras chaves."
          : "Cada app ou integração deve ter a própria chave, com permissões mínimas por endpoint."}
      </p>
      {!hasKeys ? (
        <Button type="button" className="mt-4 gap-1.5 bg-zinc-900 hover:bg-zinc-800" onClick={onCreate}>
          <Plus className="h-4 w-4" /> Criar primeira chave
        </Button>
      ) : null}
    </div>
  );
}

function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-4">
      <h3 className="text-base font-semibold text-zinc-900">{title}</h3>
      <p className="text-sm text-zinc-500">{description}</p>
    </div>
  );
}

function IdentityStep({
  form,
  setForm,
  editing,
}: {
  form: KeyForm;
  setForm: React.Dispatch<React.SetStateAction<KeyForm>>;
  editing: boolean;
}) {
  return (
    <div className="space-y-6">
      <SectionTitle title="Identificação" description="Use um nome que diga quem consome a chave, por exemplo “App do hóspede iOS”." />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Nome da chave *</Label>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Ex.: App do gestor — Android"
            maxLength={120}
            className="h-11"
            autoFocus
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Descrição</Label>
          <Textarea
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Para que serve, quem é o responsável técnico, onde está instalada…"
            rows={3}
            maxLength={500}
          />
        </div>
      </div>

      <div>
        <Label>Ambiente</Label>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                id: "production",
                title: "Produção",
                icon: KeyRound,
                text: "Lê e grava dados reais. Prefixo usk_live_.",
              },
              {
                id: "sandbox",
                title: "Sandbox",
                icon: FlaskConical,
                text: "Lê dados reais, mas simula as escritas sem gravar nada. Prefixo usk_test_.",
              },
            ] as const
          ).map((option) => {
            const active = form.environment === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={editing}
                onClick={() => setForm((f) => ({ ...f, environment: option.id }))}
                className={cn(
                  "flex gap-3 rounded-2xl border p-4 text-left transition-all disabled:cursor-not-allowed",
                  active
                    ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900"
                    : "border-zinc-200 hover:border-zinc-300 disabled:opacity-50",
                )}
              >
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    active ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-500",
                  )}
                >
                  <option.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-zinc-900">{option.title}</span>
                  <span className="mt-0.5 block text-xs text-zinc-500">{option.text}</span>
                </span>
              </button>
            );
          })}
        </div>
        {editing ? <p className="mt-2 text-xs text-zinc-500">O ambiente não muda depois de criada; crie outra chave se precisar.</p> : null}
      </div>
    </div>
  );
}

function SecurityStep({
  form,
  setForm,
  properties,
}: {
  form: KeyForm;
  setForm: React.Dispatch<React.SetStateAction<KeyForm>>;
  properties: Array<{ id: number; name: string }>;
}) {
  return (
    <div className="space-y-6">
      <SectionTitle title="Segurança" description="Restrinja o uso da chave ao mínimo necessário." />

      <div className="flex items-start justify-between gap-4 rounded-2xl border border-zinc-200 p-4">
        <div>
          <p className="text-sm font-semibold text-zinc-800">Exigir login do usuário nos endpoints do gestor</p>
          <p className="mt-0.5 text-xs text-zinc-500">
            Ligado: apps precisam de POST /auth/login e enviam o Bearer token. Desligue só para integrações servidor-a-servidor (ERP, BI).
            Endpoints de hóspede sempre exigem o token do hóspede.
          </p>
        </div>
        <Switch checked={form.requireUserToken} onCheckedChange={(v) => setForm((f) => ({ ...f, requireUserToken: v }))} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-zinc-200 p-4">
          <Label>Limite de requisições por minuto</Label>
          <Input
            type="number"
            min={10}
            max={10000}
            value={form.rateLimit}
            onChange={(e) => setForm((f) => ({ ...f, rateLimit: Number(e.target.value) }))}
            className="h-10"
          />
          <div className="flex flex-wrap gap-1.5">
            {[60, 120, 300, 600, 1200].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setForm((f) => ({ ...f, rateLimit: n }))}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-medium",
                  form.rateLimit === n ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200",
                )}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">Acima do limite a API responde 429 com o cabeçalho Retry-After.</p>
        </div>

        <div className="space-y-2 rounded-2xl border border-zinc-200 p-4">
          <Label>Validade</Label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["never", "Sem expiração"],
                ["30", "30 dias"],
                ["90", "90 dias"],
                ["365", "1 ano"],
                ["custom", "Data específica"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setForm((f) => ({ ...f, expiration: value }))}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-medium",
                  form.expiration === value ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {form.expiration === "custom" ? (
            <Input type="date" value={form.expiresAt} onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))} className="h-10" />
          ) : null}
          <p className="text-[11px] text-zinc-500">Chaves expiradas respondem 403 até serem editadas com nova validade.</p>
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-zinc-200 p-4">
        <Label>IPs permitidos</Label>
        <Textarea
          value={form.allowedIps}
          onChange={(e) => setForm((f) => ({ ...f, allowedIps: e.target.value }))}
          placeholder={"Deixe vazio para aceitar qualquer IP\n200.150.10.20\n177.20.*"}
          rows={3}
          className="font-mono text-xs"
        />
        <p className="text-[11px] text-zinc-500">Um por linha. Use * no final para liberar uma faixa (ex.: 177.20.*). Recomendado para integrações de servidor.</p>
      </div>

      <div className="space-y-3 rounded-2xl border border-zinc-200 p-4">
        <Label>Propriedades acessíveis</Label>
        <div className="flex gap-2">
          {(
            [
              ["all", "Todas as propriedades"],
              ["selected", "Somente as selecionadas"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setForm((f) => ({ ...f, propertyMode: value }))}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium",
                form.propertyMode === value ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {form.propertyMode === "selected" ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((property) => {
              const checked = form.propertyIds.includes(property.id);
              return (
                <label
                  key={property.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm",
                    checked ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:border-zinc-300",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) =>
                      setForm((f) => ({
                        ...f,
                        propertyIds: v ? [...f.propertyIds, property.id] : f.propertyIds.filter((id) => id !== property.id),
                      }))
                    }
                  />
                  <span className="truncate">{property.name}</span>
                </label>
              );
            })}
            {!properties.length ? <p className="text-xs text-zinc-500">Nenhuma propriedade cadastrada.</p> : null}
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500">Os dados de todas as propriedades ficam disponíveis para esta chave.</p>
        )}
      </div>
    </div>
  );
}

function ReviewStep({
  form,
  catalog,
  properties,
  editing,
  moduleName,
  onJump,
}: {
  form: KeyForm;
  catalog: PublicApiCatalog;
  properties: Array<{ id: number; name: string }>;
  editing: ApiKeyItem | null;
  moduleName: (id: string) => string;
  onJump: (step: number) => void;
}) {
  const selected = catalog.endpoints.filter((e) => form.permissions.includes(e.id));
  const ips = form.allowedIps.split(/[\s,;]+/).filter(Boolean);
  const expiration =
    form.expiration === "never"
      ? "Sem expiração"
      : form.expiration === "custom"
        ? form.expiresAt.split("-").reverse().join("/")
        : `${form.expiration} dias`;
  const findings = reviewFindings(form, catalog, selected, ips);
  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + (f.level === "risk" ? 30 : f.level === "warn" ? 10 : 0), 0));

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Revisão"
        description={editing ? "Confira as alterações antes de salvar." : "A chave completa aparece logo após gerar e pode ser copiada depois pela lista de chaves."}
      />
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="flex items-center gap-4 border-b border-zinc-100 bg-zinc-50/70 px-4 py-3">
          <div className="relative h-12 w-12 shrink-0">
            <svg viewBox="0 0 36 36" className="h-12 w-12 -rotate-90">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-zinc-200" />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={`${(score / 100) * 97.4} 97.4`}
                className={score >= 80 ? "stroke-emerald-500" : score >= 50 ? "stroke-amber-500" : "stroke-rose-500"}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-zinc-900">{score}</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-900">Análise de segurança</p>
            <p className="text-xs text-zinc-500">
              {score >= 80 ? "Configuração sólida para este uso." : "Revise os pontos abaixo antes de gerar a chave."}
            </p>
          </div>
        </div>
        <div className="p-4">
          <FindingList items={findings} />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <ReviewCard title="Identificação" onEdit={() => onJump(0)}>
          <ReviewRow label="Nome" value={form.name} />
          <ReviewRow label="Ambiente" value={form.environment === "sandbox" ? "Sandbox (escritas simuladas)" : "Produção"} />
          {form.description ? <ReviewRow label="Descrição" value={form.description} /> : null}
        </ReviewCard>
        <ReviewCard title="Segurança" onEdit={() => onJump(2)}>
          <ReviewRow label="Login do usuário" value={form.requireUserToken ? "Exigido" : "Dispensado (servidor-a-servidor)"} />
          <ReviewRow label="Limite" value={`${form.rateLimit} req/min`} />
          <ReviewRow label="Validade" value={expiration} />
          <ReviewRow label="IPs" value={ips.length ? ips.join(", ") : "Qualquer IP"} />
          <ReviewRow
            label="Propriedades"
            value={
              form.propertyMode === "all"
                ? "Todas"
                : form.propertyIds.map((id) => properties.find((p) => p.id === id)?.name || `#${id}`).join(", ")
            }
          />
        </ReviewCard>
      </div>
      <ReviewCard title={`Permissões · ${selected.length} endpoints`} onEdit={() => onJump(1)}>
        <div className="grid gap-1.5 md:grid-cols-2">
          {selected.map((endpoint) => (
            <div key={endpoint.id} className="flex items-center gap-2 rounded-lg bg-zinc-50 px-2.5 py-1.5">
              <MethodBadge method={endpoint.method} />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-700">{endpoint.path}</span>
              <span className="hidden text-[10px] text-zinc-400 lg:inline">{moduleName(endpoint.module)}</span>
            </div>
          ))}
        </div>
      </ReviewCard>
    </div>
  );
}

function reviewFindings(
  form: KeyForm,
  catalog: PublicApiCatalog,
  selected: PublicApiCatalog["endpoints"],
  ips: string[],
): Finding[] {
  const items: Finding[] = [];
  const production = form.environment === "production";
  const grantable = catalog.endpoints.filter((e) => !e.alwaysAllowed).length;
  const mutating = selected.filter((e) => e.mutates);
  const full = selected.length >= grantable;

  if (production && full && !ips.length) {
    items.push({ level: "risk", title: "Acesso total em produção, aceitando qualquer IP", detail: "Se a chave vazar, todos os endpoints ficam expostos. Use um perfil menor ou restrinja os IPs." });
  } else if (full) {
    items.push({ level: "warn", title: "Acesso a todos os endpoints", detail: "Prefira liberar só o que o app ou a integração realmente usa." });
  } else {
    items.push({ level: "ok", title: `Escopo restrito a ${selected.length} de ${grantable} endpoints`, detail: "Princípio do menor privilégio aplicado." });
  }
  if (production && mutating.length && !form.requireUserToken) {
    items.push({
      level: ips.length ? "warn" : "risk",
      title: `${mutating.length} endpoint(s) de escrita sem login do usuário`,
      detail: "Check-in, check-out e afins poderão ser chamados só com a chave. Ative “Exigir login” ou restrinja os IPs.",
    });
  }
  if (ips.length) {
    items.push({ level: "ok", title: `Restrita a ${ips.length} IP(s) de origem`, detail: ips.join(", ") });
  } else if (production && !form.requireUserToken) {
    items.push({ level: "warn", title: "Sem restrição de IP para uso servidor-a-servidor", detail: "Integrações de servidor têm IP fixo; cadastre-o para bloquear o resto." });
  }
  if (form.expiration === "never") {
    items.push({ level: production ? "warn" : "ok", title: "Chave sem data de expiração", detail: "Uma validade de 90 dias a 1 ano força a rotação periódica." });
  } else {
    items.push({ level: "ok", title: "Expiração definida", detail: "A chave para sozinha na data escolhida." });
  }
  if (form.rateLimit > 1200) {
    items.push({ level: "warn", title: `Limite alto: ${form.rateLimit} req/min`, detail: "Limites altos facilitam abuso. Apps costumam precisar de 60 a 300." });
  }
  if (!production) {
    items.push({ level: "ok", title: "Ambiente sandbox", detail: "Escritas são simuladas; nenhum dado real é alterado." });
  }
  const order = { risk: 0, warn: 1, ok: 2 };
  return items.sort((a, b) => order[a.level] - order[b.level]);
}

function ReviewCard({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-zinc-800">{title}</p>
        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={onEdit}>
          <Pencil className="h-3 w-3" /> Alterar
        </Button>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3 text-xs">
      <span className="w-28 shrink-0 text-zinc-500">{label}</span>
      <span className="min-w-0 flex-1 break-words font-medium text-zinc-800">{value}</span>
    </div>
  );
}

function SecretView({ secret, baseUrl }: { secret: { value: string; key: ApiKeyItem; rotated: boolean }; baseUrl: string }) {
  const loginBody =
    secret.key.permissions.includes("guest.stay") && !secret.key.permissions.includes("manager.dashboard")
      ? '{"type":"guest","email":"hospede@email.com","password":"senha"}'
      : '{"type":"staff","email":"gestor@empresa.com","password":"senha"}';
  const quickstart = [
    "# 1. Login (gera o access token)",
    `curl -X POST "${baseUrl}/auth/login" \\`,
    `  -H "X-API-Key: ${secret.value}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${loginBody}'`,
    "",
    "# 2. Chamada autenticada",
    `curl "${baseUrl}/${secret.key.permissions.includes("properties.list") ? "properties" : "guest/stay"}" \\`,
    `  -H "X-API-Key: ${secret.value}" \\`,
    `  -H "Authorization: Bearer <accessToken>"`,
  ].join("\n");
  const envFile = [
    "# Unistays API pública",
    `UNISTAYS_API_URL=${baseUrl}`,
    `UNISTAYS_API_KEY=${secret.value}`,
    "",
  ].join("\n");

  const [check, setCheck] = useState<
    | { state: "idle" | "loading" }
    | { state: "ok"; endpoints: number; remaining: string; limit: string; requestId: string; ms: number }
    | { state: "error"; message: string; requestId?: string }
  >({ state: "idle" });

  const verify = async () => {
    setCheck({ state: "loading" });
    const started = performance.now();
    try {
      const response = await fetch(`${PROXY_URL}/me`, { headers: { "X-API-Key": secret.value } });
      const json = await response.json().catch(() => null);
      const requestId = response.headers.get("X-Request-Id") || json?.error?.requestId || json?.data?.requestId || "";
      if (!response.ok || !json?.success) {
        setCheck({ state: "error", message: json?.error?.message || `HTTP ${response.status}`, requestId });
        return;
      }
      setCheck({
        state: "ok",
        endpoints: Array.isArray(json.data?.permissions) ? json.data.permissions.length : 0,
        remaining: String(json.data?.rateLimit?.remaining ?? "—"),
        limit: String(json.data?.rateLimit?.limit ?? secret.key.rateLimit),
        requestId,
        ms: Math.round(performance.now() - started),
      });
    } catch {
      setCheck({ state: "error", message: "Não foi possível conectar à API." });
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" />
        </span>
        <h3 className="mt-3 text-lg font-semibold text-zinc-900">
          {secret.rotated ? "Nova chave gerada" : "Chave criada com sucesso"}
        </h3>
        <p className="mt-1 text-sm text-zinc-500">
          {secret.key.name} · {secret.key.environment === "sandbox" ? "Sandbox" : "Produção"} · {secret.key.permissions.length} endpoints
        </p>
      </div>

      <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          A chave fica guardada criptografada. Administradores podem <strong>mostrar ou copiar</strong> de novo pela lista de chaves ou carregá-la no Console. Se ela vazar, use “Rotacionar”.
          {secret.rotated ? " A chave anterior já parou de funcionar." : ""}
        </p>
      </div>

      <div className="rounded-2xl bg-zinc-950 p-5 ring-1 ring-zinc-800">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">X-API-Key</p>
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all font-mono text-sm text-emerald-300">{secret.value}</code>
          <CopyButton value={secret.value} tone="dark" text="Copiar" label="Chave copiada" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 bg-white text-xs text-zinc-900 hover:bg-zinc-200"
            onClick={() => void verify()}
            disabled={check.state === "loading"}
          >
            {check.state === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            Verificar chave
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
            onClick={() => downloadText("unistays-api.env", envFile)}
          >
            <Download className="h-3.5 w-3.5" /> Baixar .env
          </Button>
          <CopyButton value={envFile} tone="dark" text="Copiar .env" label="Variáveis copiadas" />
        </div>
      </div>

      {check.state === "ok" ? (
        <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-zinc-900">Chave válida e autenticando ({check.ms} ms)</p>
            <p className="mt-0.5 text-xs text-zinc-600">
              {check.endpoints} endpoints liberados · {check.remaining}/{check.limit} requisições restantes neste minuto
            </p>
            {check.requestId ? <p className="mt-1 font-mono text-[11px] text-zinc-500">Request ID {check.requestId}</p> : null}
          </div>
        </div>
      ) : check.state === "error" ? (
        <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-sm">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-zinc-900">{check.message}</p>
            <p className="mt-0.5 text-xs text-zinc-600">Se a chave tem restrição de IP, o teste a partir do painel pode ser bloqueado; isso é esperado.</p>
            {check.requestId ? <p className="mt-1 font-mono text-[11px] text-zinc-500">Request ID {check.requestId}</p> : null}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">Primeiros passos</p>
        <CodeBlock code={quickstart} />
      </div>
    </div>
  );
}
