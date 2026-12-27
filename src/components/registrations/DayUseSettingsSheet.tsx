import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Baby,
  Building2,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Package,
  Pencil,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { LateralSheet, LateralSheetStepNav } from "@/components/registrations/LateralSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PORTAL_BRAND } from "@/components/guest-portal/portalBrand";
import {
  api,
  type DayUseConfig,
  type DayUseFee,
  type DayUsePackage,
  type DayUseQuote,
  type DayUseSettings,
} from "@/lib/api";

interface DayUseSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STEPS = [
  { id: "operation", title: "Funcionamento", description: "Dias, horários e vagas", icon: Sun },
  { id: "booking", title: "Reservas", description: "Antecedência e crianças", icon: CalendarDays },
  { id: "packages", title: "Pacotes", description: "Valores por pessoa ou grupo", icon: Package },
  { id: "fees", title: "Taxas", description: "Obrigatórias e opcionais", icon: Receipt },
  { id: "payment", title: "Pagamento e regras", description: "Cobrança e cancelamento", icon: Wallet },
  { id: "preview", title: "Simulação", description: "Teste o valor final", icon: Sparkles },
];

const WEEKDAYS = [
  { id: 0, short: "Dom" },
  { id: 1, short: "Seg" },
  { id: 2, short: "Ter" },
  { id: 3, short: "Qua" },
  { id: 4, short: "Qui" },
  { id: 5, short: "Sex" },
  { id: 6, short: "Sáb" },
];

const POLICIES: Array<{ id: DayUseSettings["cancellationPolicy"]; label: string; hint: string }> = [
  { id: "free", label: "Gratuito", hint: "Cancela a qualquer momento" },
  { id: "flexible", label: "Flexível", hint: "Até o prazo, com reembolso" },
  { id: "moderate", label: "Moderada", hint: "Reembolso parcial" },
  { id: "strict", label: "Rígida", hint: "Sem reembolso" },
];

const HEADER_IMAGE = "/portal/ibiunature-aqua-piscina.jpg";

type SettingsForm = Omit<DayUseSettings, "propertyId" | "saved" | "updatedAt">;

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numberOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

interface PackageDraft {
  id?: number;
  name: string;
  description: string;
  includes: string[];
  pricingType: "per_person" | "per_group";
  priceAdult: string;
  priceChild: string;
  weekendPriceAdult: string;
  weekendPriceChild: string;
  groupSize: string;
  minPeople: string;
  maxPeople: string;
  startTime: string;
  endTime: string;
  highlight: boolean;
  isActive: boolean;
  sortOrder: number;
}

interface FeeDraft {
  id?: number;
  name: string;
  description: string;
  chargeType: DayUseFee["chargeType"];
  amount: string;
  appliesTo: DayUseFee["appliesTo"];
  isRequired: boolean;
  isActive: boolean;
  sortOrder: number;
}

const emptyPackage = (sortOrder: number): PackageDraft => ({
  name: "",
  description: "",
  includes: [],
  pricingType: "per_person",
  priceAdult: "",
  priceChild: "",
  weekendPriceAdult: "",
  weekendPriceChild: "",
  groupSize: "",
  minPeople: "1",
  maxPeople: "",
  startTime: "",
  endTime: "",
  highlight: false,
  isActive: true,
  sortOrder,
});

const packageToDraft = (p: DayUsePackage): PackageDraft => ({
  id: p.id,
  name: p.name,
  description: p.description || "",
  includes: p.includes,
  pricingType: p.pricingType,
  priceAdult: String(p.priceAdult || ""),
  priceChild: p.priceChild ? String(p.priceChild) : "",
  weekendPriceAdult: p.weekendPriceAdult != null ? String(p.weekendPriceAdult) : "",
  weekendPriceChild: p.weekendPriceChild != null ? String(p.weekendPriceChild) : "",
  groupSize: p.groupSize != null ? String(p.groupSize) : "",
  minPeople: String(p.minPeople || 1),
  maxPeople: p.maxPeople != null ? String(p.maxPeople) : "",
  startTime: p.startTime || "",
  endTime: p.endTime || "",
  highlight: p.highlight,
  isActive: p.isActive,
  sortOrder: p.sortOrder,
});

const emptyFee = (sortOrder: number): FeeDraft => ({
  name: "",
  description: "",
  chargeType: "per_person",
  amount: "",
  appliesTo: "all",
  isRequired: true,
  isActive: true,
  sortOrder,
});

const feeToDraft = (f: DayUseFee): FeeDraft => ({
  id: f.id,
  name: f.name,
  description: f.description || "",
  chargeType: f.chargeType,
  amount: String(f.amount),
  appliesTo: f.appliesTo,
  isRequired: f.isRequired,
  isActive: f.isActive,
  sortOrder: f.sortOrder,
});

function feeValueLabel(fee: Pick<DayUseFee, "chargeType" | "amount" | "appliesTo">) {
  if (fee.chargeType === "percent") return `${fee.amount.toLocaleString("pt-BR")}% do pacote`;
  if (fee.chargeType === "per_booking") return `${brl(fee.amount)} por reserva`;
  return `${brl(fee.amount)} por ${fee.appliesTo === "adults" ? "adulto" : "pessoa"}`;
}

function packagePriceLabel(p: DayUsePackage) {
  if (p.pricingType === "per_group") return `${brl(p.priceAdult)} · grupo até ${p.groupSize}`;
  return `${brl(p.priceAdult)} adulto${p.priceChild ? ` · ${brl(p.priceChild)} criança` : ""}`;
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
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
      <div>
        <p className="text-sm font-medium text-slate-800">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function ChoiceCard({
  active,
  onClick,
  title,
  description,
  icon: Icon,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border-2 p-3.5 text-left transition-all",
        active ? "border-sky-500 bg-sky-50/70 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300",
      )}
    >
      {Icon ? (
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            active ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-500",
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
      <div
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
          active ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300",
        )}
      >
        {active ? <Check className="h-3 w-3" /> : null}
      </div>
    </button>
  );
}

