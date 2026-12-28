import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Building2, Camera, CheckCircle2, ChevronRight, Clock, Copy, Hash, Inbox, LayoutGrid, ListChecks,
  Loader2, MessageSquareText, Minus, Pencil, Plus, RefreshCw, Rocket, Save, Search, Smartphone, Sparkles, Timer, Trash2, Users, Zap, GripVertical,
} from "lucide-react";
import { toast } from "sonner";
import { LateralSheet, LateralSheetStepNav } from "@/components/registrations/LateralSheet";
import {
  DEPARTMENTS, EMPTY_SERVICE, SERVICE_ICONS, SERVICE_TEMPLATES, WEEK_DAYS, departmentOf, formatMinutes, scheduleLabel, serviceIcon,
} from "@/components/registrations/guestServiceMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { api, type GuestService, type GuestServiceInput } from "@/lib/api";

type Icon = ComponentType<{ className?: string }>;
type StatusFilter = "all" | "active" | "inactive";

interface GuestServicesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCountChange?: (count: number) => void;
}

interface ConfirmState {
  title: string;
  text: string;
  action: string;
  destructive?: boolean;
  run: () => void;
}

const STEPS = [
  { id: "identity", title: "Identificação", description: "Nome, ícone e setor", icon: Sparkles },
  { id: "form", title: "Formulário", description: "O que o hóspede preenche", icon: ListChecks },
  { id: "service", title: "Atendimento", description: "Prioridade, prazo e horários", icon: Timer },
  { id: "publish", title: "Publicação", description: "Onde e para quem aparece", icon: Rocket },
];

const PRIORITIES = [
  { id: "normal" as const, title: "Normal", text: "Entra na fila de atendimento" },
  { id: "high" as const, title: "Alta", text: "Destacada para a equipe" },
];

const AUDIENCES = [
  { id: "all" as const, title: "Hóspedes e visitantes", text: "Inclui quem usa o app sem login" },
  { id: "guest" as const, title: "Só hóspedes logados", text: "Visitantes não veem o serviço" },
];

const inputClass = "h-11 rounded-xl border-slate-200";

function toInput(service: GuestService): GuestServiceInput {
  const { id: _id, sortOrder: _sortOrder, updatedAt: _updatedAt, stats: _stats, ...input } = service;
  return { ...input, descriptionPlaceholder: input.descriptionPlaceholder ?? "" };
}

function Section({ icon: SectionIcon, title, description, children }: { icon: Icon; title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
          <SectionIcon className="h-4 w-4" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {description ? <p className="text-xs text-slate-500">{description}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-medium text-slate-700">{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

function ToggleCard({ icon: ToggleIcon, title, description, checked, onChange, children }: {
  icon: Icon; title: string; description: string; checked: boolean; onChange: (v: boolean) => void; children?: ReactNode;
}) {
  return (
    <div className={cn("rounded-xl border p-3 transition", checked ? "border-sky-200 bg-sky-50/50" : "border-slate-200 bg-slate-50/60")}>
      <div className="flex items-start gap-3">
        <ToggleIcon className={cn("mt-0.5 h-4 w-4 shrink-0", checked ? "text-sky-600" : "text-slate-400")} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
      </div>
      {checked && children ? <div className="mt-3 border-t border-sky-100 pt-3">{children}</div> : null}
    </div>
  );
}

function OptionCards<T extends string>({ options, value, onChange }: {
  options: Array<{ id: T; title: string; text: string }>; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            "rounded-xl border p-3 text-left transition",
            value === option.id ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500" : "border-slate-200 bg-white hover:border-slate-300",
          )}
        >
          <p className="flex items-center justify-between text-sm font-semibold text-slate-900">
            {option.title}
            {value === option.id ? <CheckCircle2 className="h-4 w-4 text-sky-600" /> : null}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{option.text}</p>
        </button>
      ))}
    </div>
  );
}

