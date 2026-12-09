import { useMemo, useRef, useState, useEffect } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  Hotel, Building, TreePine, Home, Sparkles, Bed, Wrench, X, Check, CheckCircle2, ChevronLeft, ChevronRight,
  ThermometerSun, ShowerHead, Lightbulb, Paintbrush, Wifi, DoorOpen, Brush, BedDouble, SprayCan, MapPin,
  ClipboardList, Users, CalendarClock, ListChecks, Eye, AlertTriangle, Timer, Camera, Bell, Repeat, Plus, Trash2, Zap,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

type PropertyType = "hotel" | "apart-hotel" | "loft" | "temporada" | "hostel" | "resort";
type TaskCategory = "cleaning" | "arrangement" | "maintenance";
type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface CreatedTask {
  id: string; room: string; floor: string; category: TaskCategory; type: string; description: string;
  status: "pending"; priority: TaskPriority; assignee: string; createdAt: string; estimatedTime: string; notes?: string;
}

interface LateralNewTaskProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialCategory?: TaskCategory;
  initialPropertyId?: string;
  initialUnitId?: string;
  onCreated?: (task: CreatedTask) => void;
  onSave?: () => void;
}

type RoomState = "vacant_dirty" | "occupied" | "vacant_clean" | "arriving";

interface UnitOption {
  id: string;
  n: string;
  floor: string;
  state: RoomState;
}

interface PropertyOption {
  id: string;
  name: string;
  type: PropertyType;
  rooms: UnitOption[];
}

interface StaffOption {
  id: string;
  name: string;
  role: string;
  category: string;
  avatar: string;
  load: number;
  online: boolean;
  isHousekeeping: boolean;
}

const propertyTypeConfig: Record<string, { label: string; icon: typeof Hotel; color: string }> = {
  hotel: { label: "Hotel", icon: Hotel, color: "text-blue-500" },
  "apart-hotel": { label: "Apart-Hotel", icon: Building, color: "text-purple-500" },
  loft: { label: "Loft", icon: Home, color: "text-amber-500" },
  temporada: { label: "Temporada", icon: TreePine, color: "text-emerald-500" },
  hostel: { label: "Hostel", icon: Building, color: "text-orange-500" },
  resort: { label: "Resort", icon: Hotel, color: "text-cyan-500" },
};

const categoryConfig: Record<TaskCategory, { label: string; icon: typeof Sparkles; color: string; gradient: string; description: string }> = {
  cleaning: { label: "Limpeza", icon: Sparkles, color: "text-cyan-500", gradient: "from-cyan-500 to-blue-600", description: "Limpeza completa, rápida ou pós check-out" },
  arrangement: { label: "Arrumação", icon: Bed, color: "text-violet-500", gradient: "from-violet-500 to-purple-600", description: "Cama, enxoval e reposição de amenities" },
  maintenance: { label: "Manutenção", icon: Wrench, color: "text-orange-500", gradient: "from-orange-500 to-red-600", description: "Reparos corretivos e preventivos" },
};

const priorityConfig: Record<TaskPriority, { label: string; cls: string; hint: string }> = {
  low: { label: "Baixa", cls: "border-slate-400/40 bg-slate-500/10 text-slate-500", hint: "Quando houver tempo" },
  medium: { label: "Média", cls: "border-blue-500/40 bg-blue-500/10 text-blue-500", hint: "Ainda hoje" },
  high: { label: "Alta", cls: "border-orange-500/40 bg-orange-500/10 text-orange-500", hint: "Nas próximas 2h" },
  urgent: { label: "Urgente", cls: "border-red-500/40 bg-red-500/10 text-red-500", hint: "Imediatamente" },
};

