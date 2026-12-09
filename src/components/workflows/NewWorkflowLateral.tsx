import { useMemo, useRef, useState, useEffect } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  GitBranch, Zap, Play, ArrowRight, ArrowLeft, ArrowUp, ArrowDown, CheckCircle2, Sparkles, Check,
  PlusCircle, X, Search, LayoutTemplate, Settings2, Clock, Filter, Trash2, FlaskConical, Loader2, Moon, ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { api } from "@/lib/api";

export interface CreatedWorkflow {
  id?: string;
  name: string;
  description: string;
  trigger: string;
  triggerName: string;
  actions: string[];
  active: boolean;
}

export interface EditableWorkflow {
  id: string | number;
  name?: string;
  description?: string | null;
  status?: string;
  trigger?: string | null;
  actions?: string[];
  settings?: Record<string, any> | null;
}

interface NewWorkflowLateralProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggers: any[];
  actions: any[];
  /** Quando informado, o sheet abre em modo edição */
  workflow?: EditableWorkflow | null;
  onCreated?: (wf: CreatedWorkflow) => void;
  onUpdated?: (wf: CreatedWorkflow) => void;
}

const steps = [
  { id: 1, title: "Modelo", desc: "Comece do zero ou de um modelo", icon: LayoutTemplate },
  { id: 2, title: "Informações", desc: "Nome, descrição e prioridade", icon: GitBranch },
  { id: 3, title: "Gatilho", desc: "O que inicia o fluxo", icon: Zap },
  { id: 4, title: "Ações", desc: "Sequência de passos", icon: Play },
  { id: 5, title: "Regras", desc: "Condições e horários", icon: Settings2 },
  { id: 6, title: "Revisão & Teste", desc: "Validar e ativar", icon: CheckCircle2 },
];

/** Modelos de atalho — só aparecem se o gatilho/ações existirem em workflow_triggers / workflow_actions */
export const templateBlueprints = [
  { id: "welcome", name: "Pré-chegada completa", desc: "Confirmação, lembrete 24h antes e instruções de acesso", trigger: "new_reservation", actions: ["send_email", "delay", "send_whatsapp"] },
  { id: "review", name: "Pedido de avaliação", desc: "2 dias após o check-out pede avaliação e dá pontos", trigger: "checkout", actions: ["delay", "send_email", "add_points"] },
  { id: "housekeeping", name: "Governança no check-out", desc: "Cria tarefa de limpeza e avisa a equipe", trigger: "checkout", actions: ["create_task", "assign_team", "push_notification"] },
  { id: "birthday", name: "Aniversário do hóspede", desc: "Parabeniza o hóspede no aniversário", trigger: "birthday", actions: ["send_whatsapp", "send_email"] },
  { id: "payment", name: "Pagamento recebido", desc: "Notifica a equipe ao receber pagamento", trigger: "payment_received", actions: ["send_email", "push_notification"] },
  { id: "recovery", name: "Recuperar cancelamento", desc: "Contata o hóspede após cancelamento", trigger: "reservation_cancelled", actions: ["delay", "send_email"] },
  { id: "occupancy", name: "Alerta de baixa ocupação", desc: "Avisa a gestão quando a ocupação cai", trigger: "low_occupancy", actions: ["send_email", "push_notification"] },
  { id: "maintenance", name: "Manutenção urgente", desc: "Cria tarefa e notifica a equipe", trigger: "maintenance_request", actions: ["create_task", "push_notification"] },
  { id: "vip_arrival", name: "Chegada VIP", desc: "Avisa recepção e governança antes do check-in", trigger: "new_reservation", actions: ["delay", "push_notification", "create_task"] },
  { id: "new_guest", name: "Boas-vindas novo hóspede", desc: "E-mail e pontos ao cadastrar hóspede", trigger: "new_guest", actions: ["send_email", "add_points"] },
];

const conditionFields = [
  { id: "channel", label: "Canal da reserva" },
  { id: "room_type", label: "Tipo de quarto" },
  { id: "total_amount", label: "Valor da reserva" },
  { id: "nights", label: "Nº de noites" },
  { id: "guest_type", label: "Tipo de hóspede / VIP" },
  { id: "nationality", label: "Nacionalidade" },
] as const;

const operators = [
  { id: "eq", label: "é igual a" },
  { id: "ne", label: "é diferente de" },
  { id: "gt", label: "maior que" },
  { id: "lt", label: "menor que" },
  { id: "contains", label: "contém" },
] as const;

type Cond = { field: string; op: string; value: string };

