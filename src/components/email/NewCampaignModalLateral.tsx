import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  Mail, Percent, FileText, CheckCircle2, Heart, Bell, Star, Users, Calendar as CalendarIcon, ShoppingCart, Gift,
  Layout, Settings, Palette, Target, Clock, Eye, X, Check, ChevronLeft, ChevronRight, Sparkles, Send, Monitor,
  Smartphone, AlertTriangle, FlaskConical, MousePointerClick, Zap, Globe, Ban, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

export interface CreatedCampaign {
  id: number; name: string; status: "active" | "scheduled"; type: string; sent: number; opened: number; clicked: number;
  openRate: number; clickRate: number; scheduledDate: string; subject: string;
}

interface NewCampaignModalLateralProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (c: CreatedCampaign) => void;
  onSuccess?: () => void;
}

type SegmentOption = { id: string; name: string; count: number; icon: typeof Users };
type TemplateOption = { id: string; name: string; category: string; accent: string; cta: string; content?: string };

const campaignTypes = [
  { id: "promotional", name: "Promocional", icon: Percent, color: "from-purple-500 to-pink-500", description: "Ofertas e descontos especiais", openRate: 0.24 },
  { id: "newsletter", name: "Newsletter", icon: FileText, color: "from-blue-500 to-cyan-500", description: "Atualizações e novidades", openRate: 0.28 },
  { id: "transactional", name: "Transacional", icon: CheckCircle2, color: "from-green-500 to-emerald-500", description: "Confirmações e recibos", openRate: 0.6 },
  { id: "welcome", name: "Boas-vindas", icon: Heart, color: "from-rose-500 to-orange-500", description: "Série de onboarding", openRate: 0.5 },
  { id: "reengagement", name: "Reengajamento", icon: Bell, color: "from-amber-500 to-yellow-500", description: "Recuperar contatos inativos", openRate: 0.15 },
  { id: "event", name: "Evento", icon: Star, color: "from-indigo-500 to-purple-500", description: "Convites e lembretes", openRate: 0.32 },
];

const templateAccents = [
  "from-purple-600 to-pink-500",
  "from-blue-600 to-cyan-500",
  "from-rose-500 to-orange-400",
  "from-fuchsia-600 to-purple-500",
  "from-indigo-600 to-violet-500",
  "from-amber-500 to-yellow-400",
];

const segmentIcons = [Users, Star, CalendarIcon, ShoppingCart, Gift, Heart, Bell];

const aiSuggestions: Record<string, { subject: string; preheader: string }[]> = {
  promotional: [{ subject: "🎄 Últimas ofertas de Natal - Até 40% OFF!", preheader: "Aproveite descontos exclusivos em hospedagem" }, { subject: "{{nome}}, sua próxima viagem com 30% OFF", preheader: "Só até domingo, para reservas diretas" }],
  newsletter: [{ subject: "Novidades de dezembro no nosso hotel", preheader: "Eventos, cardápio novo e dicas da cidade" }],
  transactional: [{ subject: "Sua reserva está confirmada ✅", preheader: "Veja os detalhes da sua estadia" }],
  welcome: [{ subject: "Bem-vindo(a), {{nome}}! 👋", preheader: "Um presente para a sua primeira estadia" }],
  reengagement: [{ subject: "Sentimos sua falta, {{nome}}", preheader: "Volte com 15% de desconto" }],
  event: [{ subject: "Você está convidado: Noite VIP de Réveillon ✨", preheader: "Vagas limitadas para hóspedes" }],
};

const steps = [
  { id: 1, label: "Tipo", description: "Objetivo da campanha", icon: Layout },
  { id: 2, label: "Conteúdo", description: "Nome, assunto e remetente", icon: Settings },
  { id: 3, label: "Template", description: "Visual do email", icon: Palette },
  { id: 4, label: "Público", description: "Quem vai receber", icon: Target },
  { id: 5, label: "Envio", description: "Quando e como", icon: Clock },
  { id: 6, label: "Revisão", description: "Conferir e enviar", icon: Eye },
];

