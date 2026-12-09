import { useMemo, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import {
  MapPin, Calendar, CalendarDays, CalendarRange, User, Mail, Phone, Brush, Briefcase, Building,
  Pencil, FileText, TrendingUp, Copy, Navigation, Lightbulb, CheckCircle2, AlertTriangle, BedDouble, DollarSign, Percent,
} from "lucide-react";

type Cfg = { label: string; icon: React.ComponentType<any>; color: string; bgColor: string };
export interface DetailProperty {
  id: string; name: string; type: string; address: string; units: number; occupancy: number;
  owner?: { name: string; email: string; phone: string; commission: number };
  rates: { daily: number; weekly: number; monthly: number };
  amenities: string[];
  services: { cleaning: string; coworking: boolean; rooftop: boolean };
  status: "active" | "maintenance" | "inactive";
}
export interface DetailContract { id: string; propertyId: string; guestName: string; type: string; startDate: string; endDate: string; value: number; status: string }

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  property: DetailProperty | null;
  contracts: DetailContract[];
  typeConfig: Record<string, Cfg>;
  amenityIcons: Record<string, React.ComponentType<any>>;
  onEdit: () => void;
  onCleaning: () => void;
  onOwnerReport: () => void;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const cleaningLabel: Record<string, string> = { "per-stay": "A cada estadia", weekly: "Semanal", biweekly: "Quinzenal", monthly: "Mensal" };
const amenityLabel: Record<string, string> = { wifi: "Wi-Fi", pool: "Piscina", gym: "Academia", parking: "Estacionamento", restaurant: "Restaurante", rooftop: "Rooftop", kitchenette: "Cozinha", concierge: "Concierge", bbq: "Churrasqueira", "beach-access": "Acesso à praia" };
const statusCfg = { active: { label: "Ativa", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" }, maintenance: { label: "Manutenção", cls: "bg-amber-500/20 text-amber-300 border-amber-500/30" }, inactive: { label: "Inativa", cls: "bg-white/10 text-white/70 border-white/20" } };

export default function PropertyDetailSheet({ open, onOpenChange, property: p, contracts, typeConfig, amenityIcons, onEdit, onCleaning, onOwnerReport }: Props) {
  const [nights, setNights] = useState([7]);
  const [occTarget, setOccTarget] = useState<number[] | null>(null);

  const calc = useMemo(() => {
    if (!p) return null;
    const n = nights[0];
    const best = n >= 30 ? { label: "Mensal", total: (p.rates.monthly / 30) * n } : n >= 7 ? { label: "Semanal", total: (p.rates.weekly / 7) * n } : { label: "Diária", total: p.rates.daily * n };
    const full = p.rates.daily * n;
    const occ = (occTarget?.[0] ?? p.occupancy) / 100;
    const monthRevenue = p.units * occ * 30 * p.rates.daily;
    const ownerShare = p.owner ? monthRevenue * (1 - p.owner.commission / 100) : 0;
    const occupied = Math.round(p.units * (p.occupancy / 100));
    const weeklyDisc = p.rates.daily > 0 ? 100 - (p.rates.weekly / (p.rates.daily * 7)) * 100 : 0;
    const monthlyDisc = p.rates.daily > 0 ? 100 - (p.rates.monthly / (p.rates.daily * 30)) * 100 : 0;
    return { n, best, discount: full - best.total, monthRevenue, ownerShare, occupied, revpar: p.rates.daily * (p.occupancy / 100), weeklyDisc, monthlyDisc };
  }, [p, nights, occTarget]);

  const cfg = p ? typeConfig[p.type] || Object.values(typeConfig)[0] : null;
  const TypeIcon = cfg?.icon || Building;
  const myContracts = p ? contracts.filter((c) => String(c.propertyId) === String(p.id)) : [];
  const insights: { ok: boolean; text: string }[] = p && calc
    ? [
        p.occupancy >= 80
          ? { ok: true, text: `Ocupação alta (${p.occupancy}%): considere subir a diária em 5–10%.` }
          : { ok: false, text: `Ocupação de ${p.occupancy}%: uma promoção de meio de semana pode ajudar.` },
        calc.monthlyDisc > 35
          ? { ok: false, text: `Desconto mensal de ${calc.monthlyDisc.toFixed(0)}% está agressivo.` }
          : { ok: true, text: `Desconto mensal de ${calc.monthlyDisc.toFixed(0)}% está saudável para Long Stay.` },
        p.services.coworking
          ? { ok: true, text: "Coworking ativo: destaque para nômades digitais." }
          : { ok: false, text: "Sem coworking: oferecer atrai hóspedes de longa estadia." },
      ]
    : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col gap-0 overflow-hidden">
        {!p || !calc || !cfg ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-muted-foreground">
            <SheetTitle className="sr-only">Propriedade</SheetTitle>
            Carregando propriedade…
          </div>
        ) : (
        <>
        {/* Header */}
        <div className="relative bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-800 text-white p-6 pb-5 shrink-0">
          <div className="flex items-start gap-4 pr-8">
            <div className={`h-14 w-14 rounded-2xl ${cfg.bgColor} flex items-center justify-center ring-1 ring-white/10 shrink-0`}>
              <TypeIcon className={`h-7 w-7 ${cfg.color}`} />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-2xl font-bold text-white truncate">{p.name}</SheetTitle>
              <SheetDescription className="text-white/60 flex items-center gap-1.5 mt-1 text-sm">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{p.address}</span>
              </SheetDescription>
              <div className="flex flex-wrap gap-2 mt-3">
                <Badge className={`${cfg.bgColor} ${cfg.color} border-0`}>{cfg.label}</Badge>
                <Badge variant="outline" className={statusCfg[p.status].cls}>{statusCfg[p.status].label}</Badge>
                {p.owner && <Badge variant="outline" className="border-white/20 text-white/80">Com proprietário</Badge>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 mt-5">
            {[
              { l: "Unidades", v: p.units },
              { l: "Ocupadas", v: calc.occupied },
              { l: "Ocupação", v: `${p.occupancy}%` },
              { l: "RevPAR", v: brl(calc.revpar) },
            ].map((k) => (
              <div key={k.l} className="rounded-xl bg-white/5 ring-1 ring-white/10 p-2.5 text-center">
                <p className="text-lg font-bold">{k.v}</p>
                <p className="text-[11px] text-white/50">{k.l}</p>
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-4 overflow-x-auto">
            <Button size="sm" variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />Editar</Button>
            <Button size="sm" variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0" onClick={onCleaning}><Brush className="h-3.5 w-3.5" />Limpeza</Button>
            <Button size="sm" variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0" onClick={() => window.open(`https://maps.google.com/?q=${encodeURIComponent(p.address)}`, "_blank")}><Navigation className="h-3.5 w-3.5" />Mapa</Button>
            <Button size="sm" variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0" onClick={() => { navigator.clipboard?.writeText(p.address); toast.success("Endereço copiado"); }}><Copy className="h-3.5 w-3.5" />Endereço</Button>
          </div>
        </div>

        <Tabs defaultValue="overview" className="flex-1 flex flex-col min-h-0">
          <TabsList className="mx-6 mt-4 grid grid-cols-4 shrink-0">
            <TabsTrigger value="overview">Visão Geral</TabsTrigger>
            <TabsTrigger value="rates">Tarifas</TabsTrigger>
            <TabsTrigger value="contracts">Contratos</TabsTrigger>
            <TabsTrigger value="owner">Proprietário</TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto px-6 py-4 scrollbar-thin">
            <TabsContent value="overview" className="mt-0 space-y-5">
              <section className="rounded-xl border bg-card p-4">
                <div className="flex justify-between text-sm mb-2"><span className="font-medium">Ocupação atual</span><span className="text-muted-foreground">{calc.occupied}/{p.units} unidades</span></div>
                <Progress value={p.occupancy} className="h-2.5" />
                <p className="text-xs text-muted-foreground mt-2">{p.units - calc.occupied} unidades disponíveis hoje</p>
              </section>

              <section className="rounded-xl border bg-gradient-to-br from-primary/5 to-transparent p-4">
                <h4 className="font-semibold flex items-center gap-2 mb-3"><Lightbulb className="h-4 w-4 text-amber-500" />Sugestões inteligentes</h4>
                <ul className="space-y-2">
                  {insights.map((i) => (
                    <li key={i.text} className="flex gap-2 text-sm">
                      {i.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" /> : <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />}
                      {i.text}
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h4 className="font-semibold mb-3">Comodidades</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {p.amenities.map((a) => { const I = amenityIcons[a] || Building; return (
                    <div key={a} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm"><I className="h-4 w-4 text-primary" />{amenityLabel[a] || a}</div>
                  ); })}
                </div>
              </section>

              <section>
                <h4 className="font-semibold mb-3">Serviços</h4>
                <div className="grid sm:grid-cols-3 gap-2">
                  <div className="rounded-lg border p-3"><Brush className="h-4 w-4 text-sky-500 mb-1" /><p className="text-xs text-muted-foreground">Limpeza</p><p className="text-sm font-medium">{cleaningLabel[p.services.cleaning]}</p></div>
                  <div className="rounded-lg border p-3"><Briefcase className="h-4 w-4 text-violet-500 mb-1" /><p className="text-xs text-muted-foreground">Coworking</p><p className="text-sm font-medium">{p.services.coworking ? "Disponível" : "Não"}</p></div>
                  <div className="rounded-lg border p-3"><Building className="h-4 w-4 text-amber-500 mb-1" /><p className="text-xs text-muted-foreground">Rooftop</p><p className="text-sm font-medium">{p.services.rooftop ? "Disponível" : "Não"}</p></div>
                </div>
              </section>
            </TabsContent>

            <TabsContent value="rates" className="mt-0 space-y-5">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { l: "Diária", v: p.rates.daily, i: Calendar, c: "text-blue-500 bg-blue-500/10", d: null },
                  { l: "Semanal", v: p.rates.weekly, i: CalendarDays, c: "text-purple-500 bg-purple-500/10", d: calc.weeklyDisc },
                  { l: "Mensal", v: p.rates.monthly, i: CalendarRange, c: "text-amber-500 bg-amber-500/10", d: calc.monthlyDisc },
                ].map((r) => (
                  <div key={r.l} className="rounded-xl border p-3">
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${r.c}`}><r.i className="h-4 w-4" /></div>
                    <p className="text-lg font-bold mt-2">{brl(r.v)}</p>
                    <p className="text-xs text-muted-foreground">{r.l}{r.d !== null && ` · −${r.d.toFixed(0)}%`}</p>
                  </div>
                ))}
              </div>

              <section className="rounded-xl border p-4 space-y-4">
                <h4 className="font-semibold flex items-center gap-2"><BedDouble className="h-4 w-4" />Simulador de estadia</h4>
                <div>
                  <div className="flex justify-between text-sm mb-2"><span>Noites</span><span className="font-semibold">{calc.n}</span></div>
                  <Slider min={1} max={90} step={1} value={nights} onValueChange={setNights} />
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-muted/50 p-3"><p className="text-muted-foreground text-xs">Tarifa aplicada</p><p className="font-semibold">{calc.best.label}</p></div>
                  <div className="rounded-lg bg-muted/50 p-3"><p className="text-muted-foreground text-xs">Total</p><p className="font-semibold">{brl(calc.best.total)}</p></div>
                </div>
                {calc.discount > 0 && <p className="text-sm text-emerald-600 dark:text-emerald-400">Hóspede economiza {brl(calc.discount)} em relação à diária cheia.</p>}
              </section>

              <section className="rounded-xl border p-4 space-y-4">
                <h4 className="font-semibold flex items-center gap-2"><TrendingUp className="h-4 w-4" />Projeção mensal de receita</h4>
                <div>
                  <div className="flex justify-between text-sm mb-2"><span>Ocupação simulada</span><span className="font-semibold">{occTarget?.[0] ?? p.occupancy}%</span></div>
                  <Slider min={10} max={100} step={1} value={occTarget ?? [p.occupancy]} onValueChange={setOccTarget} />
                </div>
                <p className="text-2xl font-bold">{brl(calc.monthRevenue)}</p>
                <p className="text-xs text-muted-foreground">Estimativa com base na diária e no número de unidades.</p>
              </section>
            </TabsContent>

            <TabsContent value="contracts" className="mt-0 space-y-3">
              {myContracts.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground"><FileText className="h-10 w-10 mx-auto mb-2 opacity-40" />Nenhum contrato nesta propriedade.</div>
              ) : myContracts.map((c) => (
                <div key={c.id} className="rounded-xl border p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{c.guestName}</p>
                    <p className="text-xs text-muted-foreground">{new Date(c.startDate).toLocaleDateString("pt-BR")} → {new Date(c.endDate).toLocaleDateString("pt-BR")}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold">{brl(c.value)}</p>
                    <Badge variant={c.status === "active" ? "default" : "secondary"}>{c.status === "active" ? "Ativo" : c.status === "pending" ? "Pendente" : "Expirado"}</Badge>
                  </div>
                </div>
              ))}
            </TabsContent>

            <TabsContent value="owner" className="mt-0 space-y-4">
              {!p.owner ? (
                <div className="text-center py-12 text-muted-foreground"><User className="h-10 w-10 mx-auto mb-2 opacity-40" />Propriedade própria, sem proprietário vinculado.</div>
              ) : (
                <>
                  <div className="rounded-xl border p-4 flex items-center gap-4">
                    <div className="h-12 w-12 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center">{p.owner.name.split(" ").map((s) => s[0]).slice(0, 2).join("")}</div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.owner.name}</p>
                      <p className="text-sm text-muted-foreground flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{p.owner.email}</p>
                      <p className="text-sm text-muted-foreground flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{p.owner.phone}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl border p-3"><Percent className="h-4 w-4 text-emerald-500 mb-1" /><p className="text-xs text-muted-foreground">Comissão</p><p className="font-bold">{p.owner.commission}%</p></div>
                    <div className="rounded-xl border p-3"><DollarSign className="h-4 w-4 text-primary mb-1" /><p className="text-xs text-muted-foreground">Repasse/mês</p><p className="font-bold">{brl(calc.ownerShare)}</p></div>
                    <div className="rounded-xl border p-3"><TrendingUp className="h-4 w-4 text-amber-500 mb-1" /><p className="text-xs text-muted-foreground">Sua receita</p><p className="font-bold">{brl(calc.monthRevenue - calc.ownerShare)}</p></div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => window.open(`mailto:${p.owner!.email}`)}><Mail className="h-4 w-4" />E-mail</Button>
                    <Button variant="outline" className="flex-1" onClick={() => window.open(`https://wa.me/55${p.owner!.phone.replace(/\D/g, "")}`, "_blank")}><Phone className="h-4 w-4" />WhatsApp</Button>
                    <Button className="flex-1" onClick={onOwnerReport}><FileText className="h-4 w-4" />Relatório</Button>
                  </div>
                </>
              )}
            </TabsContent>
          </div>
        </Tabs>

        <div className="border-t p-4 flex gap-2 justify-end shrink-0 bg-background">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button onClick={onEdit}><Pencil className="h-4 w-4" />Editar Propriedade</Button>
        </div>
        </>
        )}
      </SheetContent>
    </Sheet>
  );
}