const initial = () => ({
  name: "", description: "", priority: "normal" as "baixa" | "normal" | "alta",
  trigger: null as string | null, actions: [] as string[], delays: {} as Record<string, number>,
  conditions: [] as Cond[], quietHours: true, quietFrom: "22:00", quietTo: "08:00",
  oncePerGuest: false, retry: true, retries: 3, notifyOnFail: true, active: true,
});

export function resolveTriggerId(list: any[], key: string) {
  const found = list.find(
    (t) =>
      t.id === key ||
      t.triggerType === key ||
      t.trigger_type === key ||
      t.trigger_id === key,
  );
  return found?.id || null;
}

export function resolveActionId(list: any[], key: string) {
  const found = list.find(
    (a) =>
      a.id === key ||
      a.actionType === key ||
      a.action_type === key ||
      a.action_id === key,
  );
  return found?.id || null;
}

export function isDelayAction(action: any, id: string) {
  if (!action && id === "delay") return true;
  const type = String(action?.actionType || action?.action_type || action?.id || id).toLowerCase();
  return type === "delay" || type.includes("delay") || type.includes("aguardar");
}

export function buildEngineFilters(conditions: Cond[]) {
  const filters: Record<string, string[]> = {};
  for (const c of conditions) {
    if (!c.field || !c.value.trim()) continue;
    if (c.op !== "eq" && c.op !== "contains") continue;
    if (!filters[c.field]) filters[c.field] = [];
    filters[c.field].push(c.value.trim());
  }
  return filters;
}