/** Prévia de como o serviço aparece no app do hóspede. */
function PhonePreview({ draft }: { draft: GuestServiceInput }) {
  const PreviewIcon = serviceIcon(draft.icon);
  const name = draft.name.trim() || "Nome do serviço";
  return (
    <div className="mx-auto w-full max-w-[270px] rounded-[2rem] border-[6px] border-slate-900 bg-slate-50 shadow-xl">
      <div className="rounded-t-[1.6rem] bg-gradient-to-r from-[#063b4c] to-[#056168] px-4 pb-3 pt-4 text-white">
        <p className="text-xs font-semibold">Solicitar serviços</p>
      </div>
      <div className="space-y-3 p-3">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <PreviewIcon className="h-6 w-6 shrink-0 text-[#056168]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900">{name}</p>
            <p className="line-clamp-2 text-[10px] text-slate-500">{draft.description.trim() || "Descrição curta do serviço"}</p>
            {draft.etaMinutes ? <p className="mt-1 text-[10px] font-medium text-[#056168]">Prazo médio: {formatMinutes(draft.etaMinutes)}</p> : null}
          </div>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </div>
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-xs font-semibold text-slate-900">{name}</p>
          {draft.askQuantity ? (
            <div className="flex items-center justify-between text-[10px] text-slate-600">
              Quantidade (até {draft.maxQuantity})
              <span className="flex items-center gap-2 rounded-lg bg-slate-100 px-2 py-1">
                <Minus className="h-2.5 w-2.5" /> <strong>1</strong> <Plus className="h-2.5 w-2.5" />
              </span>
            </div>
          ) : null}
          <div>
            <p className="text-[10px] text-slate-600">Observações{draft.requireDescription ? "" : " (opcional)"}</p>
            <div className="mt-1 min-h-10 rounded-lg border border-slate-200 p-2 text-[10px] text-slate-400">
              {draft.descriptionPlaceholder?.trim() || "Como podemos ajudar?"}
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-2 text-[10px] text-slate-600">
            Local do atendimento <ChevronRight className="h-3 w-3 rotate-90" />
          </div>
          {draft.askTime ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 p-2 text-[10px] text-slate-600">
              <Clock className="h-3 w-3" /> Horário desejado (opcional)
            </div>
          ) : null}
          {draft.askPhoto ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 p-2 text-[10px] text-slate-600">
              <Camera className="h-3 w-3" /> Anexar fotografia (opcional)
            </div>
          ) : null}
          <div className="rounded-lg bg-[#056168] py-2 text-center text-[10px] font-semibold text-white">Enviar solicitação</div>
        </div>
      </div>
    </div>
  );
}

