import { useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  AlertTriangle,
  BarChart3,
  BedDouble,
  Brush,
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Hash,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  PlusCircle,
  Sparkles,
  User,
  UserCheck,
  Users,
  Wrench,
  Ban,
  Eye,
  Ruler,
  Phone,
  ClipboardList,
} from "lucide-react";

export interface RoomSheetRoom {
  id: number;
  number: string;
  type: string;
  floor: number;
  capacity: number;
  beds: string;
  amenities: string[];
  status: string;
  originalStatus?: string;
  propertyId: number;
  guest?: {
    name: string;
    phone: string;
    checkIn: string;
    checkOut: string;
    stayType: string;
    contractValue?: number;
  } | null;
  rates: {
    daily: number;
    weekly: number;
    monthly: number;
  };
  view?: string;
  name?: string;
  sizeM2?: number;
  roomTypeId?: number;
  activeTask?: any;
}

export interface RoomSheetProperty {
  id: number;
  name: string;
  type: string;
}

interface Props {
  open: boolean;
  room: RoomSheetRoom | null;
  property?: RoomSheetProperty | null;
  upcomingReservations?: any[];
  amenities?: string[];
  loadingUpcoming?: boolean;
  loadingDetails?: boolean;
  onOpenChange: (open: boolean) => void;
  onStatusUpdated?: (unitId: number, status: string) => void;
  onEdit?: () => void;
  onCreateTask?: () => void;
  onNewReservation?: () => void;
  onOpenDashboard?: () => void;
}

const brl = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (d?: string) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("pt-BR");
};

const stayLabels: Record<string, string> = {
  daily: "Diária",
  weekly: "Semanal",
  monthly: "Mensal",
  "long-stay": "Long Stay",
};

const statusMeta: Record<
  string,
  { label: string; icon: typeof CheckCircle2; color: string; bg: string; hint: string }
> = {
  available: {
    label: "Limpo / Disponível",
    icon: UserCheck,
    color: "text-emerald-500",
    bg: "bg-emerald-500/10 border-emerald-500/30",
    hint: "Pronto para vender ou hospedar",
  },
  checkout: {
    label: "Sujo / Check-out",
    icon: Clock,
    color: "text-amber-500",
    bg: "bg-amber-500/10 border-amber-500/30",
    hint: "Aguardando limpeza após saída",
  },
  cleaning: {
    label: "Em limpeza",
    icon: Sparkles,
    color: "text-orange-500",
    bg: "bg-orange-500/10 border-orange-500/30",
    hint: "Equipe de governança atuando",
  },
  arrangement: {
    label: "Arrumação",
    icon: Brush,
    color: "text-purple-500",
    bg: "bg-purple-500/10 border-purple-500/30",
    hint: "Troca de enxoval / inspeção leve",
  },
  maintenance: {
    label: "Manutenção",
    icon: Wrench,
    color: "text-red-500",
    bg: "bg-red-500/10 border-red-500/30",
    hint: "Bloqueado por reparo ou avaria",
  },
  blocked: {
    label: "Bloqueado",
    icon: Ban,
    color: "text-muted-foreground",
    bg: "bg-muted border-border",
    hint: "Indisponível para venda",
  },
  occupied: {
    label: "Ocupado",
    icon: User,
    color: "text-blue-500",
    bg: "bg-blue-500/10 border-blue-500/30",
    hint: "Com hóspede na unidade",
  },
};

/** Status que a governança pode gravar diretamente na unidade */
const housekeepingStatuses = ["available", "checkout", "cleaning", "arrangement", "maintenance", "blocked"] as const;