export function DayUseSettingsSheet({ open, onOpenChange }: DayUseSettingsSheetProps) {
  const [step, setStep] = useState(0);
  const [properties, setProperties] = useState<{ id: number; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<DayUseConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [dirty, setDirty] = useState(false);

  const [packageDraft, setPackageDraft] = useState<PackageDraft | null>(null);
  const [includeInput, setIncludeInput] = useState("");
  const [feeDraft, setFeeDraft] = useState<FeeDraft | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const [sim, setSim] = useState({ packageId: 0, visitDate: "", adults: 2, children: 0, feeIds: [] as number[] });
  const [simQuote, setSimQuote] = useState<DayUseQuote | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const settingsToForm = (s: DayUseSettings): SettingsForm => {
    const { propertyId: _p, saved: _s, updatedAt: _u, ...rest } = s;
    return rest;
  };

  const load = useCallback(async (id: number) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.getDayUseConfig(id);
      if (!res.success || !res.data) {
        const message = res.error?.message || "Não foi possível carregar o Day Use";
        setLoadError(message);
        toast.error(message);
        return;
      }
      setConfig(res.data);
      setForm(settingsToForm(res.data.settings));
      setDirty(false);
      setSim((prev) => ({
        ...prev,
        packageId: res.data!.packages.find((p) => p.isActive)?.id || 0,
        visitDate: prev.visitDate || res.data!.window.minDate,
      }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setPackageDraft(null);
    setFeeDraft(null);
    api.getProperties().then((res) => {
      const data = res.data as { properties?: { id: number; name: string }[] };
      const list = Array.isArray(data?.properties) ? data.properties : [];
      setProperties(list);
      setPropertyId(
        (prev) => prev ?? list.find((p) => p.id === PORTAL_BRAND.propertyId)?.id ?? list[0]?.id ?? null,
      );
    });
  }, [open]);

  useEffect(() => {
    if (open && propertyId) void load(propertyId);
  }, [open, propertyId, load]);

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  };

  const saveSettings = async (opts: { silent?: boolean } = {}) => {
    if (!propertyId || !form) return false;
    setSaving(true);
    try {
      const res = await api.saveDayUseSettings(propertyId, form);
      if (!res.success || !res.data) {
        toast.error(res.error?.message || "Erro ao salvar os parâmetros");
        return false;
      }
      setConfig((prev) => (prev ? { ...prev, settings: res.data!.settings } : prev));
      setForm(settingsToForm(res.data.settings));
      setDirty(false);
      if (!opts.silent) toast.success("Parâmetros de Day Use salvos");
      return true;
    } finally {
      setSaving(false);
    }
  };

  const activePackages = config?.packages.filter((p) => p.isActive) ?? [];
  const activeFees = config?.fees.filter((f) => f.isActive) ?? [];

  const checklist = useMemo(
    () => [
      { label: "Parâmetros salvos", done: Boolean(config?.settings.saved) && !dirty },
      { label: "Day Use ativado", done: Boolean(form?.enabled) },
      { label: "Dias de funcionamento", done: (form?.availableDays.length ?? 0) > 0 },
      { label: "Pacote ativo com valor", done: activePackages.some((p) => p.priceAdult > 0) },
    ],
    [config, dirty, form, activePackages],
  );
  const readiness = Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100);
  const ready = checklist.every((c) => c.done);
  const progress = Math.round(((step + 1) / STEPS.length) * 100);

  // ─── Pacotes ───
  const savePackage = async () => {
    if (!propertyId || !packageDraft) return;
    const d = packageDraft;
    setSavingItem(true);
    try {
      const res = await api.saveDayUsePackage(
        propertyId,
        {
          name: d.name,
          description: d.description || null,
          includes: d.includes,
          pricingType: d.pricingType,
          priceAdult: Number(d.priceAdult.replace(",", ".")) || 0,
          priceChild: Number(d.priceChild.replace(",", ".")) || 0,
          weekendPriceAdult: numberOrNull(d.weekendPriceAdult),
          weekendPriceChild: numberOrNull(d.weekendPriceChild),
          groupSize: d.pricingType === "per_group" ? Number(d.groupSize) || null : null,
          minPeople: Number(d.minPeople) || 1,
          maxPeople: d.maxPeople ? Number(d.maxPeople) : null,
          startTime: d.startTime || null,
          endTime: d.endTime || null,
          highlight: d.highlight,
          isActive: d.isActive,
          sortOrder: d.sortOrder,
        },
        d.id,
      );
      if (!res.success || !res.data) {
        toast.error(res.error?.message || "Erro ao salvar o pacote");
        return;
      }
      const saved = res.data.package;
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              packages: d.id ? prev.packages.map((p) => (p.id === saved.id ? saved : p)) : [...prev.packages, saved],
            }
          : prev,
      );
      if (!sim.packageId && saved.isActive) setSim((s) => ({ ...s, packageId: saved.id }));
      setPackageDraft(null);
      toast.success(d.id ? "Pacote atualizado" : "Pacote criado");
    } finally {
      setSavingItem(false);
    }
  };

  const removePackage = async (pkg: DayUsePackage) => {
    if (!propertyId) return;
    const res = await api.deleteDayUsePackage(propertyId, pkg.id);
    setConfirmDelete(null);
    if (!res.success) {
      toast.error(res.error?.message || "Erro ao remover o pacote");
      return;
    }
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            packages: res.data?.archived
              ? prev.packages.map((p) => (p.id === pkg.id ? { ...p, isActive: false } : p))
              : prev.packages.filter((p) => p.id !== pkg.id),
          }
        : prev,
    );
    toast.success(res.data?.archived ? "Pacote com reservas foi desativado" : "Pacote removido");
  };

  const togglePackage = async (pkg: DayUsePackage) => {
    if (!propertyId) return;
    const { id: _id, propertyId: _pid, ...rest } = pkg;
    const res = await api.saveDayUsePackage(propertyId, { ...rest, isActive: !pkg.isActive }, pkg.id);
    if (!res.success || !res.data) {
      toast.error(res.error?.message || "Erro ao atualizar o pacote");
      return;
    }
    setConfig((prev) => (prev ? { ...prev, packages: prev.packages.map((p) => (p.id === pkg.id ? res.data!.package : p)) } : prev));
  };

  const addInclude = () => {
    const value = includeInput.trim();
    if (!value || !packageDraft) return;
    if (!packageDraft.includes.includes(value)) {
      setPackageDraft({ ...packageDraft, includes: [...packageDraft.includes, value].slice(0, 15) });
    }
    setIncludeInput("");
  };

  // ─── Taxas ───
  const saveFee = async () => {
    if (!propertyId || !feeDraft) return;
    const d = feeDraft;
    setSavingItem(true);
    try {
      const res = await api.saveDayUseFee(
        propertyId,
        {
          name: d.name,
          description: d.description || null,
          chargeType: d.chargeType,
          amount: Number(d.amount.replace(",", ".")) || 0,
          appliesTo: d.appliesTo,
          isRequired: d.isRequired,
          isActive: d.isActive,
          sortOrder: d.sortOrder,
        },
        d.id,
      );
      if (!res.success || !res.data) {
        toast.error(res.error?.message || "Erro ao salvar a taxa");
        return;
      }
      const saved = res.data.fee;
      setConfig((prev) =>
        prev ? { ...prev, fees: d.id ? prev.fees.map((f) => (f.id === saved.id ? saved : f)) : [...prev.fees, saved] } : prev,
      );
      setFeeDraft(null);
      toast.success(d.id ? "Taxa atualizada" : "Taxa criada");
    } finally {
      setSavingItem(false);
    }
  };

  const removeFee = async (fee: DayUseFee) => {
    if (!propertyId) return;
    const res = await api.deleteDayUseFee(propertyId, fee.id);
    setConfirmDelete(null);
    if (!res.success) {
      toast.error(res.error?.message || "Erro ao remover a taxa");
      return;
    }
    setConfig((prev) => (prev ? { ...prev, fees: prev.fees.filter((f) => f.id !== fee.id) } : prev));
    toast.success("Taxa removida");
  };

  // ─── Simulação ───
  const runSimulation = useCallback(async () => {
    if (!propertyId || !sim.packageId || !sim.visitDate) {
      setSimQuote(null);
      setSimError(null);
      return;
    }
    setSimLoading(true);
    try {
      const res = await api.quoteDayUse(propertyId, sim);
      if (res.success && res.data) {
        setSimQuote(res.data.quote);
        setSimError(null);
      } else {
        setSimQuote(null);
        setSimError(res.error?.message || "Não foi possível simular");
      }
    } finally {
      setSimLoading(false);
    }
  }, [propertyId, sim]);

  useEffect(() => {
    if (open && step === STEPS.length - 1) {
      const t = setTimeout(() => void runSimulation(), 250);
      return () => clearTimeout(t);
    }
  }, [open, step, runSimulation, config?.settings.updatedAt]);

  const goToStep = async (target: number) => {
    if (target === step) return;
    if (dirty && !(await saveSettings({ silent: true }))) return;
    setStep(Math.max(0, Math.min(target, STEPS.length - 1)));
  };

  const goNext = () => goToStep(step + 1);

  const finish = async () => {
    if (dirty && !(await saveSettings({ silent: true }))) return;
    toast.success(ready ? "Day Use pronto para vender no cadastro do portal" : "Configurações salvas");
    onOpenChange(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && dirty && !window.confirm("Há alterações não salvas nos parâmetros. Sair mesmo assim?")) return;
    onOpenChange(next);
  };

  const signupUrl = `${window.location.origin}/guest-portal/cadastro`;
  const selectedProperty = properties.find((p) => p.id === propertyId);

  const sidebar = (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b border-slate-200 p-4">
        <Label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Propriedade</Label>
        <Select
          value={propertyId ? String(propertyId) : ""}
          onValueChange={(v) => {
            if (dirty && !window.confirm("Há alterações não salvas. Trocar de propriedade mesmo assim?")) return;
            setPropertyId(Number(v));
          }}
        >
          <SelectTrigger className="h-10 border-slate-200 bg-white">
            <Building2 className="mr-2 h-4 w-4 text-slate-400" />
            <SelectValue placeholder="Selecione…" />
          </SelectTrigger>
          <SelectContent>
            {properties.map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <LateralSheetStepNav steps={STEPS} currentIndex={step} onStepClick={(i) => void goToStep(i)} />
      <div className="m-4 mt-auto rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Pronto para vender</p>
          <span className={cn("text-xs font-semibold", ready ? "text-emerald-600" : "text-amber-600")}>{readiness}%</span>
        </div>
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className={cn("h-full rounded-full transition-all", ready ? "bg-emerald-500" : "bg-amber-400")}
            style={{ width: `${readiness}%` }}
          />
        </div>
        <ul className="space-y-2">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2 text-xs">
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Circle className="h-4 w-4 text-slate-300" />
              )}
              <span className={item.done ? "text-slate-700" : "text-slate-500"}>{item.label}</span>
            </li>
          ))}
        </ul>
        {config ? (
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-center">
            <div className="rounded-lg bg-slate-50 p-2">
              <p className="text-base font-semibold text-slate-900">{config.stats.upcoming}</p>
              <p className="text-[10px] text-slate-500">Próximas visitas</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-2">
              <p className="text-base font-semibold text-slate-900">{config.stats.pendingPayment}</p>
              <p className="text-[10px] text-slate-500">Aguardando PIX</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  const mobileNav = (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-2">
      {STEPS.map((s, i) => (
        <button
          key={s.id}
          type="button"
          onClick={() => void goToStep(i)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
            i === step ? "bg-slate-900 text-white" : i < step ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600",
          )}
        >
          {i < step ? <Check className="h-3 w-3" /> : <span>{i + 1}</span>}
          {s.title}
        </button>
      ))}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-2">
      <Button
        variant="outline"
        className="gap-2 border-slate-200"
        onClick={() => (step === 0 ? handleOpenChange(false) : void goToStep(step - 1))}
      >
        <ChevronLeft className="h-4 w-4" />
        <span className="hidden sm:inline">{step === 0 ? "Fechar" : "Voltar"}</span>
      </Button>
      <div className="flex items-center gap-2">
        {dirty ? (
          <Button variant="outline" className="gap-2 border-sky-200 text-sky-700" disabled={saving} onClick={() => void saveSettings()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span className="hidden sm:inline">Salvar parâmetros</span>
          </Button>
        ) : null}
        {step === STEPS.length - 1 ? (
          <Button className="min-w-[140px] gap-2 bg-slate-900 text-white hover:bg-slate-800" disabled={saving} onClick={() => void finish()}>
            <Check className="h-4 w-4" />
            Concluir
          </Button>
        ) : (
          <Button
            className="min-w-[140px] gap-2 bg-slate-900 text-white hover:bg-slate-800"
            disabled={saving || loading || !form || Boolean(packageDraft) || Boolean(feeDraft)}
            onClick={() => void goNext()}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Continuar
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );

  const renderOperation = (f: SettingsForm) => (
    <div className="space-y-4">
      <div
        className={cn(
          "flex items-center justify-between gap-4 rounded-2xl border p-4 sm:p-5",
          f.enabled ? "border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50" : "border-slate-200 bg-slate-50",
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-xl",
              f.enabled ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500",
            )}
          >
            <Sun className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-slate-900">{f.enabled ? "Day Use ativo" : "Day Use desativado"}</p>
            <p className="text-xs text-slate-600">
              {f.enabled
                ? "Clientes podem escolher Day Use no cadastro do portal"
                : "Ative para oferecer Day Use no cadastro do portal"}
            </p>
          </div>
        </div>
        <Switch aria-label="Ativar Day Use" checked={f.enabled} onCheckedChange={(v) => update("enabled", v)} />
      </div>

      <Section icon={CalendarDays} title="Dias de funcionamento" description="Em quais dias da semana o Day Use abre">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {WEEKDAYS.map((d) => {
            const on = f.availableDays.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() =>
                  update(
                    "availableDays",
                    on ? f.availableDays.filter((x) => x !== d.id) : [...f.availableDays, d.id].sort(),
                  )
                }
                className={cn(
                  "flex h-12 flex-col items-center justify-center rounded-xl border-2 text-xs font-semibold transition-all",
                  on ? "border-sky-500 bg-sky-500 text-white shadow-sm" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300",
                )}
              >
                {d.short}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: "Todos os dias", days: [0, 1, 2, 3, 4, 5, 6] },
            { label: "Fins de semana", days: [0, 6] },
            { label: "Qui a Dom", days: [0, 4, 5, 6] },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => update("availableDays", preset.days)}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </Section>

      <Section icon={Clock} title="Horário" description="Padrão dos pacotes (cada pacote pode ter o seu)">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Abre às">
            <Input type="time" value={f.openTime} onChange={(e) => update("openTime", e.target.value)} className="h-11" />
          </Field>
          <Field label="Fecha às">
            <Input type="time" value={f.closeTime} onChange={(e) => update("closeTime", e.target.value)} className="h-11" />
          </Field>
        </div>
      </Section>

      <Section icon={Users} title="Vagas" description="Limites para não lotar o resort">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Capacidade por dia (pessoas)" hint="0 = sem limite. Conta reservas pagas e PIX aguardando (24h).">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={f.dailyCapacity}
              onChange={(e) => update("dailyCapacity", Number(e.target.value) || 0)}
              className="h-11"
            />
          </Field>
          <Field label="Máximo de pessoas por reserva">
            <Input
              type="number"
              min={1}
              inputMode="numeric"
              value={f.maxGuestsPerBooking}
              onChange={(e) => update("maxGuestsPerBooking", Number(e.target.value) || 1)}
              className="h-11"
            />
          </Field>
        </div>
      </Section>
    </div>
  );

  const renderBooking = (f: SettingsForm) => (
    <div className="space-y-4">
      <Section icon={CalendarCheck} title="Janela de reserva" description="Quando o cliente pode escolher a data">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Antecedência mínima (horas)" hint="0 = pode reservar até o horário limite">
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={f.minAdvanceHours}
              onChange={(e) => update("minAdvanceHours", Number(e.target.value) || 0)}
              className="h-11"
            />
          </Field>
          <Field label="Reservar com até (dias)" hint="Quantos dias à frente o calendário abre">
            <Input
              type="number"
              min={1}
              inputMode="numeric"
              value={f.maxAdvanceDays}
              onChange={(e) => update("maxAdvanceDays", Number(e.target.value) || 1)}
              className="h-11"
            />
          </Field>
        </div>
        <div className="mt-3 space-y-3">
          <ToggleRow
            title="Aceitar Day Use para o mesmo dia"
            description="Cliente pode se cadastrar e usar hoje"
            checked={f.allowSameDay}
            onChange={(v) => update("allowSameDay", v)}
          />
          {f.allowSameDay ? (
            <Field label="Vender para hoje até as" hint="Vazio = até o fechamento">
              <Input
                type="time"
                value={f.sameDayCutoff || ""}
                onChange={(e) => update("sameDayCutoff", e.target.value || null)}
                className="h-11 sm:max-w-[200px]"
              />
            </Field>
          ) : null}
        </div>
      </Section>

      <Section icon={Baby} title="Crianças" description="Faixa etária que paga o valor infantil">
        <div className="grid grid-cols-2 gap-3">
          <Field label="A partir de (anos)" hint="Abaixo disso não paga">
            <Input
              type="number"
              min={0}
              max={17}
              inputMode="numeric"
              value={f.childAgeMin}
              onChange={(e) => update("childAgeMin", Number(e.target.value) || 0)}
              className="h-11"
            />
          </Field>
          <Field label="Até (anos)" hint="Acima disso paga como adulto">
            <Input
              type="number"
              min={0}
              max={17}
              inputMode="numeric"
              value={f.childAgeMax}
              onChange={(e) => update("childAgeMax", Number(e.target.value) || 0)}
              className="h-11"
            />
          </Field>
        </div>
        <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
          No cadastro aparece: “Crianças de {f.childAgeMin} a {f.childAgeMax} anos”. Menores de {f.childAgeMin} anos não pagam.
        </p>
      </Section>
    </div>
  );

  const renderPackageEditor = (d: PackageDraft) => (
    <div className="space-y-4 rounded-2xl border-2 border-sky-200 bg-sky-50/40 p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{d.id ? "Editar pacote" : "Novo pacote"}</h3>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setPackageDraft(null)}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome do pacote">
          <Input
            value={d.name}
            onChange={(e) => setPackageDraft({ ...d, name: e.target.value })}
            placeholder="Ex.: Day Use Piscina"
            className="h-11 bg-white"
          />
        </Field>
        <Field label="Ordem de exibição">
          <Input
            type="number"
            value={d.sortOrder}
            onChange={(e) => setPackageDraft({ ...d, sortOrder: Number(e.target.value) || 0 })}
            className="h-11 bg-white"
          />
        </Field>
      </div>
      <Field label="Descrição (aparece para o cliente)">
        <Textarea
          value={d.description}
          onChange={(e) => setPackageDraft({ ...d, description: e.target.value })}
          rows={2}
          placeholder="Acesso às piscinas, área de lazer e vestiários."
          className="bg-white"
        />
      </Field>

      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard
          active={d.pricingType === "per_person"}
          onClick={() => setPackageDraft({ ...d, pricingType: "per_person" })}
          title="Por pessoa"
          description="Valor por adulto e por criança"
          icon={Users}
        />
        <ChoiceCard
          active={d.pricingType === "per_group"}
          onClick={() => setPackageDraft({ ...d, pricingType: "per_group" })}
          title="Por grupo"
          description="Valor fechado até X pessoas"
          icon={Package}
        />
      </div>

      {d.pricingType === "per_person" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Adulto (R$)">
            <Input inputMode="decimal" value={d.priceAdult} onChange={(e) => setPackageDraft({ ...d, priceAdult: e.target.value })} placeholder="0,00" className="h-11 bg-white" />
          </Field>
          <Field label="Criança (R$)">
            <Input inputMode="decimal" value={d.priceChild} onChange={(e) => setPackageDraft({ ...d, priceChild: e.target.value })} placeholder="0,00" className="h-11 bg-white" />
          </Field>
          <Field label="Adulto fim de semana (R$)" hint="Sáb e dom. Vazio = mesmo valor">
            <Input inputMode="decimal" value={d.weekendPriceAdult} onChange={(e) => setPackageDraft({ ...d, weekendPriceAdult: e.target.value })} placeholder="Opcional" className="h-11 bg-white" />
          </Field>
          <Field label="Criança fim de semana (R$)">
            <Input inputMode="decimal" value={d.weekendPriceChild} onChange={(e) => setPackageDraft({ ...d, weekendPriceChild: e.target.value })} placeholder="Opcional" className="h-11 bg-white" />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Valor do grupo (R$)">
            <Input inputMode="decimal" value={d.priceAdult} onChange={(e) => setPackageDraft({ ...d, priceAdult: e.target.value })} placeholder="0,00" className="h-11 bg-white" />
          </Field>
          <Field label="Fim de semana (R$)" hint="Vazio = mesmo valor">
            <Input inputMode="decimal" value={d.weekendPriceAdult} onChange={(e) => setPackageDraft({ ...d, weekendPriceAdult: e.target.value })} placeholder="Opcional" className="h-11 bg-white" />
          </Field>
          <Field label="Pessoas incluídas">
            <Input type="number" min={1} inputMode="numeric" value={d.groupSize} onChange={(e) => setPackageDraft({ ...d, groupSize: e.target.value })} className="h-11 bg-white" />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Mín. pessoas">
          <Input type="number" min={1} inputMode="numeric" value={d.minPeople} onChange={(e) => setPackageDraft({ ...d, minPeople: e.target.value })} className="h-11 bg-white" />
        </Field>
        {d.pricingType === "per_person" ? (
          <Field label="Máx. pessoas">
            <Input type="number" min={1} inputMode="numeric" value={d.maxPeople} onChange={(e) => setPackageDraft({ ...d, maxPeople: e.target.value })} placeholder="Livre" className="h-11 bg-white" />
          </Field>
        ) : null}
        <Field label="Início">
          <Input type="time" value={d.startTime} onChange={(e) => setPackageDraft({ ...d, startTime: e.target.value })} className="h-11 bg-white" />
        </Field>
        <Field label="Fim">
          <Input type="time" value={d.endTime} onChange={(e) => setPackageDraft({ ...d, endTime: e.target.value })} className="h-11 bg-white" />
        </Field>
      </div>

      <Field label="O que está incluso" hint="Enter para adicionar. Ex.: Piscinas, Almoço, Toalha">
        <div className="flex gap-2">
          <Input
            value={includeInput}
            onChange={(e) => setIncludeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addInclude();
              }
            }}
            placeholder="Adicionar item"
            className="h-10 bg-white"
          />
          <Button type="button" variant="outline" className="h-10" onClick={addInclude}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        {d.includes.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {d.includes.map((item) => (
              <span key={item} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200">
                <Check className="h-3 w-3 text-emerald-500" />
                {item}
                <button
                  type="button"
                  className="text-slate-400 hover:text-red-500"
                  onClick={() => setPackageDraft({ ...d, includes: d.includes.filter((i) => i !== item) })}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </Field>

      <div className="grid gap-2 sm:grid-cols-2">
        <ToggleRow title="Destaque" description="Mostra “Mais procurado” no cadastro" checked={d.highlight} onChange={(v) => setPackageDraft({ ...d, highlight: v })} />
        <ToggleRow title="Ativo" description="Disponível para venda" checked={d.isActive} onChange={(v) => setPackageDraft({ ...d, isActive: v })} />
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setPackageDraft(null)}>
          Cancelar
        </Button>
        <Button className="gap-2 bg-sky-600 text-white hover:bg-sky-700" disabled={savingItem} onClick={() => void savePackage()}>
          {savingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar pacote
        </Button>
      </div>
    </div>
  );

  const renderPackages = () => (
    <div className="space-y-4">
      {packageDraft ? (
        renderPackageEditor(packageDraft)
      ) : (
        <Button
          className="h-12 w-full gap-2 border-2 border-dashed border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100"
          variant="ghost"
          onClick={() => {
            setIncludeInput("");
            setPackageDraft(emptyPackage((config?.packages.length ?? 0) + 1));
          }}
        >
          <Plus className="h-4 w-4" />
          Novo pacote
        </Button>
      )}

      {!config?.packages.length && !packageDraft ? (
        <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
          <Package className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="font-medium text-slate-700">Nenhum pacote cadastrado</p>
          <p className="text-sm text-slate-500">Crie ao menos um pacote com valor para vender Day Use no cadastro.</p>
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {config?.packages.map((p) => (
          <div
            key={p.id}
            className={cn(
              "relative rounded-2xl border bg-white p-4 shadow-sm transition-all",
              p.isActive ? "border-slate-200" : "border-dashed border-slate-200 opacity-60",
              packageDraft?.id === p.id && "ring-2 ring-sky-400",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-semibold text-slate-900">{p.name}</p>
                  {p.highlight ? (
                    <Badge className="gap-1 bg-amber-100 text-amber-800 hover:bg-amber-100">
                      <Star className="h-3 w-3" /> Destaque
                    </Badge>
                  ) : null}
                  {!p.isActive ? <Badge variant="outline">Inativo</Badge> : null}
                </div>
                <p className="mt-0.5 text-sm font-medium text-sky-700">{packagePriceLabel(p)}</p>
                {p.weekendPriceAdult != null ? (
                  <p className="text-xs text-slate-500">Fim de semana: {brl(p.weekendPriceAdult)}</p>
                ) : null}
              </div>
              <Switch checked={p.isActive} onCheckedChange={() => void togglePackage(p)} />
            </div>
            {p.description ? <p className="mt-2 line-clamp-2 text-xs text-slate-600">{p.description}</p> : null}
            {p.includes.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {p.includes.slice(0, 5).map((i) => (
                  <span key={i} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    {i}
                  </span>
                ))}
                {p.includes.length > 5 ? <span className="text-[11px] text-slate-400">+{p.includes.length - 5}</span> : null}
              </div>
            ) : null}
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                {p.startTime || p.endTime ? `${p.startTime || "abertura"} – ${p.endTime || "fechamento"}` : "Horário padrão"}
                {" · "}
                {p.minPeople}
                {p.maxPeople ? `–${p.maxPeople}` : "+"} pessoas
              </span>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 text-slate-600"
                  onClick={() => {
                    setIncludeInput("");
                    setPackageDraft(packageToDraft(p));
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Button>
                {confirmDelete === `p${p.id}` ? (
                  <Button size="sm" variant="destructive" className="h-8" onClick={() => void removePackage(p)}>
                    Confirmar
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" className="h-8 text-red-600 hover:bg-red-50" onClick={() => setConfirmDelete(`p${p.id}`)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderFeeEditor = (d: FeeDraft) => (
    <div className="space-y-4 rounded-2xl border-2 border-violet-200 bg-violet-50/40 p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{d.id ? "Editar taxa" : "Nova taxa"}</h3>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setFeeDraft(null)}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome">
          <Input value={d.name} onChange={(e) => setFeeDraft({ ...d, name: e.target.value })} placeholder="Ex.: Taxa de serviço, Estacionamento" className="h-11 bg-white" />
        </Field>
        <Field label="Descrição (opcional)">
          <Input value={d.description} onChange={(e) => setFeeDraft({ ...d, description: e.target.value })} className="h-11 bg-white" />
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <ChoiceCard active={d.chargeType === "per_person"} onClick={() => setFeeDraft({ ...d, chargeType: "per_person" })} title="Por pessoa" description="Multiplica pelas pessoas" icon={Users} />
        <ChoiceCard active={d.chargeType === "per_booking"} onClick={() => setFeeDraft({ ...d, chargeType: "per_booking" })} title="Por reserva" description="Valor único" icon={Receipt} />
        <ChoiceCard active={d.chargeType === "percent"} onClick={() => setFeeDraft({ ...d, chargeType: "percent" })} title="Percentual" description="% sobre o pacote" icon={Percent} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={d.chargeType === "percent" ? "Percentual (%)" : "Valor (R$)"}>
          <Input inputMode="decimal" value={d.amount} onChange={(e) => setFeeDraft({ ...d, amount: e.target.value })} placeholder={d.chargeType === "percent" ? "10" : "0,00"} className="h-11 bg-white" />
        </Field>
        {d.chargeType === "per_person" ? (
          <Field label="Cobrar de">
            <Select value={d.appliesTo} onValueChange={(v) => setFeeDraft({ ...d, appliesTo: v as FeeDraft["appliesTo"] })}>
              <SelectTrigger className="h-11 bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Adultos e crianças</SelectItem>
                <SelectItem value="adults">Somente adultos</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard active={d.isRequired} onClick={() => setFeeDraft({ ...d, isRequired: true })} title="Obrigatória" description="Somada automaticamente" icon={ShieldCheck} />
        <ChoiceCard active={!d.isRequired} onClick={() => setFeeDraft({ ...d, isRequired: false })} title="Opcional" description="Cliente escolhe no cadastro" icon={Plus} />
      </div>
      <ToggleRow title="Ativa" description="Desative para parar de cobrar sem apagar" checked={d.isActive} onChange={(v) => setFeeDraft({ ...d, isActive: v })} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setFeeDraft(null)}>
          Cancelar
        </Button>
        <Button className="gap-2 bg-violet-600 text-white hover:bg-violet-700" disabled={savingItem} onClick={() => void saveFee()}>
          {savingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar taxa
        </Button>
      </div>
    </div>
  );

  const renderFees = () => (
    <div className="space-y-4">
      {feeDraft ? (
        renderFeeEditor(feeDraft)
      ) : (
        <Button
          className="h-12 w-full gap-2 border-2 border-dashed border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100"
          variant="ghost"
          onClick={() => setFeeDraft(emptyFee((config?.fees.length ?? 0) + 1))}
        >
          <Plus className="h-4 w-4" />
          Nova taxa
        </Button>
      )}
      <p className="text-xs text-slate-500">
        Taxas <strong>obrigatórias</strong> entram sozinhas no total (ex.: taxa de serviço, pulseira). As <strong>opcionais</strong>{" "}
        aparecem para o cliente marcar no cadastro (ex.: estacionamento, kit toalha).
      </p>
      {!config?.fees.length && !feeDraft ? (
        <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
          <Receipt className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="font-medium text-slate-700">Nenhuma taxa cadastrada</p>
          <p className="text-sm text-slate-500">Opcional. Sem taxas, o cliente paga só o valor do pacote.</p>
        </div>
      ) : null}
      <div className="space-y-2">
        {config?.fees.map((f) => (
          <div
            key={f.id}
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-xl border bg-white px-4 py-3 shadow-sm",
              f.isActive ? "border-slate-200" : "border-dashed border-slate-200 opacity-60",
            )}
          >
            <div className={cn("flex h-9 w-9 items-center justify-center rounded-lg", f.isRequired ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500")}>
              {f.chargeType === "percent" ? <Percent className="h-4 w-4" /> : f.chargeType === "per_booking" ? <Receipt className="h-4 w-4" /> : <Users className="h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="font-medium text-slate-900">{f.name}</p>
                <Badge variant="outline" className={f.isRequired ? "border-violet-200 text-violet-700" : "text-slate-500"}>
                  {f.isRequired ? "Obrigatória" : "Opcional"}
                </Badge>
                {!f.isActive ? <Badge variant="outline">Inativa</Badge> : null}
              </div>
              <p className="text-xs text-slate-500">{feeValueLabel(f)}</p>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" className="h-8 gap-1 text-slate-600" onClick={() => setFeeDraft(feeToDraft(f))}>
                <Pencil className="h-3.5 w-3.5" /> Editar
              </Button>
              {confirmDelete === `f${f.id}` ? (
                <Button size="sm" variant="destructive" className="h-8" onClick={() => void removeFee(f)}>
                  Confirmar
                </Button>
              ) : (
                <Button variant="ghost" size="sm" className="h-8 text-red-600 hover:bg-red-50" onClick={() => setConfirmDelete(`f${f.id}`)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderPayment = (f: SettingsForm) => (
    <div className="space-y-4">
      <Section icon={CreditCard} title="Cobrança no cadastro" description="Como o cliente paga o Day Use">
        <div className="grid gap-2 sm:grid-cols-2">
          <ChoiceCard
            active={f.paymentMode === "pix_on_signup"}
            onClick={() => update("paymentMode", "pix_on_signup")}
            title="PIX no cadastro"
            description={
              config?.pixAutoConfirm
                ? "Gera o PIX (Efí) ao concluir o cadastro e confirma sozinho"
                : "Mostra o PIX ao concluir o cadastro; a recepção confirma o recebimento"
            }
            icon={Wallet}
          />
          <ChoiceCard
            active={f.paymentMode === "on_arrival"}
            onClick={() => update("paymentMode", "on_arrival")}
            title="Pagar na chegada"
            description="Mostra o valor e a recepção recebe no dia"
            icon={Building2}
          />
        </div>
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-xs",
            config?.pixAutoConfirm ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800",
          )}
        >
          {config?.pixAutoConfirm
            ? "Integração de Pagamentos em PIX dinâmico (Efí): o pagamento é confirmado automaticamente."
            : "Integração de Pagamentos em PIX estático: a recepção confirma o pagamento na ficha do hóspede (Hóspedes → Cadastro pelo portal). Para confirmação automática, ative o PIX dinâmico Efí em Cadastros → Integração de Pagamentos."}
        </p>
      </Section>

      <Section icon={ShieldCheck} title="Cancelamento" description="Regra exibida ao cliente">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {POLICIES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => update("cancellationPolicy", p.id)}
              className={cn(
                "rounded-xl border-2 p-3 text-left transition-all",
                f.cancellationPolicy === p.id ? "border-sky-500 bg-sky-50" : "border-slate-200 hover:border-slate-300",
              )}
            >
              <p className="text-sm font-semibold text-slate-900">{p.label}</p>
              <p className="text-[11px] text-slate-500">{p.hint}</p>
            </button>
          ))}
        </div>
        {f.cancellationPolicy !== "strict" && f.cancellationPolicy !== "free" ? (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="Até quantas horas antes">
              <Input type="number" min={0} inputMode="numeric" value={f.cancellationHours} onChange={(e) => update("cancellationHours", Number(e.target.value) || 0)} className="h-11" />
            </Field>
            <Field label="Reembolso (%)">
              <Input type="number" min={0} max={100} inputMode="numeric" value={f.refundPercentage} onChange={(e) => update("refundPercentage", Number(e.target.value) || 0)} className="h-11" />
            </Field>
          </div>
        ) : null}
      </Section>

      <Section icon={Receipt} title="Regras do Day Use" description="Texto que o cliente lê antes de pagar">
        <Textarea
          value={f.rulesText || ""}
          onChange={(e) => update("rulesText", e.target.value || null)}
          rows={5}
          placeholder={"• Proibido entrar com bebidas e alimentos\n• Uso obrigatório de pulseira\n• Crianças acompanhadas de responsável"}
        />
      </Section>
    </div>
  );

  const renderPreview = () => {
    const simPackages = activePackages;
    const optionalFees = activeFees.filter((f) => !f.isRequired);
    return (
      <div className="space-y-4">
        {!ready ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Falta concluir: {checklist.filter((c) => !c.done).map((c) => c.label.toLowerCase()).join(", ")}.
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-emerald-900">
              <p className="font-semibold">Tudo pronto!</p>
              <p>O cliente já pode escolher Day Use no cadastro do portal.</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 border-emerald-300 bg-white"
                onClick={() => {
                  void navigator.clipboard.writeText(signupUrl);
                  toast.success("Link do cadastro copiado");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copiar link
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 border-emerald-300 bg-white" onClick={() => window.open(signupUrl, "_blank")}>
                <ExternalLink className="h-3.5 w-3.5" /> Abrir
              </Button>
            </div>
          </div>
        )}

        <Section icon={Sparkles} title="Simulador" description="Mesmo cálculo que o cliente vê no cadastro">
          {!simPackages.length ? (
            <p className="text-sm text-slate-500">Cadastre um pacote ativo para simular.</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <div className="space-y-3">
                <Field label="Pacote">
                  <Select
                    value={sim.packageId ? String(sim.packageId) : ""}
                    onValueChange={(v) => {
                      const pkg = simPackages.find((p) => p.id === Number(v));
                      const people = sim.adults + sim.children;
                      let adults = sim.adults;
                      if (pkg && people < pkg.minPeople) adults += pkg.minPeople - people;
                      if (pkg?.maxPeople && adults + sim.children > pkg.maxPeople) {
                        adults = Math.max(1, pkg.maxPeople - sim.children);
                      }
                      setSim({ ...sim, packageId: Number(v), adults });
                    }}
                  >
                    <SelectTrigger className="h-11">
                      <SelectValue placeholder="Escolha" />
                    </SelectTrigger>
                    <SelectContent>
                      {simPackages.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Data">
                  <Input
                    type="date"
                    value={sim.visitDate}
                    min={config?.window.today}
                    onChange={(e) => setSim({ ...sim, visitDate: e.target.value })}
                    className="h-11"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Adultos">
                    <Input type="number" min={1} value={sim.adults} onChange={(e) => setSim({ ...sim, adults: Number(e.target.value) || 0 })} className="h-11" />
                  </Field>
                  <Field label="Crianças">
                    <Input type="number" min={0} value={sim.children} onChange={(e) => setSim({ ...sim, children: Number(e.target.value) || 0 })} className="h-11" />
                  </Field>
                </div>
                {optionalFees.length ? (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-slate-700">Opcionais</Label>
                    {optionalFees.map((f) => {
                      const on = sim.feeIds.includes(f.id);
                      return (
                        <label key={f.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-sky-600"
                            checked={on}
                            onChange={() => setSim({ ...sim, feeIds: on ? sim.feeIds.filter((x) => x !== f.id) : [...sim.feeIds, f.id] })}
                          />
                          <span className="flex-1">{f.name}</span>
                          <span className="text-xs text-slate-500">{feeValueLabel(f)}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </div>
              <div className="rounded-2xl bg-slate-900 p-5 text-white">
                <p className="text-xs uppercase tracking-wider text-slate-400">Valor para o cliente</p>
                {simLoading ? (
                  <div className="flex items-center gap-2 py-8 text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin" /> Calculando…
                  </div>
                ) : simError ? (
                  <p className="mt-4 rounded-lg bg-amber-500/15 p-3 text-sm text-amber-200">{simError}</p>
                ) : simQuote ? (
                  <>
                    <p className="mt-1 text-3xl font-bold">{brl(simQuote.total)}</p>
                    <p className="text-xs text-slate-400">
                      {simQuote.startTime}–{simQuote.endTime}
                      {simQuote.isWeekend ? " · fim de semana" : ""}
                    </p>
                    <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
                      {simQuote.lines.map((l, i) => (
                        <div key={i} className="flex justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="truncate">{l.label}</p>
                            {l.detail ? <p className="text-[11px] text-slate-400">{l.detail}</p> : null}
                          </div>
                          <span className="shrink-0 font-medium">{brl(l.amount)}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-4 text-[11px] text-slate-400">
                      {simQuote.paymentMode === "pix_on_signup" ? "Cobrado por PIX ao concluir o cadastro" : "Pago na chegada"}
                    </p>
                  </>
                ) : (
                  <p className="mt-4 text-sm text-slate-400">Escolha pacote e data.</p>
                )}
              </div>
            </div>
          )}
        </Section>
      </div>
    );
  };

  const renderStep = () => {
    if (!loading && loadError) {
      return (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-20 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <p className="font-semibold text-slate-900">Não foi possível carregar o Day Use</p>
          <p className="text-sm text-slate-500">{loadError}</p>
          {/não encontrada/i.test(loadError) ? (
            <p className="text-xs text-slate-500">O servidor ainda está na versão anterior. Refaça o deploy do backend.</p>
          ) : null}
          <Button variant="outline" onClick={() => propertyId && void load(propertyId)}>
            <RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente
          </Button>
        </div>
      );
    }
    if (loading || !form) {
      return (
        <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Carregando Day Use…
        </div>
      );
    }
    switch (step) {
      case 0:
        return renderOperation(form);
      case 1:
        return renderBooking(form);
      case 2:
        return renderPackages();
      case 3:
        return renderFees();
      case 4:
        return renderPayment(form);
      default:
        return renderPreview();
    }
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Parametrização Day Use"
      subtitle={`${selectedProperty?.name ?? "Propriedade"} · valores, taxas e pacotes usados no cadastro do portal`}
      badge="Web"
      badgeIcon={Sun}
      progress={progress}
      headerMeta={`Etapa ${step + 1} de ${STEPS.length} · ${progress}%`}
      headerImage={HEADER_IMAGE}
      sidebar={sidebar}
      mobileNav={mobileNav}
      footer={footer}
      maxWidthClass="sm:max-w-5xl"
      contentClassName="bg-slate-50/60"
    >
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        <div className="mb-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600">
            Etapa {step + 1} · {STEPS[step].title}
          </p>
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{STEPS[step].description}</h2>
        </div>
        {renderStep()}
      </div>
    </LateralSheet>
  );
}