const taskTypes: Record<TaskCategory, { value: string; label: string; minutes: number; icon: typeof Sparkles; checklist: string[] }[]> = {
  cleaning: [
    { value: "complete", label: "Limpeza Completa", minutes: 45, icon: Sparkles, checklist: ["Aspirar e passar pano", "Higienizar banheiro", "Trocar lixos", "Limpar superfícies e espelhos"] },
    { value: "quick", label: "Limpeza Rápida", minutes: 15, icon: Brush, checklist: ["Recolher lixo", "Organizar ambiente", "Repor papel higiênico"] },
    { value: "deep", label: "Limpeza Profunda", minutes: 90, icon: SprayCan, checklist: ["Mover móveis e limpar atrás", "Lavar cortinas", "Higienizar colchão", "Limpar ar-condicionado"] },
    { value: "checkout", label: "Pós Check-out", minutes: 60, icon: DoorOpen, checklist: ["Verificar itens esquecidos", "Conferir frigobar", "Limpeza completa", "Registrar danos"] },
  ],
  arrangement: [
    { value: "bed", label: "Arrumação de Cama", minutes: 10, icon: Bed, checklist: ["Esticar lençóis", "Arrumar travesseiros", "Dobrar manta"] },
    { value: "amenities", label: "Reposição Amenities", minutes: 15, icon: Sparkles, checklist: ["Shampoo e condicionador", "Sabonete", "Kit dental", "Água de cortesia"] },
    { value: "towels", label: "Troca de Enxoval", minutes: 20, icon: BedDouble, checklist: ["Trocar toalhas", "Trocar lençóis", "Enviar enxoval à lavanderia"] },
    { value: "full", label: "Arrumação Completa", minutes: 25, icon: CheckCircle2, checklist: ["Cama", "Toalhas", "Amenities", "Organizar ambiente"] },
  ],
  maintenance: [
    { value: "ac", label: "Ar Condicionado", minutes: 60, icon: ThermometerSun, checklist: ["Testar funcionamento", "Limpar filtro", "Verificar dreno"] },
    { value: "plumbing", label: "Encanamento", minutes: 120, icon: ShowerHead, checklist: ["Identificar vazamento", "Trocar vedação", "Testar pressão"] },
    { value: "electrical", label: "Elétrica", minutes: 60, icon: Lightbulb, checklist: ["Desligar disjuntor", "Trocar componente", "Testar tomadas e luzes"] },
    { value: "painting", label: "Pintura", minutes: 180, icon: Paintbrush, checklist: ["Proteger móveis", "Lixar parede", "Aplicar tinta", "Ventilar ambiente"] },
    { value: "wifi", label: "Wi-Fi", minutes: 45, icon: Wifi, checklist: ["Reiniciar roteador", "Testar velocidade", "Verificar cabeamento"] },
    { value: "door", label: "Portas/Fechaduras", minutes: 60, icon: DoorOpen, checklist: ["Testar fechadura", "Lubrificar dobradiças", "Reprogramar cartão"] },
  ],
};

const roomStateConfig: Record<RoomState, { label: string; cls: string }> = {
  vacant_dirty: { label: "Vago sujo", cls: "bg-red-500/10 text-red-500" },
  occupied: { label: "Ocupado", cls: "bg-blue-500/10 text-blue-500" },
  vacant_clean: { label: "Vago limpo", cls: "bg-emerald-500/10 text-emerald-500" },
  arriving: { label: "Chegada hoje", cls: "bg-amber-500/10 text-amber-600" },
};

function mapUnitState(status?: string): RoomState {
  const s = String(status || "").toLowerCase();
  if (s === "occupied" || s === "checked_in") return "occupied";
  if (s === "checkout" || s === "dirty" || s === "cleaning") return "vacant_dirty";
  if (s === "available" || s === "clean" || s === "vacant") return "vacant_clean";
  if (s === "arriving" || s === "reserved") return "arriving";
  return "vacant_clean";
}

const steps = [
  { id: 1, label: "Categoria", description: "Que tipo de tarefa", icon: ClipboardList },
  { id: 2, label: "Local", description: "Propriedade e quarto", icon: MapPin },
  { id: 3, label: "Serviço", description: "Tipo e prioridade", icon: Zap },
  { id: 4, label: "Equipe & Agenda", description: "Responsável e horário", icon: Users },
  { id: 5, label: "Checklist", description: "Itens e regras", icon: ListChecks },
  { id: 6, label: "Revisão", description: "Conferir e criar", icon: Eye },
];

