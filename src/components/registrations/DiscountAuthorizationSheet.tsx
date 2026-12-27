import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Ban,
  Calculator,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  Percent,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Wand2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { LateralSheet, LateralSheetStepNav } from "@/components/registrations/LateralSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  type DiscountAuthEvent,
  type DiscountAuthLog,
  type DiscountAuthRules,
  type DiscountAuthSettings,
} from "@/lib/api";

interface DiscountAuthorizationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STEPS = [
  { id: "overview", title: "Visão geral", description: "Status da proteção", icon: LayoutDashboard },
  { id: "password", title: "Senha", description: "Cadastrar ou trocar", icon: KeyRound },
  { id: "rules", title: "Regras", description: "Limites e bloqueios", icon: SlidersHorizontal },
  { id: "history", title: "Histórico", description: "Auditoria de uso", icon: History },
];

const EVENT_META: Record<DiscountAuthEvent, { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }> = {
  authorized: { label: "Autorizado", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  denied: { label: "Senha incorreta", icon: XCircle, tone: "bg-red-50 text-red-700 ring-red-200" },
  locked: { label: "Bloqueado", icon: Lock, tone: "bg-orange-50 text-orange-700 ring-orange-200" },
  blocked_max: { label: "Acima do máximo", icon: Ban, tone: "bg-rose-50 text-rose-700 ring-rose-200" },
  password_changed: { label: "Senha alterada", icon: KeyRound, tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  password_removed: { label: "Senha removida", icon: Trash2, tone: "bg-slate-100 text-slate-700 ring-slate-200" },
  rules_updated: { label: "Regras alteradas", icon: SlidersHorizontal, tone: "bg-violet-50 text-violet-700 ring-violet-200" },
};

const HISTORY_FILTERS: Array<{ id: "all" | DiscountAuthEvent; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "authorized", label: "Autorizados" },
  { id: "denied", label: "Negados" },
  { id: "locked", label: "Bloqueios" },
  { id: "blocked_max", label: "Acima do máximo" },
  { id: "password_changed", label: "Trocas de senha" },
  { id: "rules_updated", label: "Regras" },
];

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const parseNum = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function relativeDays(value: string | null): string {
  if (!value) return "nunca";
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "há 1 dia";
  return `há ${days} dias`;
}

function passwordStrength(value: string): { score: number; label: string; tone: string; tips: string[] } {
  const checks = [
    { ok: value.length >= 8, tip: "8+ caracteres" },
    { ok: value.length >= 12, tip: "12+ caracteres" },
    { ok: /[a-z]/.test(value) && /[A-Z]/.test(value), tip: "maiúsculas e minúsculas" },
    { ok: /\d/.test(value), tip: "números" },
    { ok: /[^A-Za-z0-9]/.test(value), tip: "símbolos" },
  ];
  const score = checks.filter((c) => c.ok).length;
  const tips = checks.filter((c) => !c.ok).map((c) => c.tip);
  if (!value) return { score: 0, label: "—", tone: "bg-slate-200", tips };
  if (score <= 1) return { score, label: "Fraca", tone: "bg-red-500", tips };
  if (score <= 2) return { score, label: "Razoável", tone: "bg-amber-500", tips };
  if (score <= 3) return { score, label: "Boa", tone: "bg-sky-500", tips };
  return { score, label: "Forte", tone: "bg-emerald-500", tips };
}

function generatePassword(length = 12): string {
  const groups = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#$%&*!?"];
  const all = groups.join("");
  const random = new Uint32Array(length);
  crypto.getRandomValues(random);
  const chars = Array.from(random, (n, i) => (i < groups.length ? groups[i][n % groups[i].length] : all[n % all.length]));
  const order = new Uint32Array(chars.length);
  crypto.getRandomValues(order);
  return chars
    .map((c, i) => ({ c, k: order[i] }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c)
    .join("");
}

function Section({
  icon: Icon,
  title,
  description,
  children,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {description ? <p className="text-xs text-slate-500">{description}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-slate-700">{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div>
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

function SuffixInput({
  value,
  onChange,
  suffix,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <Input
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        className="h-11 rounded-xl border-slate-200 pr-14"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">{suffix}</span>
    </div>
  );
}

interface RulesDraft {
  enabled: boolean;
  thresholdPercent: string;
  applyToFixedDiscounts: boolean;
  maxDiscountPercent: string;
  requireReason: boolean;
  maxAttempts: string;
  lockoutMinutes: string;
  passwordRotationDays: string;
}

const draftFrom = (s: DiscountAuthRules): RulesDraft => ({
  enabled: s.enabled,
  thresholdPercent: String(s.thresholdPercent),
  applyToFixedDiscounts: s.applyToFixedDiscounts,
  maxDiscountPercent: s.maxDiscountPercent != null ? String(s.maxDiscountPercent) : "",
  requireReason: s.requireReason,
  maxAttempts: String(s.maxAttempts),
  lockoutMinutes: String(s.lockoutMinutes),
  passwordRotationDays: s.passwordRotationDays != null ? String(s.passwordRotationDays) : "",
});

export function DiscountAuthorizationSheet({ open, onOpenChange }: DiscountAuthorizationSheetProps) {
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState<DiscountAuthSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);

  const [draft, setDraft] = useState<RulesDraft | null>(null);
  const [savingRules, setSavingRules] = useState(false);

  const [simTotal, setSimTotal] = useState("1000");
  const [simDiscount, setSimDiscount] = useState("10");
  const [simType, setSimType] = useState<"percent" | "fixed">("percent");

  const [logs, setLogs] = useState<DiscountAuthLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logFilter, setLogFilter] = useState<"all" | DiscountAuthEvent>("all");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const res = await api.getDiscountAuthSettings();
    if (res.success && res.data) {
      setSettings(res.data);
      setDraft(draftFrom(res.data));
    } else {
      setLoadError(res.error?.message || "Não foi possível carregar as configurações.");
    }
    setLoading(false);
  }, []);

  const loadLogs = useCallback(async (event: "all" | DiscountAuthEvent) => {
    setLogsLoading(true);
    const res = await api.getDiscountAuthLogs({ event: event === "all" ? undefined : event, limit: 100 });
    if (res.success && Array.isArray(res.data)) setLogs(res.data);
    else toast.error(res.error?.message || "Não foi possível carregar o histórico.");
    setLogsLoading(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setNewPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    void load();
  }, [open, load]);

  useEffect(() => {
    if (open && step === 3) void loadLogs(logFilter);
  }, [open, step, logFilter, loadLogs]);

  const applySettings = (next: DiscountAuthSettings) => {
    setSettings(next);
    setDraft(draftFrom(next));
  };

  const rulesDirty = useMemo(() => {
    if (!settings || !draft) return false;
    return JSON.stringify(draftFrom(settings)) !== JSON.stringify(draft);
  }, [settings, draft]);

  const strength = passwordStrength(newPassword);
  const passwordMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordReady = newPassword.trim().length >= 6 && newPassword === confirmPassword;

  const savePassword = async () => {
    if (!passwordReady) {
      toast.error(newPassword.trim().length < 6 ? "A senha precisa ter pelo menos 6 caracteres." : "As senhas não conferem.");
      return;
    }
    setSavingPassword(true);
    const res = await api.setDiscountAuthPassword(newPassword);
    setSavingPassword(false);
    if (res.success && res.data) {
      applySettings(res.data);
      setNewPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      toast.success("Senha de autorização salva. Já vale na tela de reservas.");
      setStep(0);
    } else {
      toast.error(res.error?.message || "Não foi possível salvar a senha.");
    }
  };

  const removePassword = async () => {
    setRemoveOpen(false);
    const res = await api.removeDiscountAuthPassword();
    if (res.success && res.data) {
      applySettings(res.data);
      toast.success("Senha removida.");
    } else {
      toast.error(res.error?.message || "Não foi possível remover a senha.");
    }
  };

  const saveRules = async () => {
    if (!draft) return;
    const threshold = parseNum(draft.thresholdPercent);
    const max = parseNum(draft.maxDiscountPercent);
    const attempts = parseNum(draft.maxAttempts);
    const lockout = parseNum(draft.lockoutMinutes);
    const rotation = parseNum(draft.passwordRotationDays);
    if (threshold == null || Number.isNaN(threshold) || threshold < 0 || threshold > 100) {
      toast.error("Informe um limite sem senha entre 0% e 100%.");
      return;
    }
    if (max != null && (Number.isNaN(max) || max <= 0 || max > 100 || max < threshold)) {
      toast.error("O desconto máximo deve ficar entre o limite sem senha e 100%.");
      return;
    }
    setSavingRules(true);
    const res = await api.updateDiscountAuthRules({
      enabled: draft.enabled,
      thresholdPercent: threshold,
      applyToFixedDiscounts: draft.applyToFixedDiscounts,
      maxDiscountPercent: max,
      requireReason: draft.requireReason,
      maxAttempts: attempts ?? 5,
      lockoutMinutes: lockout ?? 15,
      passwordRotationDays: rotation,
    });
    setSavingRules(false);
    if (res.success && res.data) {
      applySettings(res.data);
      toast.success("Regras de autorização atualizadas.");
    } else {
      toast.error(res.error?.message || "Não foi possível salvar as regras.");
    }
  };

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Senha copiada. Guarde em local seguro.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  const status = useMemo(() => {
    if (!settings) return null;
    if (!settings.enabled) return { tone: "slate", icon: ShieldOff, title: "Proteção desativada", text: "Qualquer desconto é aplicado sem senha." };
    if (!settings.hasPassword)
      return { tone: "red", icon: ShieldAlert, title: "Senha não cadastrada", text: "Descontos acima do limite ficam bloqueados até cadastrar uma senha." };
    if (settings.passwordExpired)
      return { tone: "amber", icon: AlertTriangle, title: "Senha vencida", text: "A política pede troca periódica. Cadastre uma nova senha." };
    if (settings.passwordSource === "env")
      return { tone: "amber", icon: AlertTriangle, title: "Usando senha legada do servidor", text: "Cadastre a senha aqui para gerenciar pelo sistema." };
    return { tone: "emerald", icon: ShieldCheck, title: "Proteção ativa", text: `Descontos acima de ${pct(settings.thresholdPercent)} exigem senha.` };
  }, [settings]);

  const simulation = useMemo(() => {
    if (!draft) return null;
    const total = parseNum(simTotal) ?? 0;
    const discount = parseNum(simDiscount) ?? 0;
    const threshold = parseNum(draft.thresholdPercent) ?? 0;
    const max = parseNum(draft.maxDiscountPercent);
    const percent = simType === "percent" ? discount : total > 0 ? (discount / total) * 100 : 0;
    const amount = simType === "percent" ? (total * discount) / 100 : discount;
    let result: { tone: string; label: string; text: string };
    if (!draft.enabled || percent <= threshold) result = { tone: "emerald", label: "Livre", text: "Aplicado direto, sem senha." };
    else if (simType === "fixed" && !draft.applyToFixedDiscounts)
      result = { tone: "amber", label: "Livre (R$ não verificado)", text: "Descontos em R$ estão fora da regra." };
    else if (max != null && percent > max) result = { tone: "red", label: "Bloqueado", text: `Acima do máximo de ${pct(max)}, nem com senha.` };
    else result = { tone: "sky", label: "Requer senha", text: draft.requireReason ? "Pede senha e motivo do desconto." : "Pede a senha de autorização." };
    return { percent, amount, final: Math.max(0, total - amount), result };
  }, [draft, simTotal, simDiscount, simType]);

  const toneClasses: Record<string, string> = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
    red: "border-red-200 bg-red-50 text-red-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    slate: "border-slate-200 bg-slate-50 text-slate-700",
    sky: "border-sky-200 bg-sky-50 text-sky-800",
  };

  const renderOverview = (s: DiscountAuthSettings) => (
    <div className="space-y-4">
      {status ? (
        <div className={cn("flex items-start gap-3 rounded-2xl border p-4", toneClasses[status.tone])}>
          <status.icon className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{status.title}</p>
            <p className="text-xs opacity-90">{status.text}</p>
          </div>
          {status.tone !== "emerald" && status.tone !== "slate" ? (
            <Button size="sm" className="shrink-0 gap-1.5" onClick={() => setStep(1)}>
              <KeyRound className="h-3.5 w-3.5" /> Cadastrar senha
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Sem senha até", value: s.enabled ? pct(s.thresholdPercent) : "Ilimitado", icon: Percent },
          { label: "Máximo com senha", value: s.maxDiscountPercent != null ? pct(s.maxDiscountPercent) : "Sem teto", icon: Ban },
          { label: "Tentativas", value: `${s.maxAttempts} · ${s.lockoutMinutes} min`, icon: Lock },
          { label: "Desconto em R$", value: s.applyToFixedDiscounts ? "Verificado" : "Livre", icon: Calculator },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-center gap-1.5 text-slate-500">
              <k.icon className="h-3.5 w-3.5" />
              <p className="text-[10px] font-semibold uppercase tracking-wider">{k.label}</p>
            </div>
            <p className="mt-1.5 text-lg font-semibold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      <Section icon={KeyRound} title="Senha de autorização" description="Usada pela equipe ao aplicar descontos acima do limite">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Origem</p>
            <p className="text-sm font-semibold text-slate-900">
              {s.passwordSource === "database" ? "Cadastrada no sistema" : s.passwordSource === "env" ? "Servidor (.env legado)" : "Não cadastrada"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Última troca</p>
            <p className="text-sm font-semibold text-slate-900">
              {s.passwordSource === "database" ? relativeDays(s.passwordUpdatedAt) : "—"}
            </p>
            {s.passwordSource === "database" && s.passwordUpdatedBy ? (
              <p className="truncate text-[11px] text-slate-500">por {s.passwordUpdatedBy}</p>
            ) : null}
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Troca obrigatória</p>
            <p className="text-sm font-semibold text-slate-900">
              {s.passwordRotationDays ? `A cada ${s.passwordRotationDays} dias` : "Não exigida"}
            </p>
          </div>
        </div>
      </Section>

      <Section
        icon={History}
        title="Últimos 30 dias"
        description="Uso da autorização na tela de reservas"
        action={
          <Button variant="ghost" size="sm" className="text-xs text-sky-700" onClick={() => setStep(3)}>
            Ver histórico
          </Button>
        }
      >
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-emerald-50 p-3">
            <p className="text-2xl font-bold text-emerald-700">{s.stats.authorized}</p>
            <p className="text-[11px] text-emerald-700/80">Autorizados</p>
          </div>
          <div className="rounded-xl bg-red-50 p-3">
            <p className="text-2xl font-bold text-red-700">{s.stats.denied}</p>
            <p className="text-[11px] text-red-700/80">Senha incorreta</p>
          </div>
          <div className="rounded-xl bg-orange-50 p-3">
            <p className="text-2xl font-bold text-orange-700">{s.stats.locked}</p>
            <p className="text-[11px] text-orange-700/80">Bloqueios</p>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">Última autorização: {formatDateTime(s.stats.lastAuthorizedAt)}</p>
      </Section>
    </div>
  );

  const renderPassword = (s: DiscountAuthSettings) => (
    <div className="space-y-4">
      <Section
        icon={KeyRound}
        title={s.passwordSource === "database" ? "Trocar senha" : "Cadastrar senha"}
        description="A senha é guardada criptografada (hash). Ninguém consegue visualizá-la depois de salva."
        action={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 border-slate-200"
            onClick={() => {
              const value = generatePassword();
              setNewPassword(value);
              setConfirmPassword(value);
              setShowPassword(true);
            }}
          >
            <Wand2 className="h-3.5 w-3.5" /> Gerar senha forte
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nova senha" hint="Mínimo de 6 caracteres">
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={newPassword}
                autoComplete="new-password"
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-11 rounded-xl border-slate-200 pr-20 font-mono"
                placeholder="Digite a nova senha"
              />
              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-0.5">
                {newPassword ? (
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => void copyToClipboard(newPassword)}>
                    <Copy className="h-4 w-4 text-slate-500" />
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? <EyeOff className="h-4 w-4 text-slate-500" /> : <Eye className="h-4 w-4 text-slate-500" />}
                </Button>
              </div>
            </div>
          </Field>
          <Field label="Confirmar senha">
            <Input
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              autoComplete="new-password"
              onChange={(e) => setConfirmPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void savePassword();
              }}
              className={cn("h-11 rounded-xl border-slate-200 font-mono", passwordMismatch && "border-red-300 focus-visible:ring-red-200")}
              placeholder="Repita a senha"
            />
            {passwordMismatch ? <p className="text-[11px] font-medium text-red-600">As senhas não conferem.</p> : null}
          </Field>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">Força da senha</span>
            <span className="font-semibold text-slate-900">{strength.label}</span>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full", i < strength.score ? strength.tone : "bg-slate-200")} />
            ))}
          </div>
          {newPassword && strength.tips.length ? (
            <p className="mt-2 text-[11px] text-slate-500">Para fortalecer, use: {strength.tips.join(", ")}.</p>
          ) : null}
        </div>
      </Section>

      <Section icon={ShieldCheck} title="Boas práticas" description="Como manter a autorização segura">
        <ul className="space-y-2 text-xs text-slate-600">
          {[
            "Compartilhe a senha só com quem pode aprovar descontos (gerência).",
            "Troque a senha quando alguém da gerência sair da equipe.",
            "Ative a troca obrigatória em Regras para renovar a senha periodicamente.",
            "Cada uso fica registrado no Histórico com usuário, valor, motivo e IP.",
          ].map((tip) => (
            <li key={tip} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              {tip}
            </li>
          ))}
        </ul>
      </Section>

      {s.passwordSource === "database" ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/60 p-4">
          <div>
            <p className="text-sm font-semibold text-red-800">Remover senha</p>
            <p className="text-xs text-red-700/80">
              Sem senha, descontos acima do limite ficam bloqueados (ou voltam a usar a senha legada do servidor, se existir).
            </p>
          </div>
          <Button variant="outline" size="sm" className="shrink-0 gap-1.5 border-red-200 text-red-700 hover:bg-red-100" onClick={() => setRemoveOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Remover
          </Button>
        </div>
      ) : null}
    </div>
  );

  const renderRules = (d: RulesDraft) => (
    <div className="space-y-4">
      <Section icon={ShieldCheck} title="Proteção" description="Liga ou desliga a exigência de senha nos descontos">
        <ToggleRow
          title="Exigir senha para descontos acima do limite"
          description="Desligado, qualquer desconto é aplicado direto na reserva."
          checked={d.enabled}
          onChange={(v) => setDraft({ ...d, enabled: v })}
        />
      </Section>

      <Section icon={Percent} title="Limites de desconto" description="Calculados sobre o total da reserva antes do desconto">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Livre sem senha até" hint="Acima deste percentual a equipe precisa da senha">
            <SuffixInput value={d.thresholdPercent} onChange={(v) => setDraft({ ...d, thresholdPercent: v })} suffix="%" placeholder="5" />
          </Field>
          <Field label="Desconto máximo (mesmo com senha)" hint="Deixe vazio para não ter teto">
            <SuffixInput value={d.maxDiscountPercent} onChange={(v) => setDraft({ ...d, maxDiscountPercent: v })} suffix="%" placeholder="Sem teto" />
          </Field>
        </div>
        <div className="mt-4 space-y-3">
          <ToggleRow
            title="Verificar também descontos em R$"
            description="Converte o valor fixo em % do total. Evita burlar o limite trocando % por R$."
            checked={d.applyToFixedDiscounts}
            onChange={(v) => setDraft({ ...d, applyToFixedDiscounts: v })}
          />
          <ToggleRow
            title="Exigir motivo do desconto"
            description="O motivo é pedido junto com a senha e fica no histórico."
            checked={d.requireReason}
            onChange={(v) => setDraft({ ...d, requireReason: v })}
          />
        </div>
      </Section>

      <Section icon={Lock} title="Proteção contra tentativas" description="Bloqueia o usuário após errar a senha várias vezes">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tentativas antes de bloquear">
            <SuffixInput value={d.maxAttempts} onChange={(v) => setDraft({ ...d, maxAttempts: v })} suffix="vezes" placeholder="5" />
          </Field>
          <Field label="Tempo de bloqueio">
            <SuffixInput value={d.lockoutMinutes} onChange={(v) => setDraft({ ...d, lockoutMinutes: v })} suffix="min" placeholder="15" />
          </Field>
          <Field label="Troca obrigatória da senha" hint="Vazio = sem prazo">
            <SuffixInput value={d.passwordRotationDays} onChange={(v) => setDraft({ ...d, passwordRotationDays: v })} suffix="dias" placeholder="—" />
          </Field>
        </div>
      </Section>

      {simulation ? (
        <Section icon={Calculator} title="Simulador" description="Teste como a regra se comporta antes de salvar">
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Total da reserva">
              <SuffixInput value={simTotal} onChange={setSimTotal} suffix="R$" />
            </Field>
            <Field label="Desconto">
              <SuffixInput value={simDiscount} onChange={setSimDiscount} suffix={simType === "percent" ? "%" : "R$"} />
            </Field>
            <Field label="Tipo">
              <div className="flex h-11 rounded-xl border border-slate-200 p-1">
                {(["percent", "fixed"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSimType(t)}
                    className={cn(
                      "flex-1 rounded-lg px-3 text-xs font-semibold transition",
                      simType === t ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
                    )}
                  >
                    {t === "percent" ? "%" : "R$"}
                  </button>
                ))}
              </div>
            </Field>
          </div>
          <div className={cn("mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3", toneClasses[simulation.result.tone])}>
            <div>
              <p className="text-sm font-semibold">{simulation.result.label}</p>
              <p className="text-xs opacity-90">{simulation.result.text}</p>
            </div>
            <div className="text-right text-xs">
              <p>
                Desconto: <strong>{pct(Math.round(simulation.percent * 100) / 100)}</strong> · {brl(simulation.amount)}
              </p>
              <p>
                Total final: <strong>{brl(simulation.final)}</strong>
              </p>
            </div>
          </div>
        </Section>
      ) : null}
    </div>
  );

  const renderHistory = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {HISTORY_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setLogFilter(f.id)}
            className={cn(
              "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition",
              logFilter === f.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {f.label}
          </button>
        ))}
        <Button variant="ghost" size="sm" className="ml-auto gap-1.5 text-xs" onClick={() => void loadLogs(logFilter)} disabled={logsLoading}>
          <RefreshCw className={cn("h-3.5 w-3.5", logsLoading && "animate-spin")} /> Atualizar
        </Button>
      </div>

      {logsLoading && !logs.length ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando histórico…
        </div>
      ) : !logs.length ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
          <History className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">Nenhum registro</p>
          <p className="text-xs text-slate-500">Os usos da senha aparecem aqui assim que a equipe aplicar descontos.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {logs.map((log) => {
            const meta = EVENT_META[log.event] ?? EVENT_META.rules_updated;
            return (
              <div key={log.id} className="flex items-start gap-3 border-b border-slate-100 p-3 last:border-b-0 sm:p-4">
                <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1", meta.tone)}>
                  <meta.icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <p className="text-sm font-semibold text-slate-900">{meta.label}</p>
                    {log.discountPercent != null ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {pct(log.discountPercent)}
                        {log.discountAmount != null ? ` · ${brl(log.discountAmount)}` : ""}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <UserRound className="h-3 w-3" /> {log.userName ?? "Usuário removido"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {formatDateTime(log.createdAt)}
                    </span>
                    {log.grossTotal != null ? <span>Reserva de {brl(log.grossTotal)}</span> : null}
                    {log.ip ? <span className="font-mono text-[11px]">{log.ip}</span> : null}
                  </p>
                  {log.reason ? <p className="mt-1 rounded-lg bg-slate-50 px-2 py-1 text-xs text-slate-700">“{log.reason}”</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderStep = () => {
    if (!loading && loadError) {
      return (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-20 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <p className="font-semibold text-slate-900">Não foi possível abrir a autorização de descontos</p>
          <p className="text-sm text-slate-500">{loadError}</p>
          {/não encontrada/i.test(loadError) ? (
            <p className="text-xs text-slate-500">O servidor ainda está na versão anterior. Refaça o deploy do backend.</p>
          ) : null}
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente
          </Button>
        </div>
      );
    }
    if (loading || !settings || !draft) {
      return (
        <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Carregando configurações…
        </div>
      );
    }
    switch (step) {
      case 0:
        return renderOverview(settings);
      case 1:
        return renderPassword(settings);
      case 2:
        return renderRules(draft);
      default:
        return renderHistory();
    }
  };

  const checklist = settings
    ? [
        { label: "Proteção ativada", done: settings.enabled },
        { label: "Senha cadastrada no sistema", done: settings.passwordSource === "database" && !settings.passwordExpired },
        { label: "Descontos em R$ verificados", done: settings.applyToFixedDiscounts },
        { label: "Motivo obrigatório", done: settings.requireReason },
        { label: "Teto de desconto definido", done: settings.maxDiscountPercent != null },
      ]
    : [];
  const score = checklist.length ? Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100) : 0;

  const sidebar = (
    <div className="flex h-full flex-col">
      <LateralSheetStepNav steps={STEPS} currentIndex={step} onStepClick={setStep} />
      {settings ? (
        <div className="m-4 mt-auto rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Nível de proteção</p>
            <span className={cn("text-xs font-semibold", score >= 80 ? "text-emerald-600" : score >= 40 ? "text-amber-600" : "text-red-600")}>
              {score}%
            </span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn("h-full rounded-full transition-all", score >= 80 ? "bg-emerald-500" : score >= 40 ? "bg-amber-400" : "bg-red-500")}
              style={{ width: `${score}%` }}
            />
          </div>
          <ul className="space-y-2">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-xs">
                {item.done ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4 text-slate-300" />}
                <span className={item.done ? "text-slate-700" : "text-slate-500"}>{item.label}</span>
              </li>
            ))}
          </ul>
          {settings.updatedAt ? (
            <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
              Atualizado {formatDateTime(settings.updatedAt)}
              {settings.updatedBy ? ` por ${settings.updatedBy}` : ""}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const mobileNav = (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-2">
      {STEPS.map((s, i) => (
        <button
          key={s.id}
          type="button"
          onClick={() => setStep(i)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
            i === step ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
          )}
        >
          <s.icon className="h-3 w-3" />
          {s.title}
        </button>
      ))}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" className="border-slate-200" onClick={() => onOpenChange(false)}>
        Fechar
      </Button>
      {step === 1 && settings ? (
        <Button className="gap-2" onClick={() => void savePassword()} disabled={!passwordReady || savingPassword}>
          {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {settings.passwordSource === "database" ? "Salvar nova senha" : "Cadastrar senha"}
        </Button>
      ) : step === 2 && settings ? (
        <div className="flex items-center gap-2">
          {rulesDirty ? (
            <Button variant="ghost" onClick={() => setDraft(draftFrom(settings))}>
              Descartar
            </Button>
          ) : null}
          <Button className="gap-2" onClick={() => void saveRules()} disabled={!rulesDirty || savingRules}>
            {savingRules ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar regras
          </Button>
        </div>
      ) : step === 0 && settings ? (
        <Button className="gap-2" onClick={() => setStep(1)}>
          <KeyRound className="h-4 w-4" />
          {settings.passwordSource === "database" ? "Trocar senha" : "Cadastrar senha"}
        </Button>
      ) : null}
    </div>
  );

  const handleOpenChange = (next: boolean) => {
    if (!next && rulesDirty && !window.confirm("Há alterações nas regras que não foram salvas. Fechar mesmo assim?")) return;
    onOpenChange(next);
  };

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={handleOpenChange}
        title="Autorização de Descontos"
        subtitle="Senha, limites e auditoria dos descontos aplicados nas reservas"
        badge="Segurança"
        badgeIcon={ShieldCheck}
        headerMeta={status?.title}
        sidebar={sidebar}
        mobileNav={mobileNav}
        footer={footer}
        maxWidthClass="sm:max-w-5xl"
        contentClassName="bg-slate-50/60"
      >
        <div className="mx-auto max-w-3xl p-4 sm:p-6">
          <div className="mb-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600">{STEPS[step].title}</p>
            <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{STEPS[step].description}</h2>
          </div>
          {renderStep()}
        </div>
      </LateralSheet>

      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover a senha de autorização?</AlertDialogTitle>
            <AlertDialogDescription>
              Descontos acima de {settings ? pct(settings.thresholdPercent) : "do limite"} deixam de poder ser autorizados até uma nova senha ser cadastrada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={() => void removePassword()}>
              Remover senha
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