export function RoomDetailSheet({
  open,
  room,
  property,
  upcomingReservations = [],
  amenities,
  loadingUpcoming,
  loadingDetails,
  onOpenChange,
  onStatusUpdated,
  onEdit,
  onCreateTask,
  onNewReservation,
  onOpenDashboard,
}: Props) {
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);

  useEffect(() => {
    if (open && room) setLocalStatus(null);
  }, [open, room?.id, room?.status]);

  const displayedStatus = localStatus || room?.status || "available";
  const meta = statusMeta[displayedStatus] || statusMeta.available;
  const StatusIcon = meta.icon;
  const amenityList = amenities?.length ? amenities : room?.amenities || [];

  const housekeepingCurrent = useMemo(() => {
    if (housekeepingStatuses.includes(displayedStatus as (typeof housekeepingStatuses)[number])) {
      return displayedStatus;
    }
    // Ocupado: governança edita o status operacional base (limpo/sujo/etc.)
    return room?.originalStatus && housekeepingStatuses.includes(room.originalStatus as any)
      ? room.originalStatus
      : "available";
  }, [displayedStatus, room?.originalStatus]);

  const updateHousekeepingStatus = async (status: string) => {
    if (!room) return;
    if (status === housekeepingCurrent && !localStatus) {
      toast.message("Status já aplicado nesta unidade.");
      return;
    }
    setUpdatingStatus(status);
    try {
      const res = await api.updateUnit(room.id, { status });
      if (!res.success) {
        toast.error((res as any).error?.message || "Não foi possível atualizar o status.");
        return;
      }
      setLocalStatus(status);
      onStatusUpdated?.(room.id, status);
      toast.success(`Unidade ${room.number}: ${statusMeta[status]?.label || status}`);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao atualizar status da unidade.");
    } finally {
      setUpdatingStatus(null);
    }
  };

  if (!room) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col gap-0 overflow-hidden [&>button]:z-20 [&>button]:text-white [&>button]:hover:bg-white/10"
      >
        <div className="relative shrink-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 text-white px-6 py-5 overflow-hidden">
          <div className="absolute -right-10 -top-16 w-56 h-56 rounded-full bg-white/5" />
          <div className="relative pr-8">
            <div className="flex items-center gap-2 text-xs text-white/70 mb-2">
              <Hash className="w-3.5 h-3.5" />
              <span>ID {room.id}</span>
              <span className="opacity-50">•</span>
              <span>{property?.name || "Propriedade"}</span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <SheetTitle className="text-2xl font-bold text-white">
                  Unidade {room.number}
                </SheetTitle>
                <SheetDescription className="text-white/75 mt-1">
                  {room.type}
                  {room.name ? ` • ${room.name}` : ""} • {room.floor}º andar
                </SheetDescription>
              </div>
              <Badge className={cn("border gap-1.5", meta.bg, meta.color)}>
                <StatusIcon className="w-3.5 h-3.5" />
                {meta.label}
              </Badge>
            </div>

            <div className="grid grid-cols-4 gap-2 mt-5">
              {[
                { icon: Users, label: "Capacidade", value: room.capacity },
                { icon: BedDouble, label: "Camas", value: room.beds },
                { icon: Building2, label: "Andar", value: `${room.floor}º` },
                { icon: Ruler, label: "Área", value: room.sizeM2 ? `${room.sizeM2} m²` : "—" },
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-white/10 border border-white/10 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-white/70">
                    <item.icon className="w-3 h-3" />
                    {item.label}
                  </div>
                  <p className="font-semibold text-sm mt-0.5 truncate">{item.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <Tabs defaultValue="governanca" className="flex-1 flex flex-col min-h-0">
          <TabsList className="mx-4 mt-3 grid grid-cols-4">
            <TabsTrigger value="governanca">Governança</TabsTrigger>
            <TabsTrigger value="resumo">Resumo</TabsTrigger>
            <TabsTrigger value="hospede">Hóspede</TabsTrigger>
            <TabsTrigger value="reservas">Reservas</TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto px-4 py-4">
            <TabsContent value="governanca" className="mt-0 space-y-4">
              <section className="rounded-2xl border border-border p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-primary" />
                      Status operacional
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      Atualize limpeza, manutenção e bloqueio sem sair do mapa.
                    </p>
                  </div>
                  {updatingStatus && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {housekeepingStatuses.map((status) => {
                    const s = statusMeta[status];
                    const Icon = s.icon;
                    const active = housekeepingCurrent === status;
                    const busy = updatingStatus === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        disabled={!!updatingStatus}
                        onClick={() => void updateHousekeepingStatus(status)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition",
                          active ? s.bg : "border-border hover:bg-muted/40",
                          !!updatingStatus && "opacity-70",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          {busy ? (
                            <Loader2 className={cn("w-4 h-4 animate-spin", s.color)} />
                          ) : (
                            <Icon className={cn("w-4 h-4", s.color)} />
                          )}
                          <span className="text-sm font-semibold">{s.label}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{s.hint}</p>
                      </button>
                    );
                  })}
                </div>

                {room.guest && displayedStatus === "occupied" && (
                  <p className="text-xs text-muted-foreground mt-3 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                    Há hóspede na unidade. O mapa continua mostrando ocupado; o status de governança fica registrado para a saída.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-border p-4 space-y-3">
                <h3 className="text-sm font-semibold">Atalhos do dia a dia</h3>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="justify-start gap-2 h-auto py-3"
                    disabled={!!updatingStatus}
                    onClick={() => void updateHousekeepingStatus("available")}
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-left">
                      <span className="block text-sm">Marcar limpo</span>
                      <span className="block text-[11px] text-muted-foreground font-normal">Liberar para venda</span>
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="justify-start gap-2 h-auto py-3"
                    disabled={!!updatingStatus}
                    onClick={() => void updateHousekeepingStatus("checkout")}
                  >
                    <Clock className="w-4 h-4 text-amber-500" />
                    <span className="text-left">
                      <span className="block text-sm">Marcar sujo</span>
                      <span className="block text-[11px] text-muted-foreground font-normal">Pós check-out</span>
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="justify-start gap-2 h-auto py-3"
                    disabled={!!updatingStatus}
                    onClick={() => void updateHousekeepingStatus("maintenance")}
                  >
                    <Wrench className="w-4 h-4 text-red-500" />
                    <span className="text-left">
                      <span className="block text-sm">Em manutenção</span>
                      <span className="block text-[11px] text-muted-foreground font-normal">Tirar da venda</span>
                    </span>
                  </Button>
                  <Button variant="outline" className="justify-start gap-2 h-auto py-3" onClick={onCreateTask}>
                    <Plus className="w-4 h-4 text-primary" />
                    <span className="text-left">
                      <span className="block text-sm">Criar tarefa</span>
                      <span className="block text-[11px] text-muted-foreground font-normal">Limpeza ou reparo</span>
                    </span>
                  </Button>
                </div>
              </section>

              {room.activeTask && (
                <section className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4">
                  <h3 className="text-sm font-semibold flex items-center gap-2 text-orange-600">
                    <Sparkles className="w-4 h-4" />
                    Tarefa ativa
                  </h3>
                  <p className="text-sm mt-2 font-medium">
                    {room.activeTask.title || room.activeTask.category || "Tarefa de governança"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Status: {room.activeTask.status || "pendente"}
                    {room.activeTask.assigneeName ? ` • ${room.activeTask.assigneeName}` : ""}
                  </p>
                </section>
              )}
            </TabsContent>

            <TabsContent value="resumo" className="mt-0 space-y-4">
              <section className="rounded-2xl border border-border p-4 space-y-3 text-sm">
                <h3 className="font-semibold mb-1">Tarifas</h3>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Diária</span>
                  <span className="font-medium">{brl(room.rates.daily)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Semanal</span>
                  <span className="font-medium">{brl(room.rates.weekly)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Mensal</span>
                  <span className="font-medium">{brl(room.rates.monthly)}</span>
                </div>
                {(room.view || room.sizeM2) && (
                  <>
                    <Separator />
                    {room.view && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5" /> Vista
                        </span>
                        <span className="font-medium capitalize">{room.view}</span>
                      </div>
                    )}
                  </>
                )}
              </section>

              <section className="rounded-2xl border border-border p-4">
                <h3 className="text-sm font-semibold flex items-center gap-2 mb-3">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Comodidades
                </h3>
                {loadingDetails ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Carregando…
                  </div>
                ) : amenityList.length ? (
                  <div className="flex flex-wrap gap-2">
                    {amenityList.map((amenity) => (
                      <Badge key={amenity} variant="secondary" className="px-3 py-1">
                        {amenity}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Nenhuma comodidade registrada.</p>
                )}
              </section>

              <section className="rounded-2xl border border-dashed border-border p-4 bg-muted/20">
                <h3 className="text-sm font-semibold mb-2">Sugestões para o dia a dia</h3>
                <ul className="text-xs text-muted-foreground space-y-1.5 list-disc pl-4">
                  <li>Histórico de limpezas e tempo médio por unidade</li>
                  <li>Checklist de inspeção (frigo, amenities, AV)</li>
                  <li>Foto do “antes/depois” da governança</li>
                  <li>Bloqueio rápido por OTA / overbooking</li>
                  <li>Notas internas da unidade (barulho, preferências)</li>
                </ul>
              </section>
            </TabsContent>

            <TabsContent value="hospede" className="mt-0 space-y-4">
              {room.guest ? (
                <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Hóspede atual</p>
                      <h3 className="text-lg font-bold">{room.guest.name}</h3>
                      <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-1">
                        <Phone className="w-3.5 h-3.5" />
                        {room.guest.phone || "Sem telefone"}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {stayLabels[room.guest.stayType] || room.guest.stayType}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-background/70 border border-border p-3">
                      <p className="text-xs text-muted-foreground mb-1">Check-in</p>
                      <p className="font-medium flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-primary" />
                        {fmtDate(room.guest.checkIn)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-background/70 border border-border p-3">
                      <p className="text-xs text-muted-foreground mb-1">Check-out</p>
                      <p className="font-medium flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-primary" />
                        {fmtDate(room.guest.checkOut)}
                      </p>
                    </div>
                  </div>

                  {room.guest.contractValue != null && (
                    <div className="flex justify-between text-sm pt-1">
                      <span className="text-muted-foreground">Valor da reserva</span>
                      <span className="font-bold text-primary">{brl(Number(room.guest.contractValue))}</span>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1 gap-2"
                      disabled={!room.guest.phone}
                      onClick={() =>
                        window.open(`https://wa.me/55${room.guest!.phone.replace(/\D/g, "")}`, "_blank")
                      }
                    >
                      <MessageCircle className="w-4 h-4" />
                      WhatsApp
                    </Button>
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl border border-border p-6 text-center">
                  <UserCheck className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                  <p className="font-medium">Unidade sem hóspede no momento</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Você pode criar uma reserva ou liberar a unidade na aba Governança.
                  </p>
                  <Button className="mt-4 gap-2" onClick={onNewReservation}>
                    <PlusCircle className="w-4 h-4" />
                    Nova reserva
                  </Button>
                </section>
              )}
            </TabsContent>

            <TabsContent value="reservas" className="mt-0 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-primary" />
                Próximas reservas
              </h3>
              {loadingUpcoming ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span className="text-sm">Carregando…</span>
                </div>
              ) : !upcomingReservations.length ? (
                <p className="text-sm text-muted-foreground py-6 px-4 rounded-xl bg-muted/30 border border-border/50">
                  Nenhuma reserva confirmada para as próximas datas nesta unidade.
                </p>
              ) : (
                upcomingReservations.map((res: any) => {
                  const guestName =
                    res.guest?.firstName != null || res.guest?.lastName != null
                      ? [res.guest?.firstName, res.guest?.lastName].filter(Boolean).join(" ").trim()
                      : res.guest?.name || res.guestName || "Hóspede";
                  const adults = Number(res.adults ?? 0) || 1;
                  const children = Number(res.children ?? 0) || 0;
                  const totalGuests = adults + children;
                  const totalAmount = res.totalAmount ?? res.total_amount ?? 0;
                  const paidAmount = res.paidAmount ?? res.paid_amount ?? 0;
                  const protocol = res.reservationNumber ?? res.reservation_number ?? res.id;
                  return (
                    <div key={res.id} className="p-4 rounded-xl border border-border bg-card">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded">
                              {protocol}
                            </span>
                            <Badge variant="secondary" className="text-[10px]">
                              {res.status === "confirmed"
                                ? "Confirmada"
                                : res.status === "pending"
                                  ? "Pendente"
                                  : res.status}
                            </Badge>
                          </div>
                          <p className="font-semibold truncate">{guestName}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {fmtDate(res.checkIn)} – {fmtDate(res.checkOut)}
                            </span>
                            <span className="flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" />
                              {totalGuests} {totalGuests === 1 ? "pessoa" : "pessoas"}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs text-muted-foreground">Total</p>
                          <p className="font-bold">{brl(Number(totalAmount))}</p>
                          {paidAmount > 0 && (
                            <p className="text-[10px] text-emerald-600 mt-0.5">Pago: {brl(Number(paidAmount))}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </TabsContent>
          </div>
        </Tabs>

        <div className="border-t border-border p-4 flex flex-wrap gap-2 bg-background">
          <Button variant="outline" className="flex-1 min-w-[110px] gap-1.5" onClick={onOpenDashboard}>
            <BarChart3 className="w-4 h-4" />
            Detalhes
          </Button>
          <Button variant="outline" className="flex-1 min-w-[110px] gap-1.5" onClick={onEdit}>
            <Pencil className="w-4 h-4" />
            Editar
          </Button>
          <Button variant="secondary" className="flex-1 min-w-[110px] gap-1.5" onClick={onCreateTask}>
            <Plus className="w-4 h-4" />
            Tarefa
          </Button>
          <Button className="flex-1 min-w-[110px] gap-1.5 bg-emerald-600 hover:bg-emerald-700" onClick={onNewReservation}>
            <PlusCircle className="w-4 h-4" />
            Reservar
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