const today = () => new Date().toISOString().split("T")[0];
const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ""}` : `${m} min`);

const initial = (category: TaskCategory) => ({
  category, property: "", room: "", type: "", priority: "medium" as TaskPriority, assignee: "",
  date: today(), time: "09:00", description: "", notes: "", checklist: [] as { text: string; done: boolean }[],
  requirePhoto: true, requireInspection: false, notifyGuest: false, recurring: false, recurrence: "daily",
});

export function LateralNewTask({
  open,
  onOpenChange,
  initialCategory = "cleaning",
  initialPropertyId,
  initialUnitId,
  onCreated,
  onSave,
}: LateralNewTaskProps) {
  const [step, setStep] = useState(1);
  const [f, setF] = useState(() => initial(initialCategory));
  const [propFilter, setPropFilter] = useState<PropertyType | "all">("all");
  const [newItem, setNewItem] = useState("");
  const [done, setDone] = useState("");
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setF({
      ...initial(initialCategory),
      property: initialPropertyId ? String(initialPropertyId) : "",
      room: initialUnitId ? String(initialUnitId) : "",
    });
    setStep(1);
    setDone("");
    void loadMeta();
  }, [open, initialCategory, initialPropertyId, initialUnitId]);

  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [step]);

  useEffect(() => {
    if (!open || !f.property) return;
    void loadUnits(f.property);
  }, [open, f.property]);

  const loadMeta = async () => {
    setLoadingMeta(true);
    try {
      const [propsRes, usersRes, tasksRes] = await Promise.all([
        api.getProperties(),
        api.getUsers(),
        api.getHousekeepingTasks({ status: "pending,in_progress" }),
      ]);
      const openTasks = tasksRes.success ? (tasksRes.data?.tasks || []) as any[] : [];

      if (propsRes.success) {
        const list = (propsRes.data?.properties || []) as any[];
        setProperties(
          list.map((p) => ({
            id: String(p.id),
            name: p.name || `Propriedade ${p.id}`,
            type: (p.type || "hotel") as PropertyType,
            rooms: [],
          })),
        );
      }

      if (usersRes.success) {
        setStaff(
          ((usersRes.data?.users || []) as any[]).map((u) => {
            const groupName = String(u.group?.name || "").toLowerCase();
            const isHousekeeping =
              /limpeza|housekeeping|governan[cç]a|camareira|arrumad|servi[cç]o|arrum/.test(groupName);
            const isMaintenance =
              /manuten[cç][aã]o|maintenance|t[eé]cnico|reparos/.test(groupName);
            const load = openTasks.filter(
              (t) => String(t.assigneeId ?? t.assignee_id) === String(u.id) && t.status !== "completed",
            ).length;
            return {
              id: String(u.id),
              name: u.name || "Colaborador",
              role: u.group?.name || "Colaborador",
              avatar: String(u.name || "?")
                .split(" ")
                .map((n: string) => n[0])
                .join("")
                .toUpperCase()
                .slice(0, 2),
              category: isMaintenance ? "maintenance" : isHousekeeping ? "cleaning" : "other",
              load,
              online: true,
              isHousekeeping: isHousekeeping || isMaintenance,
            } as StaffOption;
          }),
        );
      }
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar propriedades e equipe");
    } finally {
      setLoadingMeta(false);
    }
  };

  const loadUnits = async (propertyId: string) => {
    setLoadingUnits(true);
    try {
      const [unitsRes, resRes] = await Promise.all([
        api.getUnits(Number(propertyId)),
        api.getReservations({ propertyId, status: "checked_in,confirmed" }),
      ]);
      const units = unitsRes.success ? ((unitsRes.data?.units || []) as any[]) : [];
      const reservations = resRes.success ? ((resRes.data?.reservations || []) as any[]) : [];
      const todayStr = today();

      const rooms: UnitOption[] = units.map((u) => {
        const unitId = String(u.id);
        const res = reservations.find((r) => String(r.unitId ?? r.unit_id ?? r.unit?.id) === unitId);
        let state = mapUnitState(u.status);
        if (res?.checkIn || res?.checkOut) {
          const checkIn = String(res.checkIn || "").slice(0, 10);
          const checkOut = String(res.checkOut || "").slice(0, 10);
          if (checkIn === todayStr) state = "arriving";
          else if (checkOut === todayStr) state = "vacant_dirty";
          else if (checkIn <= todayStr && checkOut > todayStr) state = "occupied";
        }
        const floorNum = u.floor ?? u.floorNumber;
        return {
          id: unitId,
          n: String(u.number || u.name || `U${u.id}`),
          floor: floorNum != null && floorNum !== "" ? `${floorNum}º Andar` : "Térreo",
          state,
        };
      });

      setProperties((prev) =>
        prev.map((p) => (p.id === propertyId ? { ...p, rooms } : p)),
      );
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar unidades");
    } finally {
      setLoadingUnits(false);
    }
  };

  const cat = categoryConfig[f.category];
  const property = properties.find((p) => p.id === f.property);
  const room = property?.rooms.find((r) => r.id === f.room);
  const type = taskTypes[f.category].find((t) => t.value === f.type);
  const assignee = staff.find((s) => s.id === f.assignee);
  const eligibleStaff = useMemo(
    () =>
      staff
        .filter((s) => s.isHousekeeping || s.category === "maintenance" || s.category === "cleaning")
        .sort((a, b) => Number(b.online) - Number(a.online) || a.load - b.load),
    [staff],
  );
  const suggested = eligibleStaff.find((s) => s.online && s.load < 5) || eligibleStaff[0];
  const endTime = useMemo(() => {
    if (!type) return "";
    const [h, m] = f.time.split(":").map(Number);
    const t = h * 60 + m + type.minutes;
    return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  }, [f.time, type]);

  const validate = (s: number) => {
    if (s === 2 && (!f.property || !f.room)) return "Escolha a propriedade e o quarto";
    if (s === 3 && !f.type) return "Escolha o tipo de serviço";
    if (s === 4 && !f.assignee) return "Escolha o responsável";
    if (s === 4 && !f.date) return "Informe a data";
    return "";
  };
  const goTo = (target: number) => {
    for (let s = 1; s < target; s++) { const e = validate(s); if (e) { toast.error(e); setStep(s); return; } }
    setStep(target);
  };
  const next = () => { const e = validate(step); if (e) return toast.error(e); setStep((s) => s + 1); };

  const pickType = (v: string) => {
    const t = taskTypes[f.category].find((x) => x.value === v)!;
    setF((p) => ({ ...p, type: v, checklist: t.checklist.map((text) => ({ text, done: false })) }));
  };
  const pickCategory = (c: TaskCategory) => setF((p) => ({ ...p, category: c, type: "", assignee: "", checklist: [], requireInspection: c === "cleaning" && p.requireInspection }));
  const pickRoom = (unitId: string) => {
    const r = property?.rooms.find((x) => x.id === unitId);
    setF((p) => ({ ...p, room: unitId, priority: r?.state === "arriving" && p.priority !== "urgent" ? "high" : p.priority }));
    if (r?.state === "arriving") toast.info("Chegada hoje neste quarto: prioridade ajustada para Alta");
  };

  const submit = async () => {
    const e = validate(2) || validate(3) || validate(4);
    if (e) return toast.error(e);
    if (!property || !room || !type) return toast.error("Dados incompletos");

    setSubmitting(true);
    try {
      const extras = [
        f.checklist.length ? `Checklist: ${f.checklist.map((c) => c.text).join("; ")}` : "",
        f.requirePhoto ? "Exigir foto ao concluir" : "",
        f.requireInspection ? "Exigir inspeção" : "",
        f.notifyGuest ? "Avisar hóspede" : "",
        f.recurring ? `Recorrente: ${f.recurrence}` : "",
      ].filter(Boolean);
      const notes = [f.notes, ...extras].filter(Boolean).join("\n") || null;

      const response = await api.createHousekeepingTask({
        propertyId: Number(f.property),
        unitId: Number(f.room),
        category: f.category,
        type: type.label,
        description: f.description || `${type.label} — ${property.name} · ${room.n}`,
        priority: f.priority,
        assigneeId: f.assignee ? Number(f.assignee) : null,
        estimatedTime: fmtMin(type.minutes),
        notes,
        scheduledAt: `${f.date}T${f.time}:00`,
      });

      if (!response.success) {
        toast.error(response.error?.message || "Erro ao criar tarefa");
        return;
      }

      const createdId = String((response.data as any)?.id || (response.data as any)?.task?.id || "");
      const protocol = createdId ? `#${createdId}` : `GOV-${today().replace(/-/g, "")}`;
      onCreated?.({
        id: createdId || protocol,
        room: room.n,
        floor: room.floor,
        category: f.category,
        type: type.label,
        description: f.description || `${type.label} - ${property.name}`,
        status: "pending",
        priority: f.priority,
        assignee: assignee?.name ?? "",
        createdAt: `${f.date.split("-").reverse().join("/")} ${f.time}`,
        estimatedTime: fmtMin(type.minutes),
        notes: f.notes || undefined,
      });
      onSave?.();
      toast.success(`Tarefa criada e enviada para ${assignee?.name || "a equipe"}`);
      setDone(protocol);
    } catch (err) {
      console.error(err);
      toast.error("Erro de conexão ao criar tarefa");
    } finally {
      setSubmitting(false);
    }
  };

  const progress = done ? 100 : ((step - 1) / steps.length) * 100;
  const filteredProps = propFilter === "all" ? properties : properties.filter((p) => p.type === propFilter);

  const Summary = () => (
    <div className="space-y-2 text-sm">
      {[
        ["Categoria", cat.label],
        ["Local", property ? `${property.name}${room ? ` · ${room.n}` : ""}` : "—"],
        ["Serviço", type?.label ?? "—"],
        ["Prioridade", priorityConfig[f.priority].label],
        ["Responsável", assignee?.name ?? "—"],
        ["Horário", type ? `${f.time} → ${endTime}` : f.time],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2"><span className="text-white/40">{k}</span><span className="truncate text-right text-white/90">{v}</span></div>
      ))}
    </div>
  );

  const Choice = ({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) => (
    <button type="button" onClick={onClick} className={cn("rounded-xl border p-4 text-left transition hover:border-primary/50 hover:bg-muted/40",
      active && "border-primary bg-primary/5 ring-2 ring-primary/20", className)}>{children}</button>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden [&>button]:hidden">
        <SheetTitle className="sr-only">Nova Tarefa</SheetTitle>
        <SheetDescription className="sr-only">Assistente em etapas para criar uma tarefa de governança</SheetDescription>

        <div className="relative bg-gradient-to-br from-zinc-950 via-zinc-900 to-cyan-950 px-5 py-4 sm:px-6 sm:py-5 text-white">
          <div className="absolute inset-0 opacity-30 [background:radial-gradient(circle_at_85%_20%,hsl(var(--primary))_0,transparent_45%)]" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className={cn("flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br shadow-lg", cat.gradient)}><cat.icon className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg sm:text-xl font-semibold">Nova Tarefa</h2>
                <p className="text-xs sm:text-sm text-white/60">{done ? "Tarefa criada com sucesso" : `Etapa ${step} de ${steps.length} · ${steps[step - 1].label}`}</p>
              </div>
            </div>
            <Button size="icon" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => onOpenChange(false)} aria-label="Fechar"><X className="h-5 w-5" /></Button>
          </div>
          <div className="relative mt-4 flex items-center gap-3">
            <Progress value={progress} className="h-1.5 bg-white/10" />
            <span className="text-xs tabular-nums text-white/70">{Math.round(progress)}%</span>
          </div>
          {!done && (
            <div className="relative mt-4 -mx-1 flex gap-2 overflow-x-auto pb-1 md:hidden">
              {steps.map((s) => (
                <button key={s.id} onClick={() => goTo(s.id)} className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition",
                  step === s.id ? "bg-white text-zinc-900" : s.id < step ? "bg-white/15 text-white" : "bg-white/5 text-white/50")}>
                  {s.id < step ? <Check className="h-3 w-3" /> : <s.icon className="h-3 w-3" />}{s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-1 min-h-0">
          {!done && (
            <aside className="hidden md:flex w-64 shrink-0 flex-col border-r bg-zinc-950 text-white overflow-y-auto">
              <nav className="flex-1 space-y-1 p-4">
                {steps.map((s) => {
                  const active = step === s.id, complete = s.id < step;
                  return (
                    <button key={s.id} onClick={() => goTo(s.id)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition",
                      active ? "bg-white/10 ring-1 ring-white/15" : "hover:bg-white/5")}>
                      <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg",
                        complete ? "bg-emerald-500 text-white" : active ? "bg-primary text-primary-foreground" : "bg-white/5 text-white/50")}>
                        {complete ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block text-sm font-medium", !active && !complete && "text-white/60")}>{s.label}</span>
                        <span className="block truncate text-xs text-white/40">{s.description}</span>
                      </span>
                    </button>
                  );
                })}
              </nav>
              <div className="m-4 rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Resumo</p>
                <Summary />
              </div>
            </aside>
          )}

          <div ref={contentRef} className="flex-1 overflow-y-auto p-5 sm:p-8">
            {done ? (
              <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
                <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/10"><CheckCircle2 className="h-10 w-10 text-emerald-500" /></div>
                <h3 className="text-2xl font-bold">Tarefa criada!</h3>
                <p className="mt-2 text-muted-foreground">{type?.label} · {property?.name} · {room?.n}</p>
                <Badge variant="secondary" className="mt-4 font-mono text-sm">{done}</Badge>
                <div className="mt-6 w-full space-y-2 rounded-xl border p-4 text-left text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Responsável</span><span>{assignee?.name}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Quando</span><span>{f.date.split("-").reverse().join("/")} · {f.time} → {endTime}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Checklist</span><span>{f.checklist.length} itens</span></div>
                </div>
                <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="flex-1" onClick={() => { setF(initial(f.category)); setStep(1); setDone(""); }}>Nova tarefa</Button>
                  <Button className="flex-1" onClick={() => onOpenChange(false)}>Concluir</Button>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-2xl space-y-6">
                <div>
                  <h3 className="text-xl font-semibold">{steps[step - 1].label}</h3>
                  <p className="text-sm text-muted-foreground">{steps[step - 1].description}</p>
                </div>

                {step === 1 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(Object.keys(categoryConfig) as TaskCategory[]).map((c) => {
                      const cfg = categoryConfig[c];
                      return (
                        <Choice key={c} active={f.category === c} onClick={() => pickCategory(c)} className="p-0 overflow-hidden">
                          <div className={cn("flex h-24 items-center justify-center bg-gradient-to-br text-white", cfg.gradient)}><cfg.icon className="h-10 w-10" /></div>
                          <div className="p-4"><p className="font-semibold">{cfg.label}</p><p className="text-xs text-muted-foreground">{cfg.description}</p>
                            <p className="mt-2 text-xs text-muted-foreground">{taskTypes[c].length} tipos de serviço</p></div>
                        </Choice>
                      );
                    })}
                  </div>
                )}

                {step === 2 && (
                  <>
                    <div className="flex flex-wrap gap-2">
                      {(["all", "hotel", "apart-hotel", "loft", "temporada", "hostel", "resort"] as (PropertyType | "all")[]).map((t) => (
                        <Button key={t} size="sm" variant={propFilter === t ? "default" : "outline"} className="rounded-full" onClick={() => setPropFilter(t)}>
                          {t === "all" ? "Todas" : (propertyTypeConfig[t]?.label || t)}
                        </Button>
                      ))}
                    </div>
                    {loadingMeta ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Carregando propriedades…
                      </div>
                    ) : filteredProps.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                        Nenhuma propriedade encontrada no banco.
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {filteredProps.map((p) => {
                          const cfg = propertyTypeConfig[p.type] || propertyTypeConfig.hotel;
                          const dirty = p.rooms.filter((r) => r.state === "vacant_dirty").length;
                          return (
                            <Choice key={p.id} active={f.property === p.id} onClick={() => setF((x) => ({ ...x, property: p.id, room: "" }))}>
                              <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted"><cfg.icon className={cn("h-5 w-5", cfg.color)} /></div>
                                <div className="min-w-0">
                                  <p className="font-medium truncate">{p.name}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {cfg.label}
                                    {p.rooms.length > 0 ? ` · ${p.rooms.length} unidades · ${dirty} sujas` : " · selecione para carregar unidades"}
                                  </p>
                                </div>
                              </div>
                            </Choice>
                          );
                        })}
                      </div>
                    )}
                    {property && (
                      <div className="space-y-3">
                        <Label>Quarto / unidade</Label>
                        {loadingUnits ? (
                          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Carregando unidades…
                          </div>
                        ) : property.rooms.length === 0 ? (
                          <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                            Nenhuma unidade cadastrada nesta propriedade.
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {property.rooms.map((r) => (
                              <Choice key={r.id} active={f.room === r.id} onClick={() => pickRoom(r.id)} className="p-3">
                                <p className="font-semibold">{r.n}</p>
                                <p className="text-xs text-muted-foreground">{r.floor}</p>
                                <span className={cn("mt-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium", roomStateConfig[r.state].cls)}>{roomStateConfig[r.state].label}</span>
                              </Choice>
                            ))}
                          </div>
                        )}
                        {room?.state === "occupied" && f.category !== "maintenance" && (
                          <div className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />Quarto ocupado: combine o horário com o hóspede ou respeite o "Não perturbe".
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {taskTypes[f.category].map((t) => (
                        <Choice key={t.value} active={f.type === t.value} onClick={() => pickType(t.value)}>
                          <div className="flex items-center gap-3">
                            <div className={cn("flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br text-white", cat.gradient)}><t.icon className="h-5 w-5" /></div>
                            <div className="flex-1"><p className="font-medium">{t.label}</p><p className="text-xs text-muted-foreground flex items-center gap-1"><Timer className="h-3 w-3" />{fmtMin(t.minutes)} · {t.checklist.length} itens</p></div>
                          </div>
                        </Choice>
                      ))}
                    </div>
                    <div className="space-y-2">
                      <Label>Prioridade</Label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {(Object.keys(priorityConfig) as TaskPriority[]).map((p) => (
                          <button key={p} type="button" onClick={() => set("priority", p)}
                            className={cn("rounded-xl border p-3 text-left transition", f.priority === p ? priorityConfig[p].cls + " ring-2 ring-current/20" : "hover:bg-muted/40")}>
                            <p className="text-sm font-semibold">{priorityConfig[p].label}</p><p className="text-[11px] opacity-70">{priorityConfig[p].hint}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="task-desc">Descrição</Label>
                      <Textarea id="task-desc" rows={3} placeholder="Ex.: hóspede pediu travesseiro extra e toalhas de piscina" value={f.description} onChange={(e) => set("description", e.target.value)} />
                    </div>
                  </>
                )}

                {step === 4 && (
                  <>
                    {suggested && (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
                        <div className="flex items-center gap-2 text-sm"><Sparkles className="h-4 w-4 text-primary" /><span>Sugestão: <b>{suggested.name}</b>, disponível e com menos tarefas ({suggested.load})</span></div>
                        <Button size="sm" variant="outline" onClick={() => set("assignee", suggested.id)}>Usar</Button>
                      </div>
                    )}
                    {eligibleStaff.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                        Nenhum colaborador encontrado. Cadastre usuários no sistema para atribuir a tarefa.
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {eligibleStaff.map((s) => (
                          <Choice key={s.id} active={f.assignee === s.id} onClick={() => { if (!s.online) toast.warning(`${s.name} está fora do turno`); set("assignee", s.id); }}>
                            <div className="flex items-center gap-3">
                              <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-muted font-semibold text-sm">{s.avatar}
                                <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-background", s.online ? "bg-emerald-500" : "bg-zinc-400")} /></div>
                              <div className="flex-1"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.role} · {s.online ? "No turno" : "Fora do turno"}</p></div>
                              <Badge variant="secondary">{s.load} tarefas</Badge>
                            </div>
                            <Progress value={Math.min(s.load * 20, 100)} className="mt-3 h-1" />
                          </Choice>
                        ))}
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="space-y-2"><Label htmlFor="task-date">Data</Label><Input id="task-date" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></div>
                      <div className="space-y-2"><Label htmlFor="task-time">Início</Label><Input id="task-time" type="time" value={f.time} onChange={(e) => set("time", e.target.value)} /></div>
                      <div className="space-y-2"><Label>Término previsto</Label><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm"><CalendarClock className="mr-2 h-4 w-4 text-muted-foreground" />{endTime || "—"}</div></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {["08:00", "10:00", "12:00", "14:00", "16:00"].map((t) => (
                        <Button key={t} size="sm" variant={f.time === t ? "default" : "outline"} className="rounded-full" onClick={() => set("time", t)}>{t}</Button>
                      ))}
                    </div>
                  </>
                )}

                {step === 5 && (
                  <>
                    <div className="rounded-xl border">
                      <div className="flex items-center justify-between border-b p-4"><p className="font-medium">Checklist da tarefa</p><Badge variant="secondary">{f.checklist.length} itens</Badge></div>
                      <div className="divide-y">
                        {f.checklist.map((it, i) => (
                          <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                            <Checkbox checked={it.done} onCheckedChange={(v) => set("checklist", f.checklist.map((x, j) => j === i ? { ...x, done: !!v } : x))} />
                            <span className="flex-1 text-sm">{it.text}</span>
                            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remover item" onClick={() => set("checklist", f.checklist.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2 border-t p-3">
                        <Input placeholder="Adicionar item..." value={newItem} onChange={(e) => setNewItem(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter" && newItem.trim()) { set("checklist", [...f.checklist, { text: newItem.trim(), done: false }]); setNewItem(""); } }} />
                        <Button variant="outline" onClick={() => { if (newItem.trim()) { set("checklist", [...f.checklist, { text: newItem.trim(), done: false }]); setNewItem(""); } }}><Plus className="h-4 w-4" /></Button>
                      </div>
                    </div>
                    {[
                      { k: "requirePhoto" as const, icon: Camera, t: "Exigir foto ao concluir", d: "Comprovação do serviço feito" },
                      { k: "requireInspection" as const, icon: Eye, t: "Exigir inspeção da supervisora", d: "O quarto só fica pronto após a inspeção" },
                      { k: "notifyGuest" as const, icon: Bell, t: "Avisar o hóspede", d: "Mensagem sobre o horário do serviço" },
                      { k: "recurring" as const, icon: Repeat, t: "Repetir tarefa", d: "Cria a tarefa automaticamente" },
                    ].map((o) => (
                      <div key={o.k} className="flex items-center justify-between gap-3 rounded-xl border p-4">
                        <div className="flex items-center gap-3"><o.icon className="h-5 w-5 text-muted-foreground" /><div><p className="font-medium">{o.t}</p><p className="text-xs text-muted-foreground">{o.d}</p></div></div>
                        <Switch checked={f[o.k]} onCheckedChange={(v) => set(o.k, v)} aria-label={o.t} />
                      </div>
                    ))}
                    {f.recurring && (
                      <div className="flex flex-wrap gap-2">
                        {[["daily", "Diária"], ["weekly", "Semanal"], ["biweekly", "Quinzenal"], ["monthly", "Mensal"]].map(([v, l]) => (
                          <Button key={v} size="sm" variant={f.recurrence === v ? "default" : "outline"} className="rounded-full" onClick={() => set("recurrence", v)}>{l}</Button>
                        ))}
                      </div>
                    )}
                    <div className="space-y-2"><Label htmlFor="task-notes">Observações para a equipe</Label>
                      <Textarea id="task-notes" rows={3} placeholder="Ex.: hóspede alérgico, usar produtos sem perfume" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
                  </>
                )}

                {step === 6 && (
                  <>
                    <div className="overflow-hidden rounded-xl border">
                      <div className={cn("bg-gradient-to-br p-5 text-white", cat.gradient)}>
                        <p className="text-xs uppercase tracking-wider text-white/70">{cat.label}</p>
                        <p className="text-lg font-semibold">{type?.label}</p>
                        <p className="text-sm text-white/80">{property?.name} · {room?.n} · {room?.floor}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-4 p-5 text-sm sm:grid-cols-4">
                        <div><p className="text-xs text-muted-foreground">Prioridade</p><span className={cn("inline-block rounded-full border px-2 py-0.5 text-xs font-medium", priorityConfig[f.priority].cls)}>{priorityConfig[f.priority].label}</span></div>
                        <div><p className="text-xs text-muted-foreground">Responsável</p><p className="font-medium">{assignee?.name}</p></div>
                        <div><p className="text-xs text-muted-foreground">Data</p><p className="font-medium">{f.date.split("-").reverse().join("/")}</p></div>
                        <div><p className="text-xs text-muted-foreground">Horário</p><p className="font-medium">{f.time} → {endTime}</p></div>
                        <div><p className="text-xs text-muted-foreground">Duração</p><p className="font-medium">{type ? fmtMin(type.minutes) : "—"}</p></div>
                        <div><p className="text-xs text-muted-foreground">Checklist</p><p className="font-medium">{f.checklist.length} itens</p></div>
                        <div><p className="text-xs text-muted-foreground">Foto</p><p className="font-medium">{f.requirePhoto ? "Obrigatória" : "Não"}</p></div>
                        <div><p className="text-xs text-muted-foreground">Repetir</p><p className="font-medium">{f.recurring ? { daily: "Diária", weekly: "Semanal", biweekly: "Quinzenal", monthly: "Mensal" }[f.recurrence] : "Não"}</p></div>
                      </div>
                    </div>
                    {f.description && <div className="rounded-xl bg-muted/40 p-4 text-sm"><p className="mb-1 text-xs text-muted-foreground">Descrição</p>{f.description}</div>}
                    {f.notes && <div className="rounded-xl bg-muted/40 p-4 text-sm"><p className="mb-1 text-xs text-muted-foreground">Observações</p>{f.notes}</div>}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {!done && (
          <div className="flex items-center justify-between gap-3 border-t bg-background px-5 py-3 sm:px-8">
            <div className="hidden sm:block text-sm text-muted-foreground">{type ? <>Duração estimada <b className="text-foreground">{fmtMin(type.minutes)}</b></> : cat.description}</div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button variant="outline" className="flex-1 sm:flex-none" disabled={step === 1} onClick={() => setStep((s) => s - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Voltar</Button>
              {step < steps.length
                ? <Button className="flex-1 sm:flex-none" onClick={next}>Continuar<ChevronRight className="ml-1 h-4 w-4" /></Button>
                : (
                  <Button className="flex-1 sm:flex-none" onClick={() => void submit()} disabled={submitting}>
                    {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />}
                    {submitting ? "Criando…" : "Criar tarefa"}
                  </Button>
                )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