export function GuestServicesSheet({ open, onOpenChange, onCountChange }: GuestServicesSheetProps) {
  const [services, setServices] = useState<GuestService[]>([]);
  const [properties, setProperties] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [department, setDepartment] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");

  const [draft, setDraft] = useState<GuestServiceInput | null>(null);
  const [original, setOriginal] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [list, props] = await Promise.all([api.getGuestServices(), api.getProperties()]);
    if (list.success && Array.isArray(list.data?.services)) setServices(list.data.services);
    else setLoadError(list.error?.message || "Não foi possível carregar os serviços.");
    if (props.success && Array.isArray(props.data?.properties)) {
      setProperties((props.data.properties as Array<{ id: number | string; name?: string }>).map((p) => ({ id: Number(p.id), name: p.name || `#${p.id}` })));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraft(null);
    setSearch("");
    setStatus("all");
    setDepartment("all");
    setPropertyFilter("all");
    void load();
  }, [open, load]);

  useEffect(() => {
    if (services.length) onCountChange?.(services.length);
  }, [services.length, onCountChange]);

  const dirty = !!draft && JSON.stringify(draft) !== original;
  const patch = (changes: Partial<GuestServiceInput>) => {
    setFormError(null);
    setDraft((prev) => (prev ? { ...prev, ...changes } : prev));
  };

  const openEditor = (input: GuestServiceInput, id: number | null, baseline: GuestServiceInput = input) => {
    setDraft(input);
    setOriginal(JSON.stringify(baseline));
    setEditingId(id);
    setStep(0);
    setFormError(null);
  };

  const duplicate = (service: GuestService) =>
    openEditor({ ...toInput(service), name: `${service.name} (cópia)`.slice(0, 80), isActive: false }, null, EMPTY_SERVICE);

  const guardDirty = (run: () => void) => {
    if (!dirty) return run();
    setConfirm({
      title: "Descartar alterações?",
      text: "O que você preencheu neste serviço ainda não foi salvo.",
      action: "Descartar",
      destructive: true,
      run,
    });
  };

  const validate = (d: GuestServiceInput): { step: number; message: string } | null => {
    if (d.name.trim().length < 2) return { step: 0, message: "Informe o nome do serviço." };
    if (d.askQuantity && (!Number.isInteger(d.maxQuantity) || d.maxQuantity < 1 || d.maxQuantity > 99))
      return { step: 1, message: "A quantidade máxima deve ficar entre 1 e 99." };
    if (d.etaMinutes != null && (d.etaMinutes < 1 || d.etaMinutes > 10080)) return { step: 2, message: "O prazo deve ficar entre 1 minuto e 7 dias (10080 min)." };
    if (d.availableDays && !d.availableDays.length) return { step: 2, message: "Escolha ao menos um dia da semana." };
    if (!!d.availableFrom !== !!d.availableTo) return { step: 2, message: "Informe o horário inicial e o final." };
    if (d.availableFrom && d.availableFrom === d.availableTo) return { step: 2, message: "O horário inicial e o final não podem ser iguais." };
    if (d.propertyIds && !d.propertyIds.length) return { step: 3, message: "Escolha ao menos um empreendimento." };
    return null;
  };

  const save = async () => {
    if (!draft || saving) return;
    const problem = validate(draft);
    if (problem) {
      setStep(problem.step);
      setFormError(problem.message);
      return;
    }
    setSaving(true);
    const res = editingId ? await api.updateGuestService(editingId, draft) : await api.createGuestService(draft);
    setSaving(false);
    if (!res.success || !res.data?.service) {
      setFormError(res.error?.message || "Não foi possível salvar o serviço.");
      return;
    }
    const saved = res.data.service;
    setServices((prev) =>
      editingId ? prev.map((s) => (s.id === saved.id ? { ...saved, stats: s.stats } : s)) : [...prev, saved],
    );
    setDraft(null);
    toast.success(saved.isActive ? `"${saved.name}" salvo e publicado no app.` : `"${saved.name}" salvo como inativo.`);
  };

  const toggleActive = async (service: GuestService, active: boolean) => {
    setTogglingId(service.id);
    const res = await api.setGuestServiceActive(service.id, active);
    setTogglingId(null);
    if (res.success) {
      setServices((prev) => prev.map((s) => (s.id === service.id ? { ...s, isActive: active } : s)));
      toast.success(active ? `"${service.name}" apareceu no app.` : `"${service.name}" saiu do app.`);
    } else {
      toast.error(res.error?.message || "Não foi possível alterar o serviço.");
    }
  };

  const remove = (service: GuestService) =>
    setConfirm({
      title: `Excluir "${service.name}"?`,
      text: "O serviço sai do app e desta lista. As solicitações já feitas continuam no histórico da equipe.",
      action: "Excluir serviço",
      destructive: true,
      run: () => {
        void api.deleteGuestService(service.id).then((res) => {
          if (res.success) {
            setServices((prev) => prev.filter((s) => s.id !== service.id));
            setDraft(null);
            toast.success("Serviço excluído.");
          } else {
            toast.error(res.error?.message || "Não foi possível excluir o serviço.");
          }
        });
      },
    });

  const move = async (id: number, targetId: number) => {
    const from = services.findIndex((s) => s.id === id);
    const to = services.findIndex((s) => s.id === targetId);
    if (from < 0 || to < 0 || from === to || reordering) return;
    const previous = services;
    const next = [...services];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setServices(next);
    setReordering(true);
    const res = await api.reorderGuestServices(next.map((s) => s.id));
    setReordering(false);
    if (!res.success) {
      setServices(previous);
      toast.error(res.error?.message || "Não foi possível salvar a ordem.");
    }
  };

  const filtering = !!search.trim() || status !== "all" || department !== "all" || propertyFilter !== "all";
  const filtered = useMemo(() => {
    const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const term = normalize(search.trim());
    return services.filter(
      (s) =>
        (!term || normalize(`${s.name} ${s.description}`).includes(term)) &&
        (status === "all" || s.isActive === (status === "active")) &&
        (department === "all" || s.department === department) &&
        (propertyFilter === "all" || !s.propertyIds || s.propertyIds.includes(Number(propertyFilter))),
    );
  }, [services, search, status, department, propertyFilter]);

  const active = services.filter((s) => s.isActive).length;
  const requests30 = services.reduce((sum, s) => sum + (s.stats?.total ?? 0), 0);
  const openRequests = services.reduce((sum, s) => sum + (s.stats?.open ?? 0), 0);
  const top = services.reduce<GuestService | null>((best, s) => ((s.stats?.total ?? 0) > (best?.stats?.total ?? 0) ? s : best), null);
  const templates = SERVICE_TEMPLATES.filter((t) => !services.some((s) => s.name.toLowerCase() === t.name.toLowerCase()));

  const propertyLabel = (ids: number[] | null) =>
    !ids ? "Todos os empreendimentos" : ids.length === 1 ? properties.find((p) => p.id === ids[0])?.name ?? "1 empreendimento" : `${ids.length} empreendimentos`;

  const renderRow = (service: GuestService, index: number) => {
    const RowIcon = serviceIcon(service.icon);
    const dep = departmentOf(service.department);
    const fields = [
      service.askQuantity && { icon: Hash, label: `Até ${service.maxQuantity}` },
      service.askTime && { icon: Clock, label: "Horário" },
      service.askPhoto && { icon: Camera, label: "Foto" },
      service.requireDescription && { icon: MessageSquareText, label: "Descrição obrigatória" },
    ].filter(Boolean) as Array<{ icon: Icon; label: string }>;
    return (
      <article
        key={service.id}
        draggable={!filtering && !reordering}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          setDragId(service.id);
        }}
        onDragOver={(e) => {
          if (dragId == null) return;
          e.preventDefault();
          setDragOverId(service.id);
        }}
        onDragEnd={() => {
          setDragId(null);
          setDragOverId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragId != null) void move(dragId, service.id);
          setDragId(null);
          setDragOverId(null);
        }}
        className={cn(
          "group flex items-center gap-3 rounded-2xl border bg-white p-3 shadow-sm transition hover:border-slate-300 hover:shadow-md sm:p-4",
          dragOverId === service.id && dragId !== service.id ? "border-sky-400 ring-2 ring-sky-200" : "border-slate-200",
          dragId === service.id && "opacity-50",
        )}
      >
        {!filtering ? (
          <div className="flex shrink-0 flex-col items-center text-slate-300">
            <button type="button" aria-label={`Subir ${service.name}`} disabled={index === 0 || reordering} onClick={() => void move(service.id, services[index - 1].id)} className="rounded p-0.5 hover:text-slate-700 disabled:opacity-30">
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <GripVertical className="hidden h-4 w-4 cursor-grab sm:block" />
            <button type="button" aria-label={`Descer ${service.name}`} disabled={index === services.length - 1 || reordering} onClick={() => void move(service.id, services[index + 1].id)} className="rounded p-0.5 hover:text-slate-700 disabled:opacity-30">
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
        <button type="button" onClick={() => openEditor(toInput(service), service.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1", service.isActive ? dep.tone : "bg-slate-50 text-slate-400 ring-slate-200")}>
            <RowIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className={cn("text-sm font-semibold", service.isActive ? "text-slate-900" : "text-slate-500")}>{service.name}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1", dep.tone)}>{dep.label}</span>
              {service.priority === "high" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-red-200">
                  <Zap className="h-2.5 w-2.5" /> Alta
                </span>
              ) : null}
              {service.audience === "guest" ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Só hóspedes</span> : null}
            </span>
            <span className="mt-0.5 block truncate text-xs text-slate-500">{service.description || "Sem descrição"}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1"><Timer className="h-3 w-3" /> {formatMinutes(service.etaMinutes)}</span>
              {fields.map((f) => (
                <span key={f.label} className="inline-flex items-center gap-1"><f.icon className="h-3 w-3" /> {f.label}</span>
              ))}
              {service.propertyIds ? <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3" /> {propertyLabel(service.propertyIds)}</span> : null}
            </span>
          </span>
        </button>
        <div className="hidden shrink-0 text-right lg:block">
          <p className="text-sm font-semibold text-slate-900">{service.stats?.total ?? 0}</p>
          <p className="text-[10px] text-slate-500">pedidos em 30 dias</p>
          {service.stats?.open ? <p className="text-[10px] font-semibold text-amber-600">{service.stats.open} em aberto</p> : null}
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1 sm:flex-row">
          <Switch checked={service.isActive} disabled={togglingId === service.id} onCheckedChange={(v) => void toggleActive(service, v)} aria-label={`${service.isActive ? "Desativar" : "Ativar"} ${service.name}`} />
          <div className="flex">
            <Button variant="ghost" size="icon" className="hidden h-8 w-8 text-slate-500 sm:inline-flex" aria-label={`Editar ${service.name}`} title="Editar" onClick={() => openEditor(toInput(service), service.id)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="hidden h-8 w-8 text-slate-500 sm:inline-flex" aria-label={`Duplicar ${service.name}`} title="Duplicar" onClick={() => duplicate(service)}>
              <Copy className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600" aria-label={`Excluir ${service.name}`} title="Excluir" onClick={() => remove(service)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </article>
    );
  };

  const statusFilters: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: "all", label: "Todos", count: services.length },
    { id: "active", label: "No app", count: active },
    { id: "inactive", label: "Inativos", count: services.length - active },
  ];

  const renderList = () => (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "No app agora", value: `${active} de ${services.length}`, icon: Smartphone, tone: "text-emerald-600" },
          { label: "Pedidos em 30 dias", value: String(requests30), icon: Inbox, tone: "text-sky-600" },
          { label: "Em aberto", value: String(openRequests), icon: Clock, tone: "text-amber-600" },
          { label: "Mais pedido", value: top?.name ?? "—", icon: Sparkles, tone: "text-violet-600" },
        ].map((k) => (
          <div key={k.label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <k.icon className={cn("h-3.5 w-3.5", k.tone)} /> {k.label}
            </p>
            <p className="mt-1.5 truncate text-lg font-semibold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar serviço…" aria-label="Buscar serviço" className={cn(inputClass, "pl-9")} />
          </div>
          {properties.length > 1 ? (
            <select value={propertyFilter} onChange={(e) => setPropertyFilter(e.target.value)} aria-label="Filtrar por empreendimento" className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700">
              <option value="all">Todos os empreendimentos</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={status === f.id}
              onClick={() => setStatus(f.id)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition",
                status === f.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {f.label} <span className="opacity-60">{f.count}</span>
            </button>
          ))}
          <span className="ml-auto text-[11px] text-slate-500">
            {reordering ? "Salvando ordem…" : filtering ? "Limpe os filtros para reordenar" : "Arraste ou use as setas: a ordem é a mesma do app"}
          </span>
        </div>
      </div>

      {filtered.length ? (
        <div className="space-y-2.5">{filtered.map(renderRow)}</div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
          <Search className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">{services.length ? "Nenhum serviço neste filtro" : "Nenhum serviço cadastrado"}</p>
          <p className="text-xs text-slate-500">{services.length ? "Ajuste a busca ou os filtros." : "Cadastre o primeiro para ele aparecer no app."}</p>
        </div>
      )}
    </div>
  );

  const renderIdentity = (d: GuestServiceInput) => (
    <>
      {!editingId && templates.length ? (
        <Section icon={Zap} title="Começar por um modelo" description="Preenche tudo de uma vez; depois é só ajustar">
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => {
              const TemplateIcon = serviceIcon(t.icon);
              return (
                <button key={t.name} type="button" onClick={() => { setFormError(null); setDraft({ ...EMPTY_SERVICE, ...t }); }} className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50">
                  <TemplateIcon className="h-3.5 w-3.5 text-sky-600" /> {t.name}
                </button>
              );
            })}
          </div>
        </Section>
      ) : null}
      <Section icon={Sparkles} title="Como o hóspede vê" description="Textos curtos funcionam melhor no celular">
        <div className="space-y-4">
          <Field label="Nome do serviço" htmlFor="gs-name" hint={`${d.name.length}/80`}>
            <Input id="gs-name" value={d.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: Toalhas" className={inputClass} />
          </Field>
          <Field label="Descrição" htmlFor="gs-description" hint={`${d.description.length}/160`}>
            <Input id="gs-description" value={d.description} maxLength={160} onChange={(e) => patch({ description: e.target.value })} placeholder="Ex.: Toalhas limpas, entregues no apartamento" className={inputClass} />
          </Field>
        </div>
      </Section>
      <Section icon={LayoutGrid} title="Ícone" description={SERVICE_ICONS.find((i) => i.id === d.icon)?.label}>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
          {SERVICE_ICONS.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.label}
              aria-label={item.label}
              aria-pressed={d.icon === item.id}
              onClick={() => patch({ icon: item.id })}
              className={cn(
                "flex aspect-square items-center justify-center rounded-xl border transition",
                d.icon === item.id ? "border-sky-500 bg-sky-50 text-sky-700 ring-1 ring-sky-500" : "border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-800",
              )}
            >
              <item.icon className="h-5 w-5" />
            </button>
          ))}
        </div>
      </Section>
      <Section icon={Users} title="Setor responsável" description="Organiza os serviços por equipe">
        <div className="flex flex-wrap gap-2">
          {DEPARTMENTS.map((dep) => (
            <button
              key={dep.id}
              type="button"
              aria-pressed={d.department === dep.id}
              onClick={() => patch({ department: dep.id })}
              className={cn("h-9 rounded-full px-3.5 text-xs font-semibold ring-1 transition", d.department === dep.id ? "bg-slate-900 text-white ring-slate-900" : dep.tone)}
            >
              {dep.label}
            </button>
          ))}
        </div>
      </Section>
    </>
  );

  const renderForm = (d: GuestServiceInput) => (
    <Section icon={ListChecks} title="Campos do pedido" description="O local do atendimento é sempre perguntado">
      <div className="space-y-3">
        <ToggleCard icon={Hash} title="Pedir quantidade" description="Para itens como toalhas, travesseiros e gelo" checked={d.askQuantity} onChange={(v) => patch({ askQuantity: v, maxQuantity: d.maxQuantity > 1 ? d.maxQuantity : 10 })}>
          <Field label="Máximo por pedido" htmlFor="gs-max">
            <Input id="gs-max" inputMode="numeric" value={d.maxQuantity || ""} onChange={(e) => patch({ maxQuantity: Number(e.target.value.replace(/\D/g, "").slice(0, 2)) })} className={cn(inputClass, "max-w-32 bg-white")} />
          </Field>
        </ToggleCard>
        <ToggleCard icon={Clock} title="Pedir horário desejado" description="O hóspede pode indicar quando prefere ser atendido" checked={d.askTime} onChange={(v) => patch({ askTime: v })} />
        <ToggleCard icon={Camera} title="Permitir foto" description="Útil para manutenção e limpeza" checked={d.askPhoto} onChange={(v) => patch({ askPhoto: v })} />
        <ToggleCard icon={MessageSquareText} title="Exigir descrição" description="Sem isso, o hóspede pode enviar com um toque" checked={d.requireDescription} onChange={(v) => patch({ requireDescription: v })} />
        <Field label="Texto de ajuda no campo de observações" htmlFor="gs-placeholder" hint="Oriente o hóspede sobre o que informar">
          <Input id="gs-placeholder" value={d.descriptionPlaceholder ?? ""} maxLength={160} onChange={(e) => patch({ descriptionPlaceholder: e.target.value })} placeholder="Ex.: 2 de banho e 1 de rosto" className={inputClass} />
        </Field>
      </div>
    </Section>
  );

  const renderService = (d: GuestServiceInput) => (
    <>
      <Section icon={Zap} title="Prioridade" description="Como a solicitação chega para a equipe">
        <OptionCards options={PRIORITIES} value={d.priority} onChange={(priority) => patch({ priority })} />
      </Section>
      <Section icon={Timer} title="Prazo médio" description="Aparece no app para alinhar a expectativa do hóspede">
        <div className="flex flex-wrap items-center gap-2">
          {[null, 15, 30, 60, 120].map((m) => (
            <button key={String(m)} type="button" aria-pressed={d.etaMinutes === m} onClick={() => patch({ etaMinutes: m })} className={cn("h-9 rounded-full border px-3.5 text-xs font-medium transition", d.etaMinutes === m ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
              {formatMinutes(m)}
            </button>
          ))}
          <div className="relative w-32">
            <Input inputMode="numeric" aria-label="Prazo em minutos" value={d.etaMinutes ?? ""} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 5); patch({ etaMinutes: v ? Number(v) : null }); }} placeholder="Outro" className="h-9 rounded-full border-slate-200 pr-11 text-xs" />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">min</span>
          </div>
        </div>
      </Section>
      <Section icon={Clock} title="Quando pode ser pedido" description={scheduleLabel(d)}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {WEEK_DAYS.map((label, day) => {
              const selected = !d.availableDays || d.availableDays.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    const current = d.availableDays ?? [0, 1, 2, 3, 4, 5, 6];
                    const next = selected ? current.filter((x) => x !== day) : [...current, day].sort((a, b) => a - b);
                    patch({ availableDays: next.length === 7 ? null : next });
                  }}
                  className={cn("h-10 w-12 rounded-xl border text-xs font-semibold transition", selected ? "border-sky-500 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-400 hover:bg-slate-50")}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <ToggleCard icon={Clock} title="Limitar horário" description="Fora do horário o serviço aparece indisponível no app" checked={d.availableFrom != null || d.availableTo != null} onChange={(v) => patch(v ? { availableFrom: "08:00", availableTo: "22:00" } : { availableFrom: null, availableTo: null })}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Das" htmlFor="gs-from">
                <Input id="gs-from" type="time" value={d.availableFrom ?? ""} onChange={(e) => patch({ availableFrom: e.target.value })} className={cn(inputClass, "bg-white")} />
              </Field>
              <Field label="Até" htmlFor="gs-to">
                <Input id="gs-to" type="time" value={d.availableTo ?? ""} onChange={(e) => patch({ availableTo: e.target.value })} className={cn(inputClass, "bg-white")} />
              </Field>
            </div>
            {d.availableFrom && d.availableTo && d.availableFrom > d.availableTo ? <p className="mt-2 text-[11px] text-slate-500">Este horário vira a noite e termina no dia seguinte.</p> : null}
          </ToggleCard>
        </div>
      </Section>
    </>
  );

  const renderPublish = (d: GuestServiceInput) => (
    <>
      <Section icon={Rocket} title="Publicação" description="Você pode deixar pronto e ativar depois">
        <ToggleCard icon={Smartphone} title={d.isActive ? "Visível no app" : "Oculto no app"} description={d.isActive ? "O hóspede já pode solicitar assim que você salvar" : "Fica salvo aqui, mas não aparece para o hóspede"} checked={d.isActive} onChange={(v) => patch({ isActive: v })} />
      </Section>
      <Section icon={Users} title="Quem pode pedir">
        <OptionCards options={AUDIENCES} value={d.audience} onChange={(audience) => patch({ audience })} />
      </Section>
      <Section icon={Building2} title="Empreendimentos" description={propertyLabel(d.propertyIds)}>
        <ToggleCard icon={Building2} title="Todos os empreendimentos" description="Inclui os que forem cadastrados no futuro" checked={!d.propertyIds} onChange={(v) => patch({ propertyIds: v ? null : [] })} />
        {d.propertyIds ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {properties.map((p) => {
              const selected = d.propertyIds!.includes(p.id);
              return (
                <button key={p.id} type="button" aria-pressed={selected} onClick={() => patch({ propertyIds: selected ? d.propertyIds!.filter((id) => id !== p.id) : [...d.propertyIds!, p.id] })} className={cn("flex items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm transition", selected ? "border-sky-500 bg-sky-50 font-semibold text-sky-800" : "border-slate-200 text-slate-600 hover:border-slate-300")}>
                  <span className="truncate">{p.name}</span>
                  {selected ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </Section>
    </>
  );

  const renderEditor = (d: GuestServiceInput) => (
    <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_270px]">
      <div className="min-w-0 space-y-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-600">Etapa {step + 1} de {STEPS.length} · {STEPS[step].title}</p>
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{STEPS[step].description}</h2>
        </div>
        {formError ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {formError}
          </div>
        ) : null}
        {[renderIdentity, renderForm, renderService, renderPublish][step](d)}
      </div>
      <aside className="hidden lg:block">
        <div className="sticky top-6">
          <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Prévia no app</p>
          <PhonePreview draft={d} />
          <p className="mt-3 text-center text-[11px] text-slate-500">{scheduleLabel(d)}</p>
        </div>
      </aside>
    </div>
  );

  const departmentButtons = [{ id: "all", label: "Todos os setores" }, ...DEPARTMENTS].map((dep) => ({
    id: dep.id,
    label: dep.label,
    count: dep.id === "all" ? services.length : services.filter((s) => s.department === dep.id).length,
  })).filter((dep) => dep.id === "all" || dep.count > 0);

  const sidebar = draft ? (
    <div className="flex h-full flex-col">
      <button type="button" onClick={() => guardDirty(() => setDraft(null))} className="flex items-center gap-2 px-5 pb-1 pt-4 text-xs font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar para a lista
      </button>
      <LateralSheetStepNav steps={STEPS} currentIndex={step} onStepClick={setStep} />
    </div>
  ) : (
    <div className="flex h-full flex-col p-4">
      <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Setores</p>
      <nav className="space-y-1">
        {departmentButtons.map((dep) => (
          <button key={dep.id} type="button" aria-pressed={department === dep.id} onClick={() => setDepartment(dep.id)} className={cn("flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition", department === dep.id ? "bg-white font-semibold text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/80")}>
            {dep.label}
            <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600">{dep.count}</span>
          </button>
        ))}
      </nav>
      <div className="mt-auto rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900">
        <p className="flex items-center gap-1.5 font-semibold"><Smartphone className="h-3.5 w-3.5" /> Direto no app</p>
        <p className="mt-1 text-sky-800/90">O que você ativa aqui aparece em “Solicitar serviços”, sem precisar atualizar o app.</p>
      </div>
    </div>
  );

  const chips = draft
    ? STEPS.map((s, i) => ({ id: s.id, label: s.title, selected: i === step, onClick: () => setStep(i) }))
    : departmentButtons.map((d) => ({ id: d.id, label: d.label, selected: d.id === department, onClick: () => setDepartment(d.id) }));
  const mobileNav = (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-2">
      {chips.map((c) => (
        <button key={c.id} type="button" onClick={c.onClick} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium", c.selected ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600")}>
          {c.label}
        </button>
      ))}
    </div>
  );

  const footer = draft ? (
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" className="border-slate-200" onClick={() => guardDirty(() => setDraft(null))}>Cancelar</Button>
      <div className="flex items-center gap-2">
        {step < STEPS.length - 1 ? <Button variant="outline" className="border-slate-200" onClick={() => setStep(step + 1)}>Próximo</Button> : null}
        <Button className="gap-2" onClick={() => void save()} disabled={saving || (!!editingId && !dirty)}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {editingId ? "Salvar alterações" : "Cadastrar serviço"}
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex items-center justify-between gap-2">
      <Button variant="outline" className="border-slate-200" onClick={() => onOpenChange(false)}>Fechar</Button>
      <Button className="gap-2" disabled={loading || !!loadError} onClick={() => openEditor({ ...EMPTY_SERVICE }, null)}>
        <Plus className="h-4 w-4" /> Novo serviço
      </Button>
    </div>
  );

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={(next) => (next ? onOpenChange(true) : guardDirty(() => onOpenChange(false)))}
        title={draft ? (editingId ? draft.name || "Editar serviço" : "Novo serviço") : "Serviços do Hóspede"}
        subtitle={draft ? "Configure como o serviço aparece e funciona no app" : "O que o hóspede pode solicitar pelo app durante a estadia"}
        badge="App do hóspede"
        badgeIcon={Smartphone}
        headerMeta={draft ? (dirty ? "Alterações não salvas" : undefined) : loading ? undefined : `${active} no app`}
        progress={draft && !editingId ? ((step + 1) / STEPS.length) * 100 : null}
        sidebar={sidebar}
        mobileNav={mobileNav}
        footer={footer}
        maxWidthClass="sm:max-w-6xl"
        contentClassName="bg-slate-50/60"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Carregando serviços…</div>
        ) : loadError ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
            <AlertTriangle className="h-10 w-10 text-red-500" />
            <p className="font-semibold text-slate-900">Não foi possível abrir os serviços</p>
            <p className="text-sm text-slate-500">{loadError}</p>
            <Button variant="outline" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente</Button>
          </div>
        ) : draft ? renderEditor(draft) : renderList()}
      </LateralSheet>

      <AlertDialog open={!!confirm} onOpenChange={(next) => !next && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={cn(confirm?.destructive && "bg-red-600 hover:bg-red-700")} onClick={() => { confirm?.run(); setConfirm(null); }}>
              {confirm?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