export function NewWorkflowLateral({ open, onOpenChange, triggers, actions, workflow, onCreated, onUpdated }: NewWorkflowLateralProps) {
  const isEdit = Boolean(workflow?.id);
  const [step, setStep] = useState(1);
  const [f, setF] = useState(initial);
  const [template, setTemplate] = useState<string | null>(null);
  const [triggerQ, setTriggerQ] = useState("");
  const [actionQ, setActionQ] = useState("");
  const [actionCat, setActionCat] = useState("Todas");
  const [testing, setTesting] = useState(false);
  const [testDone, setTestDone] = useState(0);
  const [testErrors, setTestErrors] = useState<string[]>([]);
  const [created, setCreated] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [step]);

  const trig = triggers.find((t) => t.id === f.trigger);
  const actById = (id: string) => actions.find((a) => a.id === id);
  const categories = useMemo(() => ["Todas", ...Array.from(new Set(actions.map((a) => a.category).filter(Boolean)))], [actions]);

  const availableTemplates = useMemo(() => {
    return templateBlueprints
      .map((t) => {
        const triggerId = resolveTriggerId(triggers, t.trigger);
        const actionIds = t.actions
          .map((a) => resolveActionId(actions, a))
          .filter(Boolean) as string[];
        if (!triggerId || actionIds.length === 0) return null;
        return { ...t, triggerId, actionIds };
      })
      .filter(Boolean) as Array<(typeof templateBlueprints)[number] & { triggerId: string; actionIds: string[] }>;
  }, [triggers, actions]);

  const set = <K extends keyof ReturnType<typeof initial>>(k: K, v: ReturnType<typeof initial>[K]) => setF((c) => ({ ...c, [k]: v }));

  const reset = () => {
    setStep(isEdit ? 2 : 1);
    setF(initial());
    setTemplate(null);
    setTestDone(0);
    setTestErrors([]);
    setTesting(false);
    setCreated(false);
    setCreatedId(null);
    setCreating(false);
    setLoadingEdit(false);
    setTriggerQ("");
    setActionQ("");
    setActionCat("Todas");
  };
  const close = (o: boolean) => { if (!o) { reset(); onOpenChange(false); } };

  /** Carrega workflow existente do banco ao abrir em modo edição */
  useEffect(() => {
    if (!open || !workflow?.id) return;
    let cancelled = false;
    (async () => {
      setLoadingEdit(true);
      setCreated(false);
      setCreatedId(String(workflow.id));
      setStep(2);
      try {
        const res = await api.getWorkflowById(workflow.id);
        if (cancelled) return;
        if (!res.success || !res.data) {
          // fallback com dados da lista
          const settings = workflow.settings || {};
          setF({
            ...initial(),
            name: workflow.name || "",
            description: workflow.description || "",
            priority: (settings.priority as any) || "normal",
            trigger: workflow.trigger || null,
            actions: workflow.actions || [],
            conditions: Array.isArray(settings.conditions) ? settings.conditions : [],
            quietHours: settings.quietHours ?? true,
            quietFrom: settings.quietFrom || "22:00",
            quietTo: settings.quietTo || "08:00",
            oncePerGuest: !!settings.oncePerGuest,
            notifyOnFail: settings.notifyOnFail ?? true,
            retry: true,
            retries: 3,
            active: workflow.status !== "paused",
          });
          setTemplate(settings.templateId || null);
          return;
        }

        const data = res.data as any;
        const settings = data.settings || {};
        const delayActionId = resolveActionId(actions, "delay");
        const sequenced: string[] = [];
        let delayHours = 1;
        const sortedSteps = [...(data.steps || [])].sort(
          (a: any, b: any) => Number(a.stepOrder ?? 0) - Number(b.stepOrder ?? 0),
        );
        for (const s of sortedSteps) {
          if (s.type === "trigger") continue;
          if (s.type === "delay") {
            if (delayActionId) sequenced.push(delayActionId);
            const hours = Number(s.config?.hours) || Math.max(1, Math.round(Number(s.delaySeconds || 3600) / 3600));
            delayHours = hours;
          } else if (s.actionId) {
            sequenced.push(String(s.actionId));
          }
        }
        if (sequenced.length === 0 && Array.isArray(data.actions)) {
          sequenced.push(...data.actions.map(String));
        }

        setF({
          ...initial(),
          name: data.name || workflow.name || "",
          description: data.description || workflow.description || "",
          priority: (settings.priority as any) || "normal",
          trigger: data.trigger || workflow.trigger || null,
          actions: sequenced,
          delays: sequenced.some((id) => isDelayAction(actById(id), id)) ? { delay: delayHours } : {},
          conditions: Array.isArray(settings.conditions) ? settings.conditions : [],
          quietHours: settings.quietHours ?? true,
          quietFrom: settings.quietFrom || "22:00",
          quietTo: settings.quietTo || "08:00",
          oncePerGuest: !!settings.oncePerGuest,
          notifyOnFail: settings.notifyOnFail ?? true,
          retry: true,
          retries: 3,
          active: (data.status || workflow.status) !== "paused",
        });
        setTemplate(settings.templateId || null);
      } catch (e) {
        console.error(e);
        toast.error("Não foi possível carregar o workflow para edição");
      } finally {
        if (!cancelled) setLoadingEdit(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workflow?.id]);

  const applyTemplate = (id: string | null) => {
    setTemplate(id);
    const t = availableTemplates.find((x) => x.id === id);
    if (!t) { setF(initial()); return; }
    const delayAction = t.actionIds.find((aid) => isDelayAction(actById(aid), aid));
    setF({
      ...initial(),
      name: t.name,
      description: t.desc,
      trigger: t.triggerId,
      actions: t.actionIds,
      delays: delayAction ? { delay: 24 } : {},
    });
  };

  const toggleAction = (id: string) => set("actions", f.actions.includes(id) ? f.actions.filter((a) => a !== id) : [...f.actions, id]);
  const move = (i: number, d: number) => { const a = [...f.actions]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set("actions", a); };

  const canGo = (s: number) => s === 2 ? f.name.trim().length > 0 : s === 3 ? !!f.trigger : s === 4 ? f.actions.length > 0 : true;
  const maxReach = steps.find((s) => !canGo(s.id))?.id ?? 6;
  const next = () => {
    if (!canGo(step)) return toast.error(step === 2 ? "Dê um nome ao workflow." : step === 3 ? "Escolha um gatilho." : "Escolha ao menos uma ação.");
    setStep((s) => Math.min(s + 1, 6));
  };

  /** Valida gatilho/ações contra os registros reais carregados do banco; se já criou, executa no backend. */
  const runTest = async () => {
    setTesting(true);
    setTestDone(0);
    setTestErrors([]);

    const checks: { ok: boolean; label: string }[] = [];
    const triggerOk = !!triggers.find((t) => t.id === f.trigger);
    checks.push({ ok: triggerOk, label: trig?.name || "Gatilho" });
    for (const id of f.actions) {
      const a = actById(id);
      checks.push({ ok: !!a, label: a?.name || `Ação ${id}` });
    }

    for (let i = 0; i < checks.length; i++) {
      await new Promise((r) => setTimeout(r, 200));
      setTestDone(i + 1);
    }

    const errors = checks.filter((c) => !c.ok).map((c) => `${c.label} não existe no banco`);
    setTestErrors(errors);

    if (errors.length > 0) {
      setTesting(false);
      toast.error("Validação falhou", { description: errors[0] });
      return;
    }

    if (createdId) {
      try {
        const res = await api.executeWorkflow(createdId);
        if (!res.success) {
          toast.error(res.error?.message || "Falha ao executar no servidor");
          setTesting(false);
          return;
        }
        toast.success("Execução registrada no banco", {
          description: (res.data as any)?.message || "Workflow testado via API",
        });
      } catch (e) {
        toast.error("Erro ao executar workflow no servidor");
      }
    } else {
      toast.success("Configuração válida", {
        description: "Gatilho e ações conferem com workflow_triggers / workflow_actions",
      });
    }
    setTesting(false);
  };

  const buildPayload = () => {
    const filters = buildEngineFilters(f.conditions);
    const settings = {
      priority: f.priority,
      conditions: f.conditions,
      filters,
      quietHours: f.quietHours,
      quietFrom: f.quietFrom,
      quietTo: f.quietTo,
      oncePerGuest: f.oncePerGuest,
      notifyOnFail: f.notifyOnFail,
      templateId: template,
    };
    const apiSteps = [
      {
        stepType: "trigger" as const,
        triggerId: f.trigger,
        config: { filters, conditions: f.conditions, settings },
      },
      ...f.actions.map((actionId) => {
        const action = actById(actionId);
        const delay = isDelayAction(action, actionId);
        return {
          stepType: delay ? ("delay" as const) : ("action" as const),
          actionId: delay ? null : actionId,
          delaySeconds: delay ? Math.max(1, Number(f.delays.delay || 1)) * 3600 : 0,
          retryCount: f.retry ? f.retries : 0,
          retryDelaySeconds: 60,
          config: delay ? { hours: f.delays.delay || 1 } : {},
        };
      }),
    ];
    return { settings, apiSteps };
  };

  const save = async () => {
    if (!f.trigger || f.actions.length === 0) {
      toast.error("Escolha um gatilho e ao menos uma ação.");
      return;
    }
    if (!triggers.some((t) => t.id === f.trigger)) {
      toast.error("Gatilho inválido — selecione um registro do banco.");
      return;
    }
    const missingActions = f.actions.filter((id) => !actById(id));
    if (missingActions.length) {
      toast.error("Uma ou mais ações não existem no banco.");
      return;
    }

    setCreating(true);
    try {
      const { settings, apiSteps } = buildPayload();
      const payload = {
        name: f.name.trim(),
        description: f.description.trim() || undefined,
        isActive: f.active,
        is_active: f.active,
        status: (f.active ? "active" : "paused") as "active" | "paused",
        settings,
        steps: apiSteps,
      };

      const res = isEdit && workflow?.id
        ? await api.updateWorkflow(workflow.id, payload)
        : await api.createWorkflow(payload);

      if (!res.success) {
        toast.error(res.error?.message || (isEdit ? "Não foi possível salvar o workflow." : "Não foi possível criar o workflow."));
        return;
      }

      const newId = String(
        (res.data as any)?.id || (res.data as any)?.workflow?.id || workflow?.id || "",
      );
      setCreatedId(newId || null);
      const result: CreatedWorkflow = {
        id: newId || undefined,
        name: f.name,
        description: f.description,
        trigger: f.trigger!,
        triggerName: trig?.name ?? "",
        actions: f.actions,
        active: f.active,
      };
      if (isEdit) onUpdated?.(result);
      else onCreated?.(result);
      setCreated(true);
      toast.success(isEdit ? `Workflow "${f.name}" atualizado` : `Workflow "${f.name}" criado`);
    } catch (e) {
      console.error(e);
      toast.error(isEdit ? "Erro ao salvar workflow." : "Erro ao criar workflow.");
    } finally {
      setCreating(false);
    }
  };

  const progress = created ? 100 : Math.round(((step - 1) / steps.length) * 100);
  const TrigIcon = trig?.icon || Zap;

  const Flow = ({ dark }: { dark?: boolean }) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium", dark ? "bg-amber-500/20 text-amber-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-400")}>
        <TrigIcon className="h-3.5 w-3.5" />{trig?.name ?? "Gatilho"}
      </span>
      {f.conditions.length > 0 && <><ArrowRight className="h-3.5 w-3.5 opacity-50" /><span className={cn("inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs", dark ? "bg-purple-500/20 text-purple-300" : "bg-purple-500/10 text-purple-700")}><Filter className="h-3.5 w-3.5" />{f.conditions.length} condição(ões)</span></>}
      {f.actions.map((id) => { const a = actById(id); if (!a) return null; return (
        <span key={id} className="contents"><ArrowRight className="h-3.5 w-3.5 opacity-50" />
          <span className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium", dark ? "bg-blue-500/20 text-blue-300" : "bg-blue-500/10 text-blue-700 dark:text-blue-400")}>
            <a.icon className="h-3.5 w-3.5" />{a.name}{isDelayAction(a, id) && ` (${f.delays.delay ?? 1}h)`}
          </span></span>); })}
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="right" className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden [&>button]:hidden">
        <SheetTitle className="sr-only">{isEdit ? "Editar Workflow" : "Criar Novo Workflow"}</SheetTitle>
        <SheetDescription className="sr-only">Configure seu fluxo de automação em etapas</SheetDescription>

        <div className="relative bg-gradient-to-br from-zinc-950 via-zinc-900 to-emerald-950 px-5 py-4 sm:px-6 sm:py-5 text-white">
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20"><Sparkles className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold">{isEdit ? "Editar Workflow" : "Criar Novo Workflow"}</h2>
                <p className="text-xs sm:text-sm text-white/60">
                  {loadingEdit
                    ? "Carregando do banco…"
                    : created
                      ? (isEdit ? "Workflow atualizado" : "Workflow criado")
                      : `Etapa ${step} de ${steps.length} · ${steps[step - 1].title}`}
                </p>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={() => close(false)}><X className="h-5 w-5" /></Button>
          </div>
          <div className="relative mt-4 flex items-center gap-3">
            <Progress value={progress} className="h-1.5 bg-white/10 [&>div]:bg-emerald-400" />
            <span className="text-xs font-semibold tabular-nums">{progress}%</span>
          </div>
          {!created && (
            <div className="relative mt-4 -mx-1 flex gap-2 overflow-x-auto pb-1 md:hidden">
              {steps.map((s) => (
                <button key={s.id} disabled={s.id > maxReach} onClick={() => setStep(s.id)}
                  className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1", step === s.id ? "bg-white text-zinc-900 ring-white" : s.id < step ? "bg-emerald-500/20 text-emerald-300 ring-emerald-500/30" : "text-white/60 ring-white/15 disabled:opacity-40")}>
                  {s.id}. {s.title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-1 min-h-0">
          {!created && (
            <aside className="hidden md:flex w-64 shrink-0 flex-col border-r bg-zinc-950 text-white">
              <nav className="flex-1 space-y-1 p-4">
                {steps.map((s) => {
                  const done = s.id < step; const cur = s.id === step;
                  return (
                    <button key={s.id} disabled={s.id > maxReach} onClick={() => setStep(s.id)}
                      className={cn("flex w-full items-start gap-3 rounded-xl p-3 text-left transition", cur ? "bg-white/10 ring-1 ring-white/15" : "hover:bg-white/5 disabled:opacity-40 disabled:hover:bg-transparent")}>
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", done ? "bg-emerald-500 text-white" : cur ? "bg-white text-zinc-900" : "bg-white/10 text-white/60")}>
                        {done ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                      </span>
                      <span><span className="block text-sm font-medium">{s.title}</span><span className="block text-xs text-white/50">{s.desc}</span></span>
                    </button>
                  );
                })}
              </nav>
              <div className="m-4 space-y-2 rounded-xl bg-white/5 p-4 text-xs ring-1 ring-white/10">
                <p className="font-semibold uppercase tracking-wider text-white/50">Resumo</p>
                <div className="flex justify-between"><span className="text-white/60">Nome</span><span className="truncate pl-2 font-medium">{f.name || "—"}</span></div>
                <div className="flex justify-between"><span className="text-white/60">Gatilho</span><span className="truncate pl-2">{trig?.name ?? "—"}</span></div>
                <div className="flex justify-between"><span className="text-white/60">Ações</span><span>{f.actions.length}</span></div>
                <div className="flex justify-between"><span className="text-white/60">Condições</span><span>{f.conditions.length}</span></div>
                <div className="flex justify-between"><span className="text-white/60">Prioridade</span><span className="capitalize">{f.priority}</span></div>
              </div>
            </aside>
          )}

          <div ref={contentRef} className="flex-1 overflow-y-auto p-5 sm:p-8">
            {loadingEdit ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-sm">Carregando workflow…</p>
              </div>
            ) : created ? (
              <div className="mx-auto max-w-lg py-10 text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15"><CheckCircle2 className="h-9 w-9 text-emerald-500" /></div>
                <div>
                  <h3 className="text-2xl font-bold">{isEdit ? "Workflow atualizado!" : "Workflow criado!"}</h3>
                  <p className="text-muted-foreground mt-1">"{f.name}" {f.active ? "está ativo" : "está pausado"}.</p>
                </div>
                <div className="rounded-xl border p-4 text-left"><Flow /></div>
                <div className="flex gap-3">
                  {!isEdit && <Button variant="outline" className="flex-1" onClick={reset}>Criar outro</Button>}
                  <Button className="flex-1" onClick={() => close(false)}>Concluir</Button>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-6">
                <div>
                  <h3 className="text-xl font-semibold">{steps[step - 1].title}</h3>
                  <p className="text-sm text-muted-foreground">{steps[step - 1].desc}</p>
                </div>

                {step === 1 && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button onClick={() => applyTemplate(null)} className={cn("rounded-xl border-2 border-dashed p-4 text-left transition hover:shadow-md", template === null ? "border-emerald-500 bg-emerald-500/5" : "border-border")}>
                      <PlusCircle className="h-5 w-5 text-emerald-600" />
                      <p className="mt-2 font-medium">Começar do zero</p>
                      <p className="text-sm text-muted-foreground">Monte o fluxo com gatilhos e ações do banco</p>
                    </button>
                    {availableTemplates.length === 0 && (
                      <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground sm:col-span-1">
                        Nenhum modelo disponível — cadastre gatilhos/ações em <code>workflow_triggers</code> / <code>workflow_actions</code>.
                      </div>
                    )}
                    {availableTemplates.map((t) => {
                      const tr = triggers.find((x) => x.id === t.triggerId);
                      return (
                        <button key={t.id} onClick={() => applyTemplate(t.id)} className={cn("relative rounded-xl border-2 p-4 text-left transition hover:shadow-md", template === t.id ? "border-emerald-500 bg-emerald-500/5" : "border-border hover:border-emerald-500/40")}>
                          {template === t.id && <span className="absolute right-3 top-3 rounded-full bg-emerald-500 p-1"><Check className="h-3 w-3 text-white" /></span>}
                          <Badge variant="outline" className="text-[10px]">{tr?.name || t.trigger}</Badge>
                          <p className="mt-2 font-medium">{t.name}</p>
                          <p className="text-sm text-muted-foreground">{t.desc}</p>
                          <p className="mt-2 text-xs text-muted-foreground">{t.actionIds.length} ações do banco</p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-5">
                    <div className="space-y-2"><Label>Nome do Workflow *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex: Boas-vindas Novo Hóspede" className="h-12 text-base" /></div>
                    <div className="space-y-2"><Label>Descrição</Label><Textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={4} className="resize-none" placeholder="Descreva o que este workflow faz e quando deve ser executado..." /></div>
                    <div className="space-y-2"><Label>Prioridade de execução</Label>
                      <div className="grid grid-cols-3 gap-2">
                        {(["baixa", "normal", "alta"] as const).map((p) => (
                          <button key={p} onClick={() => set("priority", p)} className={cn("rounded-lg border-2 py-2.5 text-sm font-medium capitalize", f.priority === p ? "border-emerald-500 bg-emerald-500/5" : "border-border")}>{p}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input value={triggerQ} onChange={(e) => setTriggerQ(e.target.value)} placeholder="Buscar gatilho do banco..." className="pl-9" />
                    </div>
                    {triggers.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                        Nenhum gatilho ativo em <code>workflow_triggers</code>.
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {triggers.filter((t) => `${t.name} ${t.description} ${t.category}`.toLowerCase().includes(triggerQ.toLowerCase())).map((t) => {
                          const sel = f.trigger === t.id; const Icon = t.icon || Zap;
                          return (
                            <button key={t.id} onClick={() => set("trigger", t.id)} className={cn("relative flex items-start gap-3 rounded-xl border-2 p-4 text-left transition hover:shadow-md", sel ? "border-amber-500 bg-amber-500/5" : "border-border hover:border-amber-500/40")}>
                              {sel && <span className="absolute right-3 top-3 rounded-full bg-amber-500 p-1"><Check className="h-3 w-3 text-white" /></span>}
                              <span className={cn("rounded-xl p-2.5", sel ? "bg-amber-500/20 text-amber-600" : "bg-muted text-muted-foreground")}><Icon className="h-5 w-5" /></span>
                              <span className="flex-1"><span className="block font-medium">{t.name}</span><span className="block text-sm text-muted-foreground">{t.description}</span>
                                <span className="mt-2 flex gap-1"><Badge variant="outline" className="text-xs">{t.category}</Badge></span></span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {step === 4 && (
                  <div className="grid gap-6 lg:grid-cols-5">
                    <div className="space-y-3 lg:col-span-3">
                      <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={actionQ} onChange={(e) => setActionQ(e.target.value)} placeholder="Buscar ação..." className="pl-9" /></div>
                      <div className="flex flex-wrap gap-1.5">
                        {categories.map((c) => <button key={c} onClick={() => setActionCat(c)} className={cn("rounded-full px-3 py-1 text-xs font-medium ring-1", actionCat === c ? "bg-blue-600 text-white ring-blue-600" : "ring-border text-muted-foreground hover:bg-muted")}>{c}</button>)}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {actions.filter((a) => (actionCat === "Todas" || a.category === actionCat) && `${a.name} ${a.description}`.toLowerCase().includes(actionQ.toLowerCase())).map((a) => {
                          const sel = f.actions.includes(a.id);
                          return (
                            <button key={a.id} onClick={() => toggleAction(a.id)} className={cn("relative flex items-start gap-2.5 rounded-xl border-2 p-3 text-left transition", sel ? "border-blue-500 bg-blue-500/5" : "border-border hover:border-blue-500/40")}>
                              <span className={cn("rounded-lg p-2", sel ? "bg-blue-500/20 text-blue-600" : "bg-muted text-muted-foreground")}><a.icon className="h-4 w-4" /></span>
                              <span className="flex-1 pr-4"><span className="block text-sm font-medium">{a.name}</span><span className="block text-xs text-muted-foreground">{a.description}</span></span>
                              {sel && <span className="absolute right-2 top-2 rounded-full bg-blue-500 p-0.5"><Check className="h-3 w-3 text-white" /></span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="lg:col-span-2">
                      <div className="sticky top-0 rounded-xl border bg-muted/30 p-4">
                        <p className="mb-3 text-sm font-semibold">Sequência ({f.actions.length})</p>
                        {f.actions.length === 0 ? <p className="text-sm text-muted-foreground">Selecione ações ao lado. Você poderá mudar a ordem aqui.</p> : (
                          <ol className="space-y-2">
                            {f.actions.map((id, i) => { const a = actById(id); if (!a) return null; return (
                              <li key={id} className="rounded-lg border bg-card p-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                                  <span className="flex-1 truncate text-sm font-medium">{a.name}</span>
                                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
                                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(i, 1)} disabled={i === f.actions.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
                                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => toggleAction(id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                                </div>
                                {isDelayAction(a, id) && (
                                  <div className="mt-2 flex items-center gap-2 pl-8 text-xs"><Clock className="h-3.5 w-3.5 text-muted-foreground" />Aguardar
                                    <Input type="number" min={1} value={f.delays.delay ?? 1} onChange={(e) => set("delays", { ...f.delays, delay: Number(e.target.value) || 1 })} className="h-7 w-16 text-xs" />horas</div>
                                )}
                              </li>); })}
                          </ol>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {step === 5 && (
                  <div className="space-y-5">
                    <div className="rounded-xl border p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div><p className="font-medium flex items-center gap-2"><Filter className="h-4 w-4 text-purple-500" />Condições</p><p className="text-xs text-muted-foreground">Só executa quando todas forem verdadeiras</p></div>
                        <Button size="sm" variant="outline" onClick={() => set("conditions", [...f.conditions, { field: conditionFields[0].id, op: operators[0].id, value: "" }])}><PlusCircle className="mr-1 h-4 w-4" />Adicionar</Button>
                      </div>
                      {f.conditions.length === 0 && <p className="text-sm text-muted-foreground">Sem condições: executa sempre que o gatilho ocorrer.</p>}
                      {f.conditions.map((c, i) => {
                        const upd = (p: Partial<Cond>) => set("conditions", f.conditions.map((x, j) => (j === i ? { ...x, ...p } : x)));
                        return (
                          <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            {i > 0 && <Badge variant="secondary" className="w-fit">E</Badge>}
                            <select value={c.field} onChange={(e) => upd({ field: e.target.value })} className="h-9 rounded-md border bg-background px-2 text-sm">
                              {conditionFields.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                            <select value={c.op} onChange={(e) => upd({ op: e.target.value })} className="h-9 rounded-md border bg-background px-2 text-sm">
                              {operators.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                            <Input value={c.value} onChange={(e) => upd({ value: e.target.value })} placeholder="Valor" className="h-9 flex-1" />
                            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => set("conditions", f.conditions.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="rounded-xl border p-4 space-y-3">
                      <div className="flex items-center justify-between"><div><p className="font-medium flex items-center gap-2"><Moon className="h-4 w-4 text-indigo-500" />Horário de silêncio</p><p className="text-xs text-muted-foreground">Mensagens ao hóspede ficam para depois desse horário</p></div><Switch checked={f.quietHours} onCheckedChange={(v) => set("quietHours", v)} /></div>
                      {f.quietHours && <div className="flex items-center gap-2 text-sm">Das <Input type="time" value={f.quietFrom} onChange={(e) => set("quietFrom", e.target.value)} className="h-9 w-28" /> às <Input type="time" value={f.quietTo} onChange={(e) => set("quietTo", e.target.value)} className="h-9 w-28" /></div>}
                    </div>
                    <div className="rounded-xl border p-4 space-y-4">
                      <p className="font-medium flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" />Segurança da execução</p>
                      <div className="flex items-center justify-between"><span className="text-sm">Executar só uma vez por hóspede</span><Switch checked={f.oncePerGuest} onCheckedChange={(v) => set("oncePerGuest", v)} /></div>
                      <div className="flex items-center justify-between gap-3"><span className="text-sm">Tentar de novo se falhar</span><div className="flex items-center gap-2">{f.retry && <Input type="number" min={1} max={10} value={f.retries} onChange={(e) => set("retries", Number(e.target.value) || 1)} className="h-8 w-16" />}<Switch checked={f.retry} onCheckedChange={(v) => set("retry", v)} /></div></div>
                      <div className="flex items-center justify-between"><span className="text-sm">Avisar a equipe quando falhar</span><Switch checked={f.notifyOnFail} onCheckedChange={(v) => set("notifyOnFail", v)} /></div>
                    </div>
                  </div>
                )}

                {step === 6 && (
                  <div className="space-y-5">
                    <div className="rounded-2xl bg-gradient-to-br from-zinc-950 to-zinc-800 p-6 text-white space-y-4">
                      <div><p className="text-xs uppercase tracking-wider text-white/50">Workflow</p><h4 className="text-xl font-bold">{f.name}</h4>{f.description && <p className="text-sm text-white/60">{f.description}</p>}</div>
                      <Flow dark />
                      <div className="flex flex-wrap gap-2 text-xs">
                        <Badge variant="outline" className="border-white/20 text-white capitalize">Prioridade {f.priority}</Badge>
                        {f.quietHours && <Badge variant="outline" className="border-white/20 text-white">Silêncio {f.quietFrom}–{f.quietTo}</Badge>}
                        {f.oncePerGuest && <Badge variant="outline" className="border-white/20 text-white">1x por hóspede</Badge>}
                        {f.retry && <Badge variant="outline" className="border-white/20 text-white">{f.retries} tentativas</Badge>}
                      </div>
                    </div>
                    <div className="rounded-xl border p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium flex items-center gap-2"><FlaskConical className="h-4 w-4 text-blue-500" />Validar no banco</p>
                          <p className="text-xs text-muted-foreground">
                            {createdId
                              ? "Confere IDs e executa o workflow via API (grava em workflow_executions)"
                              : "Confere se gatilho e ações existem em workflow_triggers / workflow_actions"}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => void runTest()} disabled={testing}>
                          {testing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
                          {createdId ? "Executar teste" : "Validar"}
                        </Button>
                      </div>
                      {(testing || testDone > 0) && (
                        <ol className="space-y-1.5 text-sm">
                          {[trig?.name ?? "Gatilho", ...f.actions.map((id) => actById(id)?.name || id)].map((n, i) => (
                            <li key={i} className="flex items-center gap-2">
                              {i < testDone ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : i === testDone && testing ? <Loader2 className="h-4 w-4 animate-spin text-blue-500" /> : <span className="h-4 w-4 rounded-full border" />}
                              <span className={cn(i < testDone ? "" : "text-muted-foreground")}>{n}</span>
                            </li>
                          ))}
                        </ol>
                      )}
                      {testErrors.length > 0 && (
                        <ul className="text-xs text-destructive space-y-1">
                          {testErrors.map((e) => <li key={e}>{e}</li>)}
                        </ul>
                      )}
                    </div>
                    <div className="flex items-center justify-between rounded-xl border p-4">
                      <div><p className="font-medium">Ativar imediatamente</p><p className="text-xs text-muted-foreground">O workflow começa a rodar assim que for criado</p></div>
                      <Switch checked={f.active} onCheckedChange={(v) => set("active", v)} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {!created && !loadingEdit && (
          <div className="flex items-center justify-between gap-3 border-t bg-background px-5 py-3 sm:px-6">
            <Button variant="outline" onClick={() => (step === 1 ? close(false) : setStep(step - 1))}>
              <ArrowLeft className="mr-1 h-4 w-4" />{step === 1 ? "Cancelar" : "Voltar"}
            </Button>
            {step < 6 ? (
              <Button onClick={next} className="bg-emerald-600 hover:bg-emerald-700">Continuar<ArrowRight className="ml-1 h-4 w-4" /></Button>
            ) : (
              <Button onClick={() => void save()} disabled={creating} className="bg-emerald-600 hover:bg-emerald-700">
                {creating ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1 h-4 w-4" />}
                {creating ? (isEdit ? "Salvando…" : "Criando…") : (isEdit ? "Salvar alterações" : "Criar Workflow")}
              </Button>
            )}
          </div>
        )}

      </SheetContent>
    </Sheet>
  );
}
