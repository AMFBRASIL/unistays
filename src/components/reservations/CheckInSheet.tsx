import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle, BadgeCheck, BedDouble, CalendarCheck, Check, CheckCircle2, ChevronLeft,
  ChevronRight, Circle, ClipboardCheck, Clock3, Coffee, CreditCard, DoorOpen, FileCheck2,
  FileText, Hash, KeyRound, Mail, MapPin, Moon, Phone, Printer, Receipt, Send, ShieldCheck,
  Sparkles, Upload, UserCheck, Users, WalletCards, Wifi, Car,
} from "lucide-react";
import type { ReservationDetail } from "./ReservationDetailSheet";

interface CheckInSheetProps {
  open: boolean;
  reservation: ReservationDetail | null;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}

const steps = [
  { id: 1, label: "Revisão", description: "Dados da chegada", icon: ClipboardCheck },
  { id: 2, label: "Hóspede", description: "Identidade e contato", icon: UserCheck },
  { id: 3, label: "Acomodação", description: "Unidade e acessos", icon: BedDouble },
  { id: 4, label: "Financeiro", description: "Valores e garantias", icon: WalletCards },
  { id: 5, label: "Confirmação", description: "Validar e concluir", icon: BadgeCheck },
];

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR", {
  day: "2-digit", month: "short", year: "numeric",
});

const initialForm = {
  arrivalTime: "14:00",
  documentType: "CPF",
  documentNumber: "",
  birthDate: "",
  address: "",
  city: "",
  state: "",
  documentVerified: false,
  roomInspected: true,
  roomReady: true,
  keyCards: "2",
  accessDelivered: false,
  welcomeKit: true,
  paymentDecision: "",
  paymentMethod: "PIX",
  guarantee: false,
  termsAccepted: false,
  signatureConfirmed: false,
  notes: "",
};