const SPAM_WORDS = ["grátis", "gratis", "urgente", "100%", "clique aqui", "!!!", "dinheiro"];
const ALL_SEGMENT_ID = "all";
const initial = () => ({
  type: "", name: "", subject: "", preheader: "", fromName: "Unistays", fromEmail: "noreply@unistays.com", replyTo: "",
  body: "Olá {{nome}},\n\nPreparamos condições especiais para a sua próxima estadia. Reserve direto e ganhe café da manhã incluso.",
  template: "", segments: [] as string[], excludeUnsub: true, excludeRecent: false,
  scheduleType: "now" as "now" | "later" | "smart", scheduleDate: "", scheduleTime: "09:00",
  enableAB: false, abSubject: "", abSplit: 20, trackOpens: true, trackClicks: true, utm: true,
});
const nf = (n: number) => n.toLocaleString("pt-BR");

export function NewCampaignModalLateral({ open, onOpenChange, onCreated, onSuccess }: NewCampaignModalLateralProps) {
  const [step, setStep] = useState(1);
  const [f, setF] = useState(initial);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [done, setDone] = useState<null | { id: string; scheduled: boolean }>(null);
  const [testEmail, setTestEmail] = useState("");
  const [segments, setSegments] = useState<SegmentOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const set = <K extends keyof ReturnType<typeof initial>>(k: K, v: ReturnType<typeof initial>[K]) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setF(initial());
    setStep(1);
    setDone(null);
    void loadMeta();
  }, [open]);
  useEffect(() => { ref.current?.scrollTo({ top: 0 }); }, [step]);

  const loadMeta = async () => {
    setLoadingMeta(true);
    try {
      const [segRes, tplRes] = await Promise.all([
        api.getEmailSegments(),
        api.getEmailTemplates(),
      ]);

      const apiSegments = segRes.success
        ? ((segRes.data?.segments || []) as any[]).map((s, i) => ({
            id: String(s.id),
            name: s.name || `Segmento ${s.id}`,
            count: Number(s.contactsCount ?? s.count ?? 0),
            icon: segmentIcons[i % segmentIcons.length],
          }))
        : [];

      setSegments([
        { id: ALL_SEGMENT_ID, name: "Todos os contatos (marketing)", count: apiSegments.reduce((a, s) => a + s.count, 0) || 0, icon: Users },
        ...apiSegments,
      ]);

      const apiTemplates = tplRes.success
        ? ((tplRes.data?.templates || []) as any[]).map((t, i) => ({
            id: String(t.id ?? t.uuid ?? i),
            name: t.name || `Template ${i + 1}`,
            category: String(t.category || t.type || t.categoryKey || "promotional").toLowerCase(),
            accent: templateAccents[i % templateAccents.length],
            cta: t.cta || "Reservar agora",
            content: t.html || t.content || t.body || "",
          }))
        : [];

      // Fallback visual se ainda não houver templates no banco
      setTemplates(
        apiTemplates.length > 0
          ? apiTemplates
          : campaignTypes.map((t, i) => ({
              id: `fallback-${t.id}`,
              name: `${t.name} padrão`,
              category: t.id,
              accent: templateAccents[i % templateAccents.length],
              cta: "Reservar agora",
              content: "",
            })),
      );
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar segmentos e templates");
    } finally {
      setLoadingMeta(false);
    }
  };

  const type = campaignTypes.find((t) => t.id === f.type);
  const tpl = templates.find((t) => t.id === f.template);
  const audienceRaw = useMemo(() => {
    if (f.segments.includes(ALL_SEGMENT_ID)) {
      return segments.find((s) => s.id === ALL_SEGMENT_ID)?.count
        || segments.filter((s) => s.id !== ALL_SEGMENT_ID).reduce((a, s) => a + s.count, 0);
    }
    return segments.filter((s) => f.segments.includes(s.id)).reduce((a, s) => a + s.count, 0);
  }, [f.segments, segments]);
  const audience = Math.round(audienceRaw * (f.excludeUnsub ? 0.96 : 1) * (f.excludeRecent ? 0.85 : 1));
  const estOpens = Math.round(audience * (type?.openRate ?? 0.25));
  const spamHits = SPAM_WORDS.filter((w) => `${f.subject} ${f.body}`.toLowerCase().includes(w));
  const subjectScore = Math.max(0, Math.min(100, 100 - Math.abs(f.subject.length - 45) * 1.5 - spamHits.length * 15 + (f.subject.includes("{{nome}}") ? 10 : 0)));
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => Number(b.category === f.type) - Number(a.category === f.type)),
    [f.type, templates],
  );
  const preview = (s: string) => s.replace(/\{\{nome\}\}/g, "Mariana").replace(/\{\{firstName\}\}/g, "Mariana");

  const validate = (s: number) => {
    if (s === 1 && !f.type) return "Escolha o tipo de campanha";
    if (s === 2 && !f.name.trim()) return "Informe o nome da campanha";
    if (s === 2 && !f.subject.trim()) return "Informe o assunto";
    if (s === 2 && f.enableAB && !f.abSubject.trim()) return "Informe o assunto B do teste A/B";
    if (s === 3 && !f.template) return "Escolha um template";
    if (s === 4 && f.segments.length === 0) return "Escolha pelo menos um público";
    if (s === 5 && f.scheduleType === "later" && !f.scheduleDate) return "Informe a data do envio";
    return "";
  };
  const goTo = (t: number) => { for (let s = 1; s < t; s++) { const e = validate(s); if (e) { toast.error(e); setStep(s); return; } } setStep(t); };
  const next = () => { const e = validate(step); if (e) return toast.error(e); setStep((s) => s + 1); };

  const pickType = (id: string) => {
    const match = templates.find((t) => t.category === id || t.category.includes(id));
    setF((p) => ({ ...p, type: id, template: p.template || match?.id || "" }));
  };
  const generateAI = () => {
    const list = aiSuggestions[f.type] ?? aiSuggestions.promotional;
    const pick = list[Math.floor(Math.random() * list.length)];
    setF((p) => ({ ...p, subject: pick.subject, preheader: pick.preheader, name: p.name || `${type?.name ?? "Campanha"} - ${new Date().toLocaleDateString("pt-BR", { month: "long" })}` }));
    toast.success("Assunto e pré-header sugeridos pela IA");
  };
  const toggleSegment = (id: string) => setF((p) => ({
    ...p,
    segments: id === ALL_SEGMENT_ID
      ? (p.segments.includes(ALL_SEGMENT_ID) ? [] : [ALL_SEGMENT_ID])
      : p.segments.includes(id)
        ? p.segments.filter((x) => x !== id)
        : [...p.segments.filter((x) => x !== ALL_SEGMENT_ID), id],
  }));

  const buildHtmlContent = () => {
    if (tpl?.content) {
      return String(tpl.content)
        .replace(/\{\{body\}\}/g, f.body.replace(/\n/g, "<br/>"))
        .replace(/\{\{subject\}\}/g, f.subject);
    }
    const accent = tpl?.accent || "from-zinc-700 to-zinc-500";
    return `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:linear-gradient(135deg,#7c3aed,#db2777);padding:24px;color:#fff">
          <p style="margin:0;font-size:12px;opacity:.85">${f.fromName}</p>
          <h1 style="margin:8px 0 0;font-size:22px">${f.subject}</h1>
        </div>
        <div style="padding:24px;color:#334155;line-height:1.6;white-space:pre-line">${f.body.replace(/\n/g, "<br/>")}</div>
        <div style="padding:0 24px 24px">
          <a href="#" style="display:inline-block;background:#7c3aed;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${tpl?.cta || "Reservar agora"}</a>
        </div>
        <p style="padding:0 24px 24px;font-size:11px;color:#94a3b8">Você recebeu este email por ser cliente.</p>
      </div>
    `.replace(accent, accent);
  };

  const submit = async () => {
    for (let s = 1; s <= 5; s++) {
      const err = validate(s);
      if (err) { toast.error(err); setStep(s); return; }
    }

    setSubmitting(true);
    try {
      const scheduled = f.scheduleType !== "now";
      const scheduledAt =
        f.scheduleType === "later" && f.scheduleDate
          ? `${f.scheduleDate}T${f.scheduleTime || "09:00"}:00`
          : null;

      const segmentIds = f.segments.includes(ALL_SEGMENT_ID)
        ? segments.filter((s) => s.id !== ALL_SEGMENT_ID).map((s) => s.id)
        : f.segments;

      const payload = {
        name: f.name.trim(),
        type: f.type,
        subject: f.subject.trim(),
        preheader: f.preheader || null,
        senderName: f.fromName,
        senderEmail: f.fromEmail,
        content: buildHtmlContent(),
        segments: {
          ids: segmentIds,
          excludeUnsubscribed: f.excludeUnsub,
          excludeRecent: f.excludeRecent,
          templateId: f.template,
          enableAB: f.enableAB,
          abSubject: f.enableAB ? f.abSubject : null,
          abSplit: f.abSplit,
          trackOpens: f.trackOpens,
          trackClicks: f.trackClicks,
          utm: f.utm,
          scheduleType: f.scheduleType,
        },
        scheduledAt,
        status: scheduled ? "scheduled" : "active",
      };

      const res = await api.createCampaign(payload);
      if (!res.success) {
        toast.error(res.error?.message || "Falha ao criar campanha");
        return;
      }

      const campaign = (res.data as any)?.campaign || res.data;
      const createdId = Number(campaign?.id || 0);

      if (!scheduled && createdId) {
        const sendRes = await api.sendCampaign(createdId);
        if (!sendRes.success) {
          toast.message("Campanha criada", {
            description: sendRes.error?.message || "Salva no banco; envio imediato não concluído.",
          });
        } else {
          toast.success("Campanha criada e envio iniciado!");
        }
      } else {
        toast.success(scheduled ? "Campanha agendada no banco!" : "Campanha criada!");
      }

      onCreated?.({
        id: createdId || Date.now(),
        name: f.name,
        status: scheduled ? "scheduled" : "active",
        type: f.type,
        sent: 0,
        opened: 0,
        clicked: 0,
        openRate: 0,
        clickRate: 0,
        scheduledDate: f.scheduleType === "later" ? f.scheduleDate : new Date().toISOString().split("T")[0],
        subject: f.subject,
      });
      onSuccess?.();
      setDone({ id: createdId ? `CMP-${createdId}` : `CMP-${Date.now().toString().slice(-6)}`, scheduled });
    } catch (e) {
      console.error(e);
      toast.error("Erro de conexão ao criar campanha");
    } finally {
      setSubmitting(false);
    }
  };

  const progress = done ? 100 : ((step - 1) / steps.length) * 100;
  const Choice = ({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) => (
    <button type="button" onClick={onClick} className={cn("rounded-xl border p-4 text-left transition hover:border-primary/50 hover:bg-muted/40", active && "border-primary bg-primary/5 ring-2 ring-primary/20", className)}>{children}</button>
  );

  const EmailPreview = ({ compact }: { compact?: boolean }) => (
    <div className={cn("mx-auto overflow-hidden rounded-xl border bg-white text-zinc-900 shadow-sm", device === "mobile" && !compact ? "max-w-[300px]" : "w-full")}>
      <div className="border-b bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500">
        <p className="truncate"><b className="text-zinc-700">{f.fromName}</b> &lt;{f.fromEmail}&gt;</p>
        <p className="truncate font-semibold text-zinc-800">{preview(f.subject) || "Assunto do email"}</p>
        <p className="truncate">{preview(f.preheader)}</p>
      </div>
      <div className={cn("bg-gradient-to-br p-6 text-white", tpl?.accent ?? "from-zinc-700 to-zinc-500")}>
        <p className="text-xs uppercase tracking-widest opacity-80">{f.fromName}</p>
        <p className="mt-1 text-xl font-bold leading-tight">{preview(f.subject) || "Seu título aqui"}</p>
      </div>
      <div className="space-y-4 p-5 text-sm">
        <p className="whitespace-pre-line text-zinc-600">{preview(f.body)}</p>
        <span className={cn("inline-block rounded-lg bg-gradient-to-r px-4 py-2 text-sm font-semibold text-white", tpl?.accent ?? "from-zinc-700 to-zinc-500")}>{tpl?.cta ?? "Reservar agora"}</span>
        <p className="border-t pt-3 text-[10px] text-zinc-400">Você recebeu este email por ser cliente. <u>Descadastrar</u></p>
      </div>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden [&>button]:hidden">
        <SheetTitle className="sr-only">Nova Campanha</SheetTitle>
        <SheetDescription className="sr-only">Assistente em etapas para criar uma campanha de email</SheetDescription>

        <div className="relative bg-gradient-to-br from-zinc-950 via-zinc-900 to-fuchsia-950 px-5 py-4 sm:px-6 sm:py-5 text-white">
          <div className="absolute inset-0 opacity-30 [background:radial-gradient(circle_at_85%_20%,hsl(var(--primary))_0,transparent_45%)]" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className={cn("flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br shadow-lg", type?.color ?? "from-primary to-primary/60")}><Mail className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg sm:text-xl font-semibold">Nova Campanha</h2>
                <p className="text-xs sm:text-sm text-white/60">{done ? (done.scheduled ? "Campanha agendada" : "Campanha enviada") : `Etapa ${step} de ${steps.length} · ${steps[step - 1].label}`}</p>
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
                <button key={s.id} onClick={() => goTo(s.id)} className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs", step === s.id ? "bg-white text-zinc-900" : s.id < step ? "bg-white/15 text-white" : "bg-white/5 text-white/50")}>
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
                    <button key={s.id} onClick={() => goTo(s.id)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition", active ? "bg-white/10 ring-1 ring-white/15" : "hover:bg-white/5")}>
                      <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", complete ? "bg-emerald-500 text-white" : active ? "bg-primary text-primary-foreground" : "bg-white/5 text-white/50")}>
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
              <div className="m-4 space-y-2 rounded-xl bg-white/5 p-4 text-sm ring-1 ring-white/10">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Resumo</p>
                {[["Tipo", type?.name ?? "—"], ["Template", tpl?.name ?? "—"], ["Público", audience ? nf(audience) : "—"], ["Aberturas est.", audience ? nf(estOpens) : "—"],
                  ["Envio", { now: "Agora", later: f.scheduleDate ? `${f.scheduleDate.split("-").reverse().join("/")} ${f.scheduleTime}` : "Agendado", smart: "Horário inteligente" }[f.scheduleType]]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2"><span className="text-white/40">{k}</span><span className="truncate text-right text-white/90">{v}</span></div>
                ))}
              </div>
            </aside>
          )}

          <div ref={ref} className="flex-1 overflow-y-auto p-5 sm:p-8">
            {done ? (
              <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
                <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/10">{done.scheduled ? <Clock className="h-10 w-10 text-emerald-500" /> : <Send className="h-10 w-10 text-emerald-500" />}</div>
                <h3 className="text-2xl font-bold">{done.scheduled ? "Campanha agendada!" : "Campanha enviada!"}</h3>
                <p className="mt-2 text-muted-foreground">{f.name}</p>
                <Badge variant="secondary" className="mt-4 font-mono text-sm">{done.id}</Badge>
                <div className="mt-6 w-full space-y-2 rounded-xl border p-4 text-left text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Destinatários</span><span>{nf(audience)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Aberturas estimadas</span><span>{nf(estOpens)}</span></div>
                  {f.enableAB && <div className="flex justify-between"><span className="text-muted-foreground">Teste A/B</span><span>{f.abSplit}% do público</span></div>}
                </div>
                <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="flex-1" onClick={() => { setF(initial()); setStep(1); setDone(null); }}>Nova campanha</Button>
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
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {campaignTypes.map((t) => (
                      <Choice key={t.id} active={f.type === t.id} onClick={() => pickType(t.id)} className="overflow-hidden p-0">
                        <div className={cn("flex h-20 items-center justify-center bg-gradient-to-br text-white", t.color)}><t.icon className="h-8 w-8" /></div>
                        <div className="p-4"><p className="font-semibold">{t.name}</p><p className="text-xs text-muted-foreground">{t.description}</p>
                          <p className="mt-2 text-xs text-muted-foreground">Abertura média ~{Math.round(t.openRate * 100)}%</p></div>
                      </Choice>
                    ))}
                  </div>
                )}

                {step === 2 && (
                  <>
                    <div className="space-y-2"><Label htmlFor="c-name">Nome da campanha</Label><Input id="c-name" placeholder="Ex.: Promoção de Natal 2026" value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between"><Label htmlFor="c-subject">Assunto</Label>
                        <Button size="sm" variant="outline" onClick={generateAI}><Sparkles className="mr-1 h-3.5 w-3.5 text-primary" />Gerar com IA</Button></div>
                      <Input id="c-subject" placeholder="Ex.: {{nome}}, sua próxima viagem com 30% OFF" value={f.subject} onChange={(e) => set("subject", e.target.value)} />
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span>{f.subject.length} caracteres (ideal 30–60)</span>
                        <button type="button" className="text-primary underline" onClick={() => set("subject", `{{nome}}, ${f.subject}`)}>Inserir {"{{nome}}"}</button>
                      </div>
                      {f.subject && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs"><span>Qualidade do assunto</span><span className="font-semibold">{Math.round(subjectScore)}/100</span></div>
                          <Progress value={subjectScore} className="h-1.5" />
                        </div>
                      )}
                      {spamHits.length > 0 && <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="h-4 w-4 shrink-0" />Palavras que podem cair no spam: {spamHits.join(", ")}</div>}
                    </div>
                    <div className="space-y-2"><Label htmlFor="c-pre">Pré-header</Label><Input id="c-pre" placeholder="Texto que aparece depois do assunto" value={f.preheader} onChange={(e) => set("preheader", e.target.value)} /></div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2"><Label htmlFor="c-fn">Nome do remetente</Label><Input id="c-fn" value={f.fromName} onChange={(e) => set("fromName", e.target.value)} /></div>
                      <div className="space-y-2"><Label htmlFor="c-fe">Email do remetente</Label><Input id="c-fe" value={f.fromEmail} onChange={(e) => set("fromEmail", e.target.value)} /></div>
                    </div>
                    <div className="space-y-2"><Label htmlFor="c-body">Mensagem</Label><Textarea id="c-body" rows={5} value={f.body} onChange={(e) => set("body", e.target.value)} /></div>
                    <div className="rounded-xl border p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3"><FlaskConical className="h-5 w-5 text-muted-foreground" /><div><p className="font-medium">Teste A/B de assunto</p><p className="text-xs text-muted-foreground">Envia dois assuntos e usa o vencedor no resto</p></div></div>
                        <Switch checked={f.enableAB} onCheckedChange={(v) => set("enableAB", v)} aria-label="Teste A/B" />
                      </div>
                      {f.enableAB && (
                        <>
                          <Input aria-label="Assunto B" placeholder="Assunto B" value={f.abSubject} onChange={(e) => set("abSubject", e.target.value)} />
                          <div className="flex flex-wrap gap-2">{[10, 20, 30, 50].map((n) => <Button key={n} size="sm" variant={f.abSplit === n ? "default" : "outline"} className="rounded-full" onClick={() => set("abSplit", n)}>{n}% no teste</Button>)}</div>
                        </>
                      )}
                    </div>
                  </>
                )}

                {step === 3 && (
                  <>
                    {loadingMeta ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Carregando templates…
                      </div>
                    ) : sortedTemplates.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                        Nenhum template encontrado. Cadastre em Email Templates.
                      </div>
                    ) : (
                    <div className="grid gap-3 sm:grid-cols-3">
                      {sortedTemplates.map((t) => (
                        <Choice key={t.id} active={f.template === t.id} onClick={() => set("template", t.id)} className="overflow-hidden p-0">
                          <div className="space-y-1.5 bg-muted/40 p-3">
                            <div className={cn("h-10 rounded-md bg-gradient-to-br", t.accent)} />
                            <div className="h-1.5 w-3/4 rounded bg-muted-foreground/20" /><div className="h-1.5 w-1/2 rounded bg-muted-foreground/20" />
                            <div className={cn("h-3 w-12 rounded bg-gradient-to-r", t.accent)} />
                          </div>
                          <div className="flex items-center justify-between p-3"><p className="text-sm font-medium">{t.name}</p>{t.category === f.type && <Badge variant="secondary" className="text-[10px]">Recomendado</Badge>}</div>
                        </Choice>
                      ))}
                    </div>
                    )}
                    {tpl && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between"><Label>Prévia</Label>
                          <div className="flex gap-1">
                            <Button size="sm" variant={device === "desktop" ? "default" : "outline"} onClick={() => setDevice("desktop")}><Monitor className="mr-1 h-3.5 w-3.5" />Computador</Button>
                            <Button size="sm" variant={device === "mobile" ? "default" : "outline"} onClick={() => setDevice("mobile")}><Smartphone className="mr-1 h-3.5 w-3.5" />Celular</Button>
                          </div>
                        </div>
                        <div className="rounded-xl bg-muted/40 p-4"><EmailPreview /></div>
                      </div>
                    )}
                  </>
                )}

                {step === 4 && (
                  <>
                    {loadingMeta ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Carregando públicos…
                      </div>
                    ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {segments.map((s) => {
                        const Icon = s.icon || Users;
                        return (
                        <Choice key={s.id} active={f.segments.includes(s.id)} onClick={() => toggleSegment(s.id)}>
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted"><Icon className="h-5 w-5 text-primary" /></div>
                            <div className="flex-1"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{nf(s.count)} contatos</p></div>
                            {f.segments.includes(s.id) && <Check className="h-4 w-4 text-primary" />}
                          </div>
                        </Choice>
                        );
                      })}
                    </div>
                    )}
                    {[{ k: "excludeUnsub" as const, icon: Ban, t: "Remover descadastrados e emails inválidos", d: "Protege a reputação do remetente" },
                      { k: "excludeRecent" as const, icon: Clock, t: "Não enviar a quem recebeu email nos últimos 3 dias", d: "Evita cansar o contato" }].map((o) => (
                      <div key={o.k} className="flex items-center justify-between gap-3 rounded-xl border p-4">
                        <div className="flex items-center gap-3"><o.icon className="h-5 w-5 text-muted-foreground" /><div><p className="font-medium">{o.t}</p><p className="text-xs text-muted-foreground">{o.d}</p></div></div>
                        <Switch checked={f[o.k]} onCheckedChange={(v) => set(o.k, v)} aria-label={o.t} />
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-3">
                      {[["Destinatários", nf(audience)], ["Aberturas est.", nf(estOpens)], ["Cliques est.", nf(Math.round(estOpens * 0.2))]].map(([k, v]) => (
                        <div key={k} className="rounded-xl border bg-muted/30 p-4 text-center"><p className="text-xl font-bold">{v}</p><p className="text-xs text-muted-foreground">{k}</p></div>
                      ))}
                    </div>
                  </>
                )}

                {step === 5 && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {[{ v: "now" as const, icon: Send, t: "Enviar agora", d: "Dispara imediatamente" }, { v: "later" as const, icon: CalendarIcon, t: "Agendar", d: "Escolha data e hora" },
                        { v: "smart" as const, icon: Zap, t: "Horário inteligente", d: "Cada contato no horário em que mais abre" }].map((o) => (
                        <Choice key={o.v} active={f.scheduleType === o.v} onClick={() => set("scheduleType", o.v)}><o.icon className="mb-2 h-5 w-5 text-primary" /><p className="font-medium">{o.t}</p><p className="text-xs text-muted-foreground">{o.d}</p></Choice>
                      ))}
                    </div>
                    {f.scheduleType === "later" && (
                      <>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2"><Label htmlFor="c-date">Data</Label><Input id="c-date" type="date" value={f.scheduleDate} onChange={(e) => set("scheduleDate", e.target.value)} /></div>
                          <div className="space-y-2"><Label htmlFor="c-time">Hora</Label><Input id="c-time" type="time" value={f.scheduleTime} onChange={(e) => set("scheduleTime", e.target.value)} /></div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-primary" />Melhores horários:
                          {["09:00", "12:30", "19:00"].map((t) => <Button key={t} size="sm" variant={f.scheduleTime === t ? "default" : "outline"} className="h-7 rounded-full" onClick={() => set("scheduleTime", t)}>{t}</Button>)}</div>
                      </>
                    )}
                    {[{ k: "trackOpens" as const, icon: Eye, t: "Rastrear aberturas" }, { k: "trackClicks" as const, icon: MousePointerClick, t: "Rastrear cliques" }, { k: "utm" as const, icon: Globe, t: "Adicionar UTM nos links", d: "Mostra as reservas vindas do email nos relatórios" }].map((o) => (
                      <div key={o.k} className="flex items-center justify-between gap-3 rounded-xl border p-4">
                        <div className="flex items-center gap-3"><o.icon className="h-5 w-5 text-muted-foreground" /><div><p className="font-medium">{o.t}</p>{o.d && <p className="text-xs text-muted-foreground">{o.d}</p>}</div></div>
                        <Switch checked={f[o.k]} onCheckedChange={(v) => set(o.k, v)} aria-label={o.t} />
                      </div>
                    ))}
                  </>
                )}

                {step === 6 && (
                  <>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <EmailPreview compact />
                      <div className="space-y-3 text-sm">
                        {[["Campanha", f.name], ["Tipo", type?.name], ["Assunto", f.subject], ...(f.enableAB ? [["Assunto B", `${f.abSubject} (${f.abSplit}%)`]] : []),
                          ["Remetente", `${f.fromName} <${f.fromEmail}>`], ["Público", `${nf(audience)} contatos`], ["Envio", { now: "Agora", later: `${f.scheduleDate.split("-").reverse().join("/")} às ${f.scheduleTime}`, smart: "Horário inteligente" }[f.scheduleType]]].map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3 border-b pb-2"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div>
                        ))}
                        <div className="space-y-1">
                          {[[!!f.subject && f.subject.length <= 60, "Assunto com tamanho bom"], [spamHits.length === 0, "Sem palavras de spam"], [!!f.preheader, "Pré-header preenchido"], [f.excludeUnsub, "Descadastrados removidos"]].map(([ok, t]) => (
                            <p key={t as string} className={cn("flex items-center gap-2 text-xs", ok ? "text-emerald-600" : "text-amber-600")}>{ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}{t}</p>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 rounded-xl border p-4">
                      <Input aria-label="Email de teste" placeholder="seu@email.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
                      <Button variant="outline" onClick={() => (testEmail.includes("@") ? toast.success(`Email de teste enviado para ${testEmail}`) : toast.error("Informe um email válido"))}>Enviar teste</Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {!done && (
          <div className="flex items-center justify-between gap-3 border-t bg-background px-5 py-3 sm:px-8">
            <div className="hidden sm:block text-sm text-muted-foreground">{audience ? <>Público <b className="text-foreground">{nf(audience)}</b> contatos</> : "Configure sua campanha em poucos passos"}</div>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button variant="outline" className="flex-1 sm:flex-none" disabled={step === 1} onClick={() => setStep((s) => s - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Voltar</Button>
              {step < steps.length
                ? <Button className="flex-1 sm:flex-none" onClick={next}>Continuar<ChevronRight className="ml-1 h-4 w-4" /></Button>
                : (
                  <Button className="flex-1 sm:flex-none" onClick={() => void submit()} disabled={submitting}>
                    {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                    {submitting ? "Salvando…" : f.scheduleType === "now" ? "Enviar campanha" : "Agendar campanha"}
                  </Button>
                )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default NewCampaignModalLateral;