export function CheckInSheet({ open, reservation: r, onOpenChange, onComplete }: CheckInSheetProps) {
  const [step, setStep] = useState(1);
  const [completed, setCompleted] = useState(false);
  const [protocol, setProtocol] = useState("");
  const [form, setForm] = useState(initialForm);
  const [documentName, setDocumentName] = useState("");
  const [companions, setCompanions] = useState<string[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !r) return;
    setStep(1);
    setCompleted(false);
    setProtocol("");
    setDocumentName("");
    setCompanions(Array.from({ length: Math.max(r.guests - 1, 0) }, (_, index) => `Acompanhante ${index + 1}`));
    setForm({
      ...initialForm,
      paymentDecision: r.paid >= r.amount ? "paid" : "",
    });
  // A reserva só deve reiniciar o fluxo quando outro código for selecionado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, r?.id]);

  const pending = r ? Math.max(r.amount - r.paid, 0) : 0;
  const paidPercent = r?.amount ? Math.min(Math.round((r.paid / r.amount) * 100), 100) : 0;
  const progress = completed ? 100 : step * 20;
  const initials = useMemo(() => r?.guest.split(" ").map((name) => name[0]).slice(0, 2).join("") || "", [r?.guest]);

  if (!r) return null;

  const update = <K extends keyof typeof initialForm>(key: K, value: (typeof initialForm)[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const validationMessage = () => {
    if (step === 2 && (!form.documentNumber.trim() || !form.documentVerified)) {
      return "Informe o documento e confirme a verificação da identidade.";
    }
    if (step === 3 && (!form.roomReady || !form.roomInspected)) {
      return "Confirme a inspeção e a liberação da acomodação.";
    }
    if (step === 4 && pending > 0 && !form.paymentDecision) {
      return "Escolha como o saldo pendente será tratado.";
    }
    return "";
  };

  const goToStep = (nextStep: number) => {
    if (nextStep > step) {
      const message = validationMessage();
      if (message) {
        toast.error(message);
        return;
      }
    }
    setStep(nextStep);
    contentRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const finishCheckIn = () => {
    if (!form.termsAccepted || !form.signatureConfirmed || !form.accessDelivered) {
      toast.error("Confirme o termo, a assinatura e a entrega do acesso.");
      return;
    }
    const suffix = String(Date.now()).slice(-4);
    setProtocol(`CI-${r.id.replace(/\D/g, "").slice(-6)}-${suffix}`);
    setCompleted(true);
    onComplete();
    toast.success(`Check-in de ${r.guest} realizado com sucesso!`);
  };

  const checklist = [
    { label: "Reserva e período conferidos", done: true },
    { label: "Identidade e documento verificados", done: form.documentVerified && !!form.documentNumber },
    { label: "Acomodação inspecionada e liberada", done: form.roomInspected && form.roomReady },
    { label: pending > 0 ? "Saldo pendente tratado" : "Pagamento integral confirmado", done: pending === 0 || !!form.paymentDecision },
    { label: "Termo, assinatura e acesso confirmados", done: form.termsAccepted && form.signatureConfirmed && form.accessDelivered },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        overlayClassName="z-[70] bg-black/70"
        className="z-[70] w-full sm:max-w-4xl p-0 flex flex-col gap-0 overflow-hidden border-l-border [&>button]:z-20 [&>button]:text-white [&>button]:hover:bg-white/10"
      >
        <div className="relative shrink-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white px-6 py-5 overflow-hidden">
          <div className="absolute -right-10 -top-16 w-56 h-56 rounded-full bg-white/5" />
          <div className="relative pr-8">
            <div className="flex items-center gap-2 text-xs text-white/70 mb-2">
              <span className="flex items-center gap-1"><Hash className="w-3.5 h-3.5" />{r.id}</span>
              <span className="opacity-50">•</span>
              <span>Check-in assistido</span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <SheetTitle className="text-2xl font-bold text-white">
                  {completed ? "Check-in concluído" : "Realizar check-in"}
                </SheetTitle>
                <SheetDescription className="text-white/75 mt-1">
                  {r.guest} • Unidade {r.room} • {r.roomType}
                </SheetDescription>
              </div>
              <Badge className="bg-white/15 text-white border-0 hover:bg-white/25">
                <DoorOpen className="w-3.5 h-3.5 mr-1.5" />Entrada {formatDate(r.checkIn)}
              </Badge>
            </div>
            <div className="flex items-center gap-3 mt-5">
              <Progress value={progress} className="h-1.5 flex-1 bg-white/20 [&>div]:bg-emerald-400" />
              <span className="text-xs font-semibold text-white/85">{completed ? "Concluído" : `Etapa ${step} de 5`}</span>
            </div>
          </div>
        </div>

        <div className="flex-1 flex min-h-0">
          <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-border bg-muted/25 p-4 overflow-y-auto">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 mb-3">Etapas do check-in</p>
            <nav className="space-y-1.5">
              {steps.map((item) => {
                const Icon = item.icon;
                const active = !completed && step === item.id;
                const done = completed || step > item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={completed || item.id > step}
                    onClick={() => goToStep(item.id)}
                    className={cn(
                      "w-full flex items-center gap-3 rounded-xl p-2.5 text-left transition-colors",
                      active && "bg-primary/10 text-primary",
                      !active && "text-muted-foreground hover:bg-muted",
                      done && !active && "text-success",
                      item.id > step && !completed && "opacity-55 cursor-not-allowed",
                    )}
                  >
                    <span className={cn(
                      "w-9 h-9 rounded-lg flex items-center justify-center shrink-0",
                      active ? "bg-primary text-primary-foreground" : done ? "bg-success/10 text-success" : "bg-muted",
                    )}>
                      {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-[11px] truncate opacity-75">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
            <div className="mt-auto pt-5">
              <div className="rounded-xl border border-border bg-background p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground mb-2">
                  <ShieldCheck className="w-4 h-4 text-primary" />Checklist geral
                </div>
                <p className="text-2xl font-bold text-foreground">{checklist.filter((item) => item.done).length}<span className="text-sm text-muted-foreground font-normal">/5</span></p>
                <p className="text-[11px] text-muted-foreground mt-1">Validações concluídas neste atendimento.</p>
              </div>
            </div>
          </aside>

          <div ref={contentRef} className="flex-1 min-w-0 overflow-y-auto scrollbar-thin">
            {completed ? (
              <div className="p-6 md:p-8 max-w-2xl mx-auto space-y-6">
                <div className="text-center py-3">
                  <div className="w-20 h-20 rounded-full bg-success/10 text-success flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl font-bold text-foreground">Bem-vindo, {r.guest.split(" ")[0]}!</h2>
                  <p className="text-muted-foreground mt-1">A entrada foi registrada e a hospedagem está ativa.</p>
                  <Badge variant="outline" className="mt-4 px-3 py-1.5 font-mono text-sm">{protocol}</Badge>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { icon: DoorOpen, label: "Unidade liberada", value: r.room },
                    { icon: Clock3, label: "Entrada registrada", value: form.arrivalTime },
                    { icon: KeyRound, label: "Acessos entregues", value: `${form.keyCards} cartão(ões)` },
                    { icon: CalendarCheck, label: "Saída prevista", value: formatDate(r.checkOut) },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-border p-4">
                      <item.icon className="w-5 h-5 text-success mb-2" />
                      <p className="text-xs text-muted-foreground">{item.label}</p>
                      <p className="font-semibold text-foreground mt-0.5">{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl bg-success/10 border border-success/20 p-4 flex gap-3">
                  <Sparkles className="w-5 h-5 text-success shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-foreground">Próximas ações sugeridas</p>
                    <p className="text-sm text-muted-foreground mt-1">Envie as orientações de acesso e o comprovante de check-in ao hóspede.</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="outline" className="gap-2" onClick={() => toast.success("Orientações enviadas ao hóspede")}><Send className="w-4 h-4" />Enviar orientações</Button>
                  <Button variant="outline" className="gap-2" onClick={() => window.print()}><Printer className="w-4 h-4" />Imprimir comprovante</Button>
                </div>
              </div>
            ) : (
              <div className="p-5 md:p-6 max-w-3xl mx-auto">
                {step === 1 && (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-xl font-bold text-foreground">Revise os dados da chegada</h2>
                      <p className="text-sm text-muted-foreground mt-1">Confirme a reserva antes de iniciar a identificação do hóspede.</p>
                    </div>
                    <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center text-lg font-bold">{initials}</div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-lg text-foreground truncate">{r.guest}</p>
                          <p className="text-sm text-muted-foreground">{r.email}</p>
                        </div>
                        <Badge className="bg-success/10 text-success border-0">Reserva confirmada</Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-primary/15">
                        <div><p className="text-xs text-muted-foreground">Período</p><p className="text-sm font-semibold text-foreground mt-1">{r.nights} noite(s)</p></div>
                        <div><p className="text-xs text-muted-foreground">Hóspedes</p><p className="text-sm font-semibold text-foreground mt-1">{r.guests} pessoa(s)</p></div>
                        <div><p className="text-xs text-muted-foreground">Origem</p><p className="text-sm font-semibold text-foreground mt-1">{r.channel}</p></div>
                      </div>
                    </section>
                    <section className="grid grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
                      <div className="rounded-xl border border-success/20 bg-success/5 p-4">
                        <p className="text-xs font-semibold text-success flex items-center gap-1.5"><CalendarCheck className="w-4 h-4" />CHECK-IN</p>
                        <p className="font-bold text-foreground mt-2">{formatDate(r.checkIn)}</p>
                        <p className="text-xs text-muted-foreground mt-1">A partir das 14:00</p>
                      </div>
                      <div className="flex flex-col items-center justify-center px-2"><Moon className="w-5 h-5 text-primary" /><span className="font-bold text-foreground mt-1">{r.nights}</span><span className="text-[10px] text-muted-foreground">noites</span></div>
                      <div className="rounded-xl border border-border p-4">
                        <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5"><CalendarCheck className="w-4 h-4" />CHECK-OUT</p>
                        <p className="font-bold text-foreground mt-2">{formatDate(r.checkOut)}</p>
                        <p className="text-xs text-muted-foreground mt-1">Até as 12:00</p>
                      </div>
                    </section>
                    <section className="rounded-xl border border-border p-4 space-y-3">
                      <h3 className="text-sm font-semibold text-foreground">Registro do atendimento</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label htmlFor="arrival-time">Horário efetivo de entrada</Label><Input id="arrival-time" type="time" value={form.arrivalTime} onChange={(event) => update("arrivalTime", event.target.value)} /></div>
                        <div className="space-y-2"><Label>Unidade destinada</Label><div className="h-10 px-3 rounded-md border border-input bg-muted/40 flex items-center gap-2 text-sm"><BedDouble className="w-4 h-4 text-primary" />{r.room} • {r.roomType}</div></div>
                      </div>
                    </section>
                    {pending > 0 && <div className="rounded-xl bg-warning/10 border border-warning/20 p-4 flex items-center gap-3 text-warning"><AlertTriangle className="w-5 h-5" /><p className="text-sm">Há um saldo de <strong>{brl(pending)}</strong> para tratar na etapa financeira.</p></div>}
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-5">
                    <div><h2 className="text-xl font-bold text-foreground">Identificação do hóspede</h2><p className="text-sm text-muted-foreground mt-1">Complete a ficha nacional e valide o documento do titular.</p></div>
                    <section className="rounded-2xl border border-border p-5">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2 mb-4"><UserCheck className="w-4 h-4 text-primary" />Dados pessoais e contato</h3>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2 md:col-span-2"><Label htmlFor="guest-name">Nome completo</Label><Input id="guest-name" value={r.guest} readOnly className="bg-muted/40" /></div>
                        <div className="space-y-2"><Label htmlFor="guest-email">E-mail</Label><div className="relative"><Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" /><Input id="guest-email" value={r.email} readOnly className="pl-9 bg-muted/40" /></div></div>
                        <div className="space-y-2"><Label htmlFor="guest-phone">Telefone</Label><div className="relative"><Phone className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" /><Input id="guest-phone" value={r.phone} readOnly className="pl-9 bg-muted/40" /></div></div>
                        <div className="space-y-2"><Label htmlFor="document-type">Documento</Label><select id="document-type" value={form.documentType} onChange={(event) => update("documentType", event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option>CPF</option><option>RG</option><option>Passaporte</option><option>RNE</option></select></div>
                        <div className="space-y-2"><Label htmlFor="document-number">Número do documento *</Label><Input id="document-number" placeholder="Digite o número" value={form.documentNumber} onChange={(event) => update("documentNumber", event.target.value)} /></div>
                        <div className="space-y-2"><Label htmlFor="birth-date">Data de nascimento</Label><Input id="birth-date" type="date" value={form.birthDate} onChange={(event) => update("birthDate", event.target.value)} /></div>
                        <div className="space-y-2"><Label>Nacionalidade</Label><Input value="Brasil" readOnly className="bg-muted/40" /></div>
                      </div>
                    </section>
                    <section className="rounded-2xl border border-border p-5">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2 mb-4"><MapPin className="w-4 h-4 text-primary" />Endereço</h3>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2 md:col-span-2"><Label htmlFor="address">Endereço residencial</Label><Input id="address" placeholder="Rua, número e bairro" value={form.address} onChange={(event) => update("address", event.target.value)} /></div>
                        <div className="space-y-2"><Label htmlFor="city">Cidade</Label><Input id="city" placeholder="Cidade" value={form.city} onChange={(event) => update("city", event.target.value)} /></div>
                        <div className="space-y-2"><Label htmlFor="state">Estado</Label><Input id="state" placeholder="UF" maxLength={2} value={form.state} onChange={(event) => update("state", event.target.value.toUpperCase())} /></div>
                      </div>
                    </section>
                    <section className="rounded-2xl border border-border p-5 space-y-4">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2"><FileCheck2 className="w-4 h-4 text-primary" />Comprovação de identidade</h3>
                      <label className="flex items-center gap-3 rounded-xl border border-dashed border-border p-4 cursor-pointer hover:bg-muted/30 transition-colors">
                        <span className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center"><Upload className="w-5 h-5" /></span>
                        <span className="flex-1"><span className="block text-sm font-medium text-foreground">{documentName || "Anexar documento"}</span><span className="block text-xs text-muted-foreground">Imagem ou PDF • até 10 MB</span></span>
                        {documentName && <CheckCircle2 className="w-5 h-5 text-success" />}
                        <input type="file" className="hidden" accept="image/*,.pdf" onChange={(event) => setDocumentName(event.target.files?.[0]?.name || "")} />
                      </label>
                      <div className="flex items-center justify-between rounded-xl bg-muted/40 p-4">
                        <div><p className="text-sm font-medium text-foreground">Identidade verificada presencialmente</p><p className="text-xs text-muted-foreground mt-0.5">O documento confere com o titular da reserva.</p></div>
                        <Switch checked={form.documentVerified} onCheckedChange={(checked) => update("documentVerified", checked)} />
                      </div>
                    </section>
                    {companions.length > 0 && <section className="rounded-2xl border border-border p-5"><h3 className="font-semibold text-sm text-foreground flex items-center gap-2 mb-3"><Users className="w-4 h-4 text-primary" />Acompanhantes ({companions.length})</h3><div className="space-y-3">{companions.map((name, index) => <Input key={index} value={name} onChange={(event) => setCompanions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} aria-label={`Nome do acompanhante ${index + 1}`} />)}</div></section>}
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-5">
                    <div><h2 className="text-xl font-bold text-foreground">Acomodação e acessos</h2><p className="text-sm text-muted-foreground mt-1">Faça a liberação operacional e registre o que será entregue.</p></div>
                    <section className="rounded-2xl border border-border overflow-hidden">
                      <div className="bg-muted/35 p-5 flex items-center gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center"><BedDouble className="w-7 h-7" /></div>
                        <div className="flex-1"><p className="text-lg font-bold text-foreground">Unidade {r.room}</p><p className="text-sm text-muted-foreground">{r.roomType} • Capacidade para {r.guests} hóspede(s)</p></div>
                        <Badge className={form.roomReady ? "bg-success/10 text-success border-0" : "bg-warning/10 text-warning border-0"}>{form.roomReady ? "Liberada" : "Pendente"}</Badge>
                      </div>
                      <div className="p-5 space-y-3">
                        <div className="flex items-center justify-between rounded-xl border border-border p-4"><div><p className="text-sm font-medium text-foreground">Inspeção de governança concluída</p><p className="text-xs text-muted-foreground mt-0.5">Limpeza, enxoval, amenities e funcionamento verificados.</p></div><Switch checked={form.roomInspected} onCheckedChange={(checked) => update("roomInspected", checked)} /></div>
                        <div className="flex items-center justify-between rounded-xl border border-border p-4"><div><p className="text-sm font-medium text-foreground">Unidade pronta para ocupação</p><p className="text-xs text-muted-foreground mt-0.5">Libera o hóspede para entrar na acomodação.</p></div><Switch checked={form.roomReady} onCheckedChange={(checked) => update("roomReady", checked)} /></div>
                      </div>
                    </section>
                    <section className="grid grid-cols-3 gap-3">
                      {[{ icon: Wifi, label: "Wi-Fi", value: "Rede liberada" }, { icon: Coffee, label: "Café da manhã", value: "Incluído" }, { icon: Car, label: "Estacionamento", value: "1 vaga" }].map((item) => <div key={item.label} className="rounded-xl border border-border p-4"><item.icon className="w-5 h-5 text-primary mb-2" /><p className="text-xs text-muted-foreground">{item.label}</p><p className="text-sm font-semibold text-foreground mt-0.5">{item.value}</p></div>)}
                    </section>
                    <section className="rounded-2xl border border-border p-5 space-y-4">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" />Entrega de acessos</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label htmlFor="key-cards">Chaves ou cartões</Label><select id="key-cards" value={form.keyCards} onChange={(event) => update("keyCards", event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="1">1 cartão</option><option value="2">2 cartões</option><option value="3">3 cartões</option><option value="4">4 cartões</option></select></div>
                        <div className="flex items-center justify-between rounded-lg bg-muted/40 px-4"><div><p className="text-sm font-medium text-foreground">Kit de boas-vindas</p><p className="text-xs text-muted-foreground">Entregue ao hóspede</p></div><Switch checked={form.welcomeKit} onCheckedChange={(checked) => update("welcomeKit", checked)} /></div>
                      </div>
                    </section>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-5">
                    <div><h2 className="text-xl font-bold text-foreground">Situação financeira</h2><p className="text-sm text-muted-foreground mt-1">Revise os valores e defina como eventuais pendências serão tratadas.</p></div>
                    <section className="rounded-2xl border border-border p-5">
                      <div className="flex items-start justify-between gap-4"><div><p className="text-xs text-muted-foreground">Valor total da reserva</p><p className="text-3xl font-bold text-foreground mt-1">{brl(r.amount)}</p></div><Badge className={pending > 0 ? "bg-warning/10 text-warning border-0" : "bg-success/10 text-success border-0"}>{pending > 0 ? "Pagamento parcial" : "Quitado"}</Badge></div>
                      <Progress value={paidPercent} className="h-2 mt-4" />
                      <div className="grid grid-cols-2 gap-4 mt-4"><div className="rounded-xl bg-success/5 p-3"><p className="text-xs text-muted-foreground">Valor recebido</p><p className="font-bold text-success mt-1">{brl(r.paid)}</p></div><div className="rounded-xl bg-warning/5 p-3"><p className="text-xs text-muted-foreground">Saldo pendente</p><p className="font-bold text-warning mt-1">{brl(pending)}</p></div></div>
                    </section>
                    <section className="rounded-2xl border border-border p-5">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2 mb-4"><Receipt className="w-4 h-4 text-primary" />Resumo da hospedagem</h3>
                      <div className="space-y-3 text-sm"><div className="flex justify-between"><span className="text-muted-foreground">{r.nights} noite(s) • {r.roomType}</span><span className="font-medium text-foreground">{brl(r.amount)}</span></div><div className="flex justify-between"><span className="text-muted-foreground">Pagamentos anteriores</span><span className="font-medium text-success">− {brl(r.paid)}</span></div><div className="flex justify-between border-t border-border pt-3 font-bold"><span>Saldo na entrada</span><span>{brl(pending)}</span></div></div>
                    </section>
                    {pending > 0 ? <section className="rounded-2xl border border-warning/20 bg-warning/5 p-5 space-y-4"><h3 className="font-semibold text-sm text-foreground flex items-center gap-2"><CreditCard className="w-4 h-4 text-warning" />Tratamento do saldo pendente</h3><div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => update("paymentDecision", "collect")} className={cn("rounded-xl border p-4 text-left", form.paymentDecision === "collect" ? "border-primary bg-primary/10" : "border-border bg-background")}><CreditCard className="w-5 h-5 text-primary mb-2" /><p className="text-sm font-semibold text-foreground">Receber agora</p><p className="text-xs text-muted-foreground mt-1">Registrar pagamento no balcão</p></button><button type="button" onClick={() => update("paymentDecision", "authorize")} className={cn("rounded-xl border p-4 text-left", form.paymentDecision === "authorize" ? "border-primary bg-primary/10" : "border-border bg-background")}><FileText className="w-5 h-5 text-primary mb-2" /><p className="text-sm font-semibold text-foreground">Autorizar pendência</p><p className="text-xs text-muted-foreground mt-1">Manter saldo em aberto</p></button></div>{form.paymentDecision === "collect" && <div className="space-y-2"><Label htmlFor="payment-method">Forma de recebimento</Label><select id="payment-method" value={form.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option>PIX</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Dinheiro</option></select></div>}</section> : <div className="rounded-xl bg-success/10 border border-success/20 p-4 flex items-center gap-3"><CheckCircle2 className="w-5 h-5 text-success" /><div><p className="text-sm font-semibold text-foreground">Pagamento integral confirmado</p><p className="text-xs text-muted-foreground">Nenhum valor precisa ser recebido na entrada.</p></div></div>}
                    <div className="flex items-center justify-between rounded-xl border border-border p-4"><div className="flex items-center gap-3"><ShieldCheck className="w-5 h-5 text-primary" /><div><p className="text-sm font-medium text-foreground">Garantia para consumos extras</p><p className="text-xs text-muted-foreground">Cartão ou caução registrados para despesas adicionais.</p></div></div><Switch checked={form.guarantee} onCheckedChange={(checked) => update("guarantee", checked)} /></div>
                  </div>
                )}

                {step === 5 && (
                  <div className="space-y-5">
                    <div><h2 className="text-xl font-bold text-foreground">Confirmação do check-in</h2><p className="text-sm text-muted-foreground mt-1">Faça a última revisão e conclua a entrada do hóspede.</p></div>
                    <section className="rounded-2xl border border-border overflow-hidden">
                      <div className="p-4 bg-muted/35 flex items-center justify-between"><h3 className="font-semibold text-sm text-foreground">Resumo do atendimento</h3><Badge variant="outline">{r.id}</Badge></div>
                      <div className="p-5 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                        {[
                          ["Hóspede titular", r.guest], ["Documento", `${form.documentType} ${form.documentNumber}`],
                          ["Acomodação", `Unidade ${r.room} • ${r.roomType}`], ["Horário de entrada", form.arrivalTime],
                          ["Período", `${formatDate(r.checkIn)} → ${formatDate(r.checkOut)}`], ["Ocupação", `${r.guests} hóspede(s)`],
                          ["Situação financeira", pending === 0 ? "Quitada" : form.paymentDecision === "collect" ? `Recebimento via ${form.paymentMethod}` : "Pendência autorizada"],
                          ["Acessos", `${form.keyCards} chave(s)/cartão(ões)`],
                        ].map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="font-medium text-foreground mt-0.5">{value}</p></div>)}
                      </div>
                    </section>
                    <section className="rounded-2xl border border-border p-5">
                      <h3 className="font-semibold text-sm text-foreground mb-4">Checklist final</h3>
                      <div className="space-y-3">{checklist.map((item) => <div key={item.label} className="flex items-center gap-3 text-sm">{item.done ? <CheckCircle2 className="w-5 h-5 text-success" /> : <Circle className="w-5 h-5 text-muted-foreground" />}<span className={item.done ? "text-foreground" : "text-muted-foreground"}>{item.label}</span></div>)}</div>
                    </section>
                    <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5 space-y-4">
                      <h3 className="font-semibold text-sm text-foreground flex items-center gap-2"><FileText className="w-4 h-4 text-primary" />Termos e entrega</h3>
                      {[
                        { key: "termsAccepted" as const, label: "O hóspede leu e aceitou o termo de hospedagem e as regras da propriedade." },
                        { key: "signatureConfirmed" as const, label: "A ficha de registro foi assinada pelo hóspede titular." },
                        { key: "accessDelivered" as const, label: "Confirmo a entrega das chaves/cartões e das orientações de acesso." },
                      ].map((item) => <label key={item.key} className="flex items-start gap-3 cursor-pointer"><Checkbox checked={form[item.key]} onCheckedChange={(checked) => update(item.key, checked === true)} className="mt-0.5" /><span className="text-sm text-foreground leading-relaxed">{item.label}</span></label>)}
                    </section>
                    <section className="space-y-2"><Label htmlFor="checkin-notes">Observações internas do check-in</Label><Textarea id="checkin-notes" rows={3} placeholder="Registre solicitações, ocorrências ou orientações relevantes..." value={form.notes} onChange={(event) => update("notes", event.target.value)} /></section>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-background p-4 flex items-center justify-between gap-3">
          {completed ? (
            <><p className="text-xs text-muted-foreground hidden sm:block">A reserva agora está com status “Check-in”.</p><Button onClick={() => onOpenChange(false)} className="gap-2"><CheckCircle2 className="w-4 h-4" />Concluir atendimento</Button></>
          ) : (
            <><Button variant="outline" onClick={() => step === 1 ? onOpenChange(false) : goToStep(step - 1)} className="gap-2">{step > 1 && <ChevronLeft className="w-4 h-4" />}{step === 1 ? "Cancelar" : "Voltar"}</Button><div className="flex items-center gap-3"><p className="text-xs text-muted-foreground hidden lg:block">Etapa {step} de 5 • {steps[step - 1].label}</p>{step < 5 ? <Button onClick={() => goToStep(step + 1)} className="gap-2">Continuar<ChevronRight className="w-4 h-4" /></Button> : <Button variant="success" onClick={finishCheckIn} className="gap-2"><DoorOpen className="w-4 h-4" />Confirmar check-in</Button>}</div></>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
