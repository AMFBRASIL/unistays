import { useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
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
import { api } from "@/lib/api";
import { printHtmlDocument } from "@/lib/printHtml";
import { ReservationSummaryModal } from "./ReservationSummaryModal";
import { SendReservationChannelsModal } from "./SendReservationChannelsModal";
import { CompletePaymentModal } from "./CompletePaymentModal";
import { ChannelManagerFlowModal } from "./ChannelManagerFlowModal";
import { CheckInSheet } from "./CheckInSheet";
import hotelLobby from "@/assets/website-hotel-lobby.jpg";
import {
  CalendarCheck,
  CalendarX,
  Mail,
  Phone,
  User,
  Clock,
  CreditCard,
  FileText,
  Moon,
  Users,
  BedDouble,
  MessageCircle,
  Printer,
  Pencil,
  Ban,
  LogIn,
  LogOut,
  Copy,
  CheckCircle2,
  Circle,
  Receipt,
  Star,
  MapPin,
  Globe,
  Hash,
  AlertTriangle,
  Sparkles,
  Send,
  Building2,
  Briefcase,
  Banknote,
  Radio,
  Loader2,
  Accessibility,
  Dog,
  Cigarette,
  Eye,
  ArrowUpFromLine,
  Percent,
} from "lucide-react";
import { toast } from "sonner";

/** Mantido para compatibilidade de imports externos */
export interface ReservationDetail {
  id: string;
  guest: string;
  email: string;
  phone: string;
  room: string;
  roomType: string;
  propertyType: string;
  stayType: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  status: string;
  amount: number;
  paid: number;
  channel: string;
  createdAt: string;
  contractValue?: number;
}

interface Props {
  reservationId: number | null;
  open: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onCheckIn?: () => void;
  onCheckOut?: () => void;
  onCancelled?: () => void;
  /** Increment to force reload while the sheet stays open */
  refreshKey?: number;
  statusConfig: Record<string, { label: string; className: string }>;
}

const brl = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const toDateOnly = (d?: string | null) => {
  if (!d) return "";
  return String(d).slice(0, 10);
};

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => {
  if (!d) return "—";
  return new Date(`${toDateOnly(d)}T12:00:00`).toLocaleDateString("pt-BR", o);
};

const timelineSteps = ["pending", "confirmed", "checked_in", "checked_out"] as const;
const timelineLabels: Record<string, string> = {
  pending: "Reserva criada",
  confirmed: "Confirmada",
  checked_in: "Check-in",
  checked_out: "Check-out",
};

const normalizeStatus = (status?: string) => {
  if (status === "checkin") return "checked_in";
  if (status === "checkout") return "checked_out";
  return status || "pending";
};

export function ReservationDetailSheet({
  reservationId,
  open,
  onClose,
  onEdit,
  onCheckIn,
  onCheckOut,
  onCancelled,
  refreshKey = 0,
  statusConfig,
}: Props) {
  const [reservation, setReservation] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [channelOpen, setChannelOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [printingContract, setPrintingContract] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);

  const loadReservation = async () => {
    if (!reservationId) return;
    setLoading(true);
    try {
      const res = await api.getReservationById(Number(reservationId));
      if (res.success && (res.data as any)?.reservation) {
        setReservation((res.data as any).reservation);
      } else {
        toast.error("Não foi possível carregar a reserva.");
        setReservation(null);
      }
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar detalhes da reserva.");
      setReservation(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && reservationId) {
      void loadReservation();
    }
    if (!open) {
      setReservation(null);
      setCheckInOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reservationId, refreshKey]);

  const mapped = useMemo(() => {
    if (!reservation) return null;
    const status = normalizeStatus(reservation.status);
    const guestName =
      [reservation.guest?.firstName, reservation.guest?.lastName].filter(Boolean).join(" ").trim() ||
      reservation.guest?.name ||
      "Hóspede";
    const nights = Number(reservation.nights) || 0;
    const amount = Number(reservation.totalAmount) || 0;
    const paid = Number(reservation.paidAmount) || 0;
    const commission = Number(reservation.commissionAmount ?? reservation.commission_amount ?? 0) || 0;
    const guests = Number(reservation.adults || 0) + Number(reservation.children || 0) || 1;

    return {
      id: String(reservation.reservationNumber || reservation.id),
      dbId: Number(reservation.id),
      guest: guestName,
      email: reservation.guest?.email || "",
      phone: reservation.guest?.phone || "",
      room: reservation.unit?.number || "—",
      roomType: reservation.unit?.roomType?.name || "—",
      propertyName: reservation.property?.name || "—",
      propertyType: reservation.property?.type || "",
      checkIn: toDateOnly(reservation.checkIn),
      checkOut: toDateOnly(reservation.checkOut),
      checkInTime: reservation.checkInTime || "14:00",
      checkOutTime: reservation.checkOutTime || "12:00",
      nights,
      guests,
      adults: Number(reservation.adults) || 1,
      children: Number(reservation.children) || 0,
      status,
      amount,
      paid,
      commission,
      remaining: Math.max(0, amount - paid - commission),
      channel: reservation.channel || "Direto",
      bookingSource: reservation.bookingSource || "",
      createdAt: toDateOnly(reservation.createdAt) || toDateOnly(reservation.checkIn),
      creatorName: reservation.creator?.name || "Sistema",
      guestNotes: reservation.guest?.notes || reservation.guestNotes || "",
      internalNotes: reservation.internalNotes || "",
      paymentNotes: reservation.paymentNotes || "",
      purposeOfStay: reservation.purposeOfStay,
      isAgency: Boolean(reservation.isAgency),
      agencyName: reservation.agencyName,
      externalId: reservation.externalId,
      voucherNumber: reservation.voucherNumber,
      agencyCommission: reservation.agencyCommission,
      discount: Number(reservation.discount) || 0,
      discountType: reservation.discountType,
      taxes: Number(reservation.taxes) || 0,
      baseRate: Number(reservation.baseRate) || 0,
      paymentMethod: reservation.paymentMethod,
      paymentStatus: reservation.paymentStatus,
      installments: reservation.installments || 1,
      depositAmount: Number(reservation.depositAmount) || 0,
      depositPaid: Boolean(reservation.depositPaid),
      items: Array.isArray(reservation.items) ? reservation.items : [],
      accompanyingGuests: Array.isArray(reservation.accompanyingGuests)
        ? reservation.accompanyingGuests
        : [],
      guestDoc: reservation.guest?.documentNumber || "",
      guestAddress: [reservation.guest?.address, reservation.guest?.city, reservation.guest?.state, reservation.guest?.zipCode]
        .filter(Boolean)
        .join(", "),
      guestTier: reservation.guest?.tier || "Bronze",
      guestStays: reservation.guest?.totalStays || 0,
      guestOccupation: reservation.guest?.occupation || "",
      guestCompany: reservation.guest?.companyName || "",
      emergencyName: reservation.guest?.emergencyContactName || "",
      emergencyPhone: reservation.guest?.emergencyContactPhone || "",
      floorPreference: reservation.floorPreference,
      viewPreference: reservation.viewPreference,
      smokingPreference: reservation.smokingPreference,
      accessibilityNeeds: reservation.accessibilityNeeds,
      accessibilityNotes: reservation.accessibilityNotes,
      petDetails: reservation.petDetails,
      unitFloor: reservation.unit?.floor,
      unitView: reservation.unit?.view,
      ratePlan: reservation.ratePlan,
      cardBrand: reservation.cardBrand,
      cardTransactionId: reservation.cardTransactionId,
      cardAuthCode: reservation.cardAuthCode,
      cardMachineId: reservation.cardMachineId,
      breakfast: reservation.breakfast,
      parking: reservation.parking,
      airportTransfer: reservation.airportTransfer,
      latecheckout: reservation.latecheckout,
      earlyCheckin: reservation.earlyCheckin,
      spa: reservation.spa,
      laundry: reservation.laundry,
      petFriendly: reservation.petFriendly,
      infants: reservation.infants,
      guestId: reservation.guest?.id,
      raw: reservation,
    };
  }, [reservation]);

  const stepIdx = useMemo(() => {
    if (!mapped) return -1;
    if (mapped.status === "cancelled") return -1;
    const idx = timelineSteps.indexOf(mapped.status as (typeof timelineSteps)[number]);
    return idx >= 0 ? idx : mapped.status === "confirmed" ? 1 : 0;
  }, [mapped]);

  const daysToArrival = useMemo(() => {
    if (!mapped?.checkIn) return null;
    return Math.ceil((new Date(mapped.checkIn).getTime() - Date.now()) / 86400000);
  }, [mapped]);

  const copy = (t: string) => {
    if (!t) return;
    navigator.clipboard?.writeText(t);
    toast.success("Copiado!");
  };

  const handlePrintContract = async () => {
    if (!mapped?.dbId) return;
    try {
      setPrintingContract(true);
      const response = await api.getReservationContractHtml(mapped.dbId);
      if (!response.success || !response.data?.html) {
        toast.error(response.error?.message || "Não foi possível gerar o contrato.");
        return;
      }
      const printed = printHtmlDocument(response.data.html);
      if (!printed) toast.error("Não foi possível abrir a visualização de impressão.");
    } catch (e) {
      console.error(e);
      toast.error("Erro ao imprimir contrato da reserva.");
    } finally {
      setPrintingContract(false);
    }
  };

  const initials = mapped?.guest
    ? mapped.guest
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "—";

  const statusMeta = mapped
    ? statusConfig[mapped.status] ||
      statusConfig[normalizeStatus(mapped.status)] || {
        label: mapped.status,
        className: "bg-muted text-muted-foreground",
      }
    : null;

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col gap-0 overflow-hidden">
          {loading || !mapped ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8">
              <SheetTitle className="sr-only">Carregando reserva</SheetTitle>
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Carregando detalhes…</p>
            </div>
          ) : (
            <>
              <div className="relative text-white overflow-hidden">
                <img src={hotelLobby} alt="" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-br from-slate-950/90 via-slate-900/80 to-primary/70" />
                <div className="relative px-6 pt-6 pb-5">
                  <div className="flex items-center gap-2 text-xs text-white/80 mb-3">
                    <Hash className="w-3.5 h-3.5" />
                    <button
                      type="button"
                      onClick={() => copy(mapped.id)}
                      className="font-mono hover:underline flex items-center gap-1"
                    >
                      {mapped.id}
                      <Copy className="w-3 h-3" />
                    </button>
                    <span className="opacity-60">•</span>
                    <span>
                      Criada em {fmt(mapped.createdAt, { day: "2-digit", month: "short", year: "numeric" })}
                    </span>
                    <span className="opacity-60">•</span>
                    <span>Por {mapped.creatorName}</span>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center text-xl font-bold ring-2 ring-white/25">
                      {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <SheetTitle className="text-2xl font-bold text-white truncate">{mapped.guest}</SheetTitle>
                      <SheetDescription className="text-white/80 text-sm mt-0.5">
                        Unidade {mapped.room} • {mapped.roomType} • {mapped.propertyName}
                      </SheetDescription>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {statusMeta ? (
                          <span
                            className={cn(
                              "px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white",
                              statusMeta.className,
                            )}
                          >
                            {statusMeta.label}
                          </span>
                        ) : null}
                        <Badge className="bg-white/20 text-white border-0 hover:bg-white/30">{mapped.channel}</Badge>
                        {mapped.propertyType ? (
                          <Badge className="bg-white/20 text-white border-0 hover:bg-white/30 capitalize">
                            {mapped.propertyType}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-5">
                    {[
                      { icon: Moon, label: "Noites", value: mapped.nights },
                      { icon: Users, label: "Hóspedes", value: mapped.guests },
                      { icon: Receipt, label: "Total", value: brl(mapped.amount) },
                      {
                        icon: CreditCard,
                        label: "Pago",
                        value: mapped.amount ? `${Math.round((mapped.paid / mapped.amount) * 100)}%` : "0%",
                      },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-xl bg-white/15 backdrop-blur px-3 py-2 border border-white/10"
                      >
                        <div className="flex items-center gap-1 text-[11px] text-white/80">
                          <s.icon className="w-3 h-3" />
                          {s.label}
                        </div>
                        <p className="font-bold text-sm mt-0.5 truncate">{s.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex gap-2 px-4 py-3 border-b border-border bg-muted/30 overflow-x-auto">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0"
                  onClick={() => window.open(`https://wa.me/55${mapped.phone.replace(/\D/g, "")}`, "_blank")}
                  disabled={!mapped.phone}
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0"
                  onClick={() => (window.location.href = `mailto:${mapped.email}`)}
                  disabled={!mapped.email}
                >
                  <Send className="w-4 h-4" />
                  E-mail
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => setVoucherOpen(true)}>
                  <Printer className="w-4 h-4" />
                  Voucher
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0"
                  onClick={() => void handlePrintContract()}
                  disabled={printingContract}
                >
                  {printingContract ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  Contrato
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => setSendOpen(true)}>
                  <Send className="w-4 h-4" />
                  Enviar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0"
                  onClick={() => {
                    onClose();
                    onEdit?.();
                  }}
                >
                  <Pencil className="w-4 h-4" />
                  Editar
                </Button>
              </div>

              <Tabs defaultValue="overview" className="flex-1 flex flex-col min-h-0">
                <TabsList className="mx-4 mt-3 grid grid-cols-4">
                  <TabsTrigger value="overview">Resumo</TabsTrigger>
                  <TabsTrigger value="guest">Hóspede</TabsTrigger>
                  <TabsTrigger value="unit">Unidade</TabsTrigger>
                  <TabsTrigger value="financial">Financeiro</TabsTrigger>
                </TabsList>

                <div className="flex-1 overflow-y-auto px-4 py-4">
                  <TabsContent value="overview" className="mt-0 space-y-4">
                    <section className="rounded-2xl border border-border p-4">
                      <h3 className="text-sm font-semibold mb-4">Andamento da reserva</h3>
                      {mapped.status === "cancelled" ? (
                        <div className="flex items-center gap-2 text-destructive text-sm">
                          <Ban className="w-4 h-4" />
                          Esta reserva foi cancelada.
                        </div>
                      ) : (
                        <div className="flex items-center">
                          {timelineSteps.map((s, i) => (
                            <div key={s} className="flex-1 flex items-center last:flex-none">
                              <div className="flex flex-col items-center gap-1.5">
                                <div
                                  className={cn(
                                    "w-8 h-8 rounded-full flex items-center justify-center",
                                    i <= stepIdx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                                  )}
                                >
                                  {i <= stepIdx ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                                </div>
                                <span
                                  className={cn(
                                    "text-[11px] whitespace-nowrap",
                                    i <= stepIdx ? "text-foreground font-medium" : "text-muted-foreground",
                                  )}
                                >
                                  {timelineLabels[s]}
                                </span>
                              </div>
                              {i < timelineSteps.length - 1 && (
                                <div className={cn("flex-1 h-0.5 mx-1 mb-5", i < stepIdx ? "bg-primary" : "bg-muted")} />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                      <div className="rounded-2xl bg-success/10 border border-success/20 p-4">
                        <div className="flex items-center gap-1.5 text-success text-xs font-semibold">
                          <CalendarCheck className="w-4 h-4" />
                          CHECK-IN
                        </div>
                        <p className="text-3xl font-bold mt-1">{fmt(mapped.checkIn, { day: "2-digit" })}</p>
                        <p className="text-sm text-muted-foreground capitalize">
                          {fmt(mapped.checkIn, { weekday: "long", month: "short" })}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="w-3 h-3" />a partir das {mapped.checkInTime}
                        </p>
                      </div>
                      <div className="flex flex-col items-center justify-center px-2">
                        <Moon className="w-5 h-5 text-primary" />
                        <span className="text-lg font-bold">{mapped.nights}</span>
                        <span className="text-[10px] text-muted-foreground">noites</span>
                      </div>
                      <div className="rounded-2xl bg-destructive/10 border border-destructive/20 p-4">
                        <div className="flex items-center gap-1.5 text-destructive text-xs font-semibold">
                          <CalendarX className="w-4 h-4" />
                          CHECK-OUT
                        </div>
                        <p className="text-3xl font-bold mt-1">{fmt(mapped.checkOut, { day: "2-digit" })}</p>
                        <p className="text-sm text-muted-foreground capitalize">
                          {fmt(mapped.checkOut, { weekday: "long", month: "short" })}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="w-3 h-3" />até as {mapped.checkOutTime}
                        </p>
                      </div>
                    </section>

                    {mapped.status === "confirmed" && daysToArrival != null && daysToArrival >= 0 && (
                      <div className="rounded-xl bg-primary/10 text-primary text-sm px-4 py-2.5 flex items-center gap-2">
                        <Sparkles className="w-4 h-4" />
                        {daysToArrival === 0 ? "Chegada prevista para hoje!" : `Chegada em ${daysToArrival} dia(s)`}
                      </div>
                    )}
                    {mapped.remaining > 0 && (
                      <div className="rounded-xl bg-warning/10 text-warning text-sm px-4 py-2.5 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" />
                        Saldo pendente de {brl(mapped.remaining)}
                      </div>
                    )}

                    <section className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-border p-4">
                        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-primary" />
                          Reserva
                        </h3>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Unidade</span>
                            <span className="font-medium">{mapped.room}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Categoria</span>
                            <span className="font-medium text-right">{mapped.roomType}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Propriedade</span>
                            <span className="font-medium text-right">{mapped.propertyName}</span>
                          </div>
                        </div>
                      </div>
                      <div className="rounded-2xl border border-border p-4">
                        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                          <Globe className="w-4 h-4 text-primary" />
                          Origem
                        </h3>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Canal</span>
                            <span className="font-medium">{mapped.channel}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Origem</span>
                            <span className="font-medium capitalize">{mapped.bookingSource || "—"}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted-foreground">Motivo</span>
                            <span className="font-medium capitalize">
                              {mapped.purposeOfStay === "leisure"
                                ? "Lazer"
                                : mapped.purposeOfStay === "business"
                                  ? "Negócios"
                                  : mapped.purposeOfStay || "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </section>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/20 p-4">
                        <h4 className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-1 flex items-center gap-2">
                          <FileText className="w-4 h-4" />
                          Observações do hóspede
                        </h4>
                        <p className="text-sm text-blue-700 dark:text-blue-200">
                          {mapped.guestNotes || "Nenhuma observação registrada."}
                        </p>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 p-4">
                        <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-1 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4" />
                          Notas internas
                        </h4>
                        <p className="text-sm text-amber-700 dark:text-amber-200">
                          {mapped.internalNotes || "Nenhuma nota interna."}
                        </p>
                      </div>
                    </div>

                    {mapped.isAgency && (
                      <div className="rounded-xl border border-purple-200 bg-purple-50 dark:bg-purple-950/20 p-4 space-y-2">
                        <h4 className="text-sm font-semibold text-purple-800 dark:text-purple-300 flex items-center gap-2">
                          <Briefcase className="w-4 h-4" />
                          Agência / OTA
                        </h4>
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <p className="text-xs text-muted-foreground">Agência</p>
                            <p className="font-medium">{mapped.agencyName || "—"}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">External ID</p>
                            <p className="font-mono text-xs">{mapped.externalId || "—"}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Voucher</p>
                            <p className="font-medium">{mapped.voucherNumber || "—"}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Comissão</p>
                            <p className="font-medium">
                              {mapped.agencyCommission != null ? `${mapped.agencyCommission}%` : "—"}
                              {mapped.commission > 0 ? ` (${brl(mapped.commission)})` : ""}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="guest" className="mt-0 space-y-4">
                    <section className="rounded-2xl border border-border p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-gradient-primary flex items-center justify-center font-bold text-primary-foreground">
                          {initials}
                        </div>
                        <div className="flex-1">
                          <p className="font-semibold">{mapped.guest}</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <Star className="w-3 h-3 text-warning fill-warning" />
                            {mapped.guestTier} • {mapped.guestStays} estadias
                          </p>
                        </div>
                      </div>
                      {[
                        { icon: Mail, label: "E-mail", value: mapped.email },
                        { icon: Phone, label: "Telefone", value: mapped.phone },
                        { icon: FileText, label: "Documento", value: mapped.guestDoc },
                        { icon: Briefcase, label: "Profissão", value: mapped.guestOccupation },
                        { icon: Building2, label: "Empresa", value: mapped.guestCompany },
                        { icon: MapPin, label: "Endereço", value: mapped.guestAddress },
                      ].map((f) => (
                        <div key={f.label} className="flex items-start justify-between gap-3 py-2 border-t border-border">
                          <span className="text-sm text-muted-foreground flex items-center gap-2">
                            <f.icon className="w-4 h-4" />
                            {f.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => copy(f.value)}
                            className="text-sm font-medium text-right hover:text-primary flex items-center gap-1 max-w-[60%]"
                          >
                            <span className="truncate">{f.value || "—"}</span>
                            {f.value ? <Copy className="w-3 h-3 opacity-50 shrink-0" /> : null}
                          </button>
                        </div>
                      ))}
                    </section>

                    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 p-4">
                      <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        Contato de emergência
                      </h3>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Nome</p>
                          <p className="font-medium">{mapped.emergencyName || "—"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Telefone</p>
                          <p className="font-medium">{mapped.emergencyPhone || "—"}</p>
                        </div>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-border p-4">
                      <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <Users className="w-4 h-4 text-primary" />
                        Acompanhantes
                      </h3>
                      {mapped.accompanyingGuests.length > 0 ? (
                        mapped.accompanyingGuests.map((g: any, i: number) => (
                          <div key={g.id || i} className="flex items-center gap-2 py-2 border-t border-border first:border-0 text-sm">
                            <User className="w-4 h-4 text-muted-foreground" />
                            {[g.firstName, g.lastName].filter(Boolean).join(" ") || g.name || `Acompanhante ${i + 1}`}
                          </div>
                        ))
                      ) : mapped.guests > 1 ? (
                        <p className="text-sm text-muted-foreground">
                          {mapped.guests - 1} acompanhante(s) — dados a preencher no check-in.
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground">Sem acompanhantes.</p>
                      )}
                    </section>
                  </TabsContent>

                  <TabsContent value="unit" className="mt-0 space-y-4">
                    <section className="rounded-2xl border border-border p-4">
                      <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <BedDouble className="w-4 h-4 text-primary" />
                        Acomodação
                      </h3>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Unidade</p>
                          <p className="font-bold text-lg">{mapped.room}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Categoria</p>
                          <p className="font-medium">{mapped.roomType}</p>
                        </div>
                        <div className="col-span-2">
                          <p className="text-xs text-muted-foreground">Propriedade</p>
                          <p className="font-medium">{mapped.propertyName}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Andar</p>
                          <p className="font-medium">{mapped.unitFloor || "Térreo"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Vista</p>
                          <p className="font-medium">{mapped.unitView || "Padrão"}</p>
                        </div>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 p-4">
                      <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-600" />
                        Preferências
                      </h3>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div className="flex items-center gap-2">
                          <ArrowUpFromLine className="w-4 h-4 text-amber-600" />
                          <div>
                            <p className="text-xs text-muted-foreground">Andar preferido</p>
                            <p className="font-medium capitalize">
                              {!mapped.floorPreference || mapped.floorPreference === "none"
                                ? "Sem preferência"
                                : mapped.floorPreference}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Eye className="w-4 h-4 text-amber-600" />
                          <div>
                            <p className="text-xs text-muted-foreground">Vista preferida</p>
                            <p className="font-medium capitalize">
                              {!mapped.viewPreference || mapped.viewPreference === "none"
                                ? "Sem preferência"
                                : mapped.viewPreference}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Cigarette className="w-4 h-4 text-amber-600" />
                          <div>
                            <p className="text-xs text-muted-foreground">Fumante</p>
                            <p className="font-medium">{mapped.smokingPreference === "smoking" ? "Sim" : "Não"}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Accessibility className="w-4 h-4 text-amber-600" />
                          <div>
                            <p className="text-xs text-muted-foreground">Acessibilidade</p>
                            <p className="font-medium">{mapped.accessibilityNeeds ? "Sim" : "Não"}</p>
                          </div>
                        </div>
                      </div>
                      {mapped.accessibilityNotes ? (
                        <p className="text-sm mt-3 text-muted-foreground">{mapped.accessibilityNotes}</p>
                      ) : null}
                      {mapped.petDetails ? (
                        <div className="mt-3 flex items-center gap-2 text-sm">
                          <Dog className="w-4 h-4 text-pink-600" />
                          {mapped.petDetails}
                        </div>
                      ) : null}
                    </section>
                  </TabsContent>

                  <TabsContent value="financial" className="mt-0 space-y-4">
                    <section className="rounded-2xl border border-border p-4">
                      <div className="flex items-end justify-between mb-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Total da reserva</p>
                          <p className="text-3xl font-bold">{brl(mapped.amount)}</p>
                        </div>
                        <span
                          className={cn(
                            "text-xs font-semibold px-2.5 py-1 rounded-full",
                            mapped.remaining > 0 ? "bg-warning/10 text-warning" : "bg-success/10 text-success",
                          )}
                        >
                          {mapped.remaining > 0 ? "Pagamento parcial" : "Pago integralmente"}
                        </span>
                      </div>
                      <Progress
                        value={mapped.amount ? Math.min(100, (mapped.paid / mapped.amount) * 100) : 0}
                        className="h-2"
                      />
                      <div className="flex justify-between text-xs mt-2">
                        <span className="text-success font-medium">Pago: {brl(mapped.paid)}</span>
                        <span className={mapped.remaining > 0 ? "text-warning font-medium" : "text-muted-foreground"}>
                          Pendente: {brl(mapped.remaining)}
                        </span>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-border p-4 space-y-2 text-sm">
                      <h3 className="font-semibold mb-1">Extrato</h3>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          Diárias ({mapped.nights} noite{mapped.nights !== 1 ? "s" : ""})
                        </span>
                        <span>{brl((mapped.baseRate || 0) * (mapped.nights || 0) || mapped.amount)}</span>
                      </div>
                      {mapped.items
                        .filter((i: any) => i.type === "extra")
                        .map((item: any, idx: number) => (
                          <div key={idx} className="flex justify-between">
                            <span className="text-muted-foreground">
                              {item.name} × {item.quantity}
                            </span>
                            <span>{brl(Number(item.totalPrice) || 0)}</span>
                          </div>
                        ))}
                      {mapped.discount > 0 && (
                        <div className="flex justify-between text-emerald-600">
                          <span className="flex items-center gap-1">
                            <Percent className="w-3 h-3" /> Desconto
                          </span>
                          <span>
                            {mapped.discountType === "fixed" || mapped.discountType === "amount"
                              ? `- ${brl(mapped.discount)}`
                              : `- ${mapped.discount}%`}
                          </span>
                        </div>
                      )}
                      {mapped.taxes > 0 && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Taxas e impostos</span>
                          <span>+ {brl(mapped.taxes)}</span>
                        </div>
                      )}
                      {mapped.commission > 0 && (
                        <div className="flex justify-between text-amber-600">
                          <span>Comissão</span>
                          <span>{brl(mapped.commission)}</span>
                        </div>
                      )}
                      <Separator />
                      <div className="flex justify-between font-bold">
                        <span>Total</span>
                        <span>{brl(mapped.amount)}</span>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-border p-4 space-y-2 text-sm">
                      <h3 className="font-semibold mb-1">Configuração de pagamento</h3>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Status</span>
                        <span className="capitalize">{mapped.paymentStatus || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Forma</span>
                        <span>{mapped.paymentMethod || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Parcelas</span>
                        <span>{mapped.installments}x</span>
                      </div>
                      {mapped.depositAmount > 0 && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Depósito</span>
                          <span>
                            {brl(mapped.depositAmount)} ({mapped.depositPaid ? "pago" : "pendente"})
                          </span>
                        </div>
                      )}
                      {mapped.paymentNotes ? (
                        <p className="text-xs text-muted-foreground pt-2 border-t">{mapped.paymentNotes}</p>
                      ) : null}
                    </section>

                    {(mapped.cardBrand || mapped.cardTransactionId || mapped.cardAuthCode || mapped.cardMachineId) && (
                      <section className="rounded-2xl border border-violet-200 p-4 space-y-2 text-sm">
                        <h3 className="font-semibold mb-1 flex items-center gap-2">
                          <Banknote className="w-4 h-4 text-violet-500" />
                          Dados do cartão
                        </h3>
                        {mapped.cardBrand && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Bandeira</span>
                            <span>{mapped.cardBrand}</span>
                          </div>
                        )}
                        {mapped.cardTransactionId && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">NSU</span>
                            <span className="font-mono text-xs">{mapped.cardTransactionId}</span>
                          </div>
                        )}
                        {mapped.cardAuthCode && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Autorização</span>
                            <span className="font-mono text-xs">{mapped.cardAuthCode}</span>
                          </div>
                        )}
                        {mapped.cardMachineId && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Terminal</span>
                            <span className="font-mono text-xs">{mapped.cardMachineId}</span>
                          </div>
                        )}
                      </section>
                    )}

                    {mapped.remaining > 0 && (
                      <Button className="w-full gap-1.5" onClick={() => setPayOpen(true)}>
                        <Banknote className="w-4 h-4" />
                        Completar pagamento
                      </Button>
                    )}
                  </TabsContent>
                </div>
              </Tabs>

              <div className="border-t border-border p-4 flex flex-wrap gap-2 bg-background">
                <Button variant="outline" className="flex-1 min-w-[100px]" onClick={onClose}>
                  Fechar
                </Button>
                <Button
                  variant="outline"
                  className="gap-1.5 border-teal-500/30 text-teal-700 hover:bg-teal-500/10"
                  onClick={() => setChannelOpen(true)}
                >
                  <Radio className="w-4 h-4" />
                  Channel
                </Button>
                {mapped.status === "confirmed" && (
                  <Button
                    variant="success"
                    className="flex-1 gap-1.5 min-w-[140px]"
                    onClick={() => setCheckInOpen(true)}
                  >
                    <LogIn className="w-4 h-4" />
                    Check-in
                  </Button>
                )}
                {mapped.status === "checked_in" && (
                  <Button className="flex-1 gap-1.5 min-w-[140px]" onClick={() => onCheckOut?.()}>
                    <LogOut className="w-4 h-4" />
                    Check-out
                  </Button>
                )}
                {(mapped.status === "pending" || mapped.status === "confirmed") && (
                  <Button variant="ghost" className="text-destructive gap-1.5" onClick={() => setCancelOpen(true)}>
                    <Ban className="w-4 h-4" />
                    Cancelar
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {mapped && (
        <>
          <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancelar reserva?</AlertDialogTitle>
                <AlertDialogDescription>
                  A reserva <strong>{mapped.id}</strong> será cancelada. Esta ação pode ser revertida editando a reserva
                  depois.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Manter reserva</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={cancelling}
                  onClick={async () => {
                    setCancelling(true);
                    try {
                      const res = await api.updateReservation(mapped.dbId, { status: "cancelled" });
                      if (res.success) {
                        toast.success("Reserva cancelada com sucesso.");
                        await loadReservation();
                        onCancelled?.();
                        setCancelOpen(false);
                      } else {
                        toast.error(res.error?.message || "Não foi possível cancelar.");
                      }
                    } catch (e) {
                      console.error(e);
                      toast.error("Erro ao cancelar a reserva.");
                    } finally {
                      setCancelling(false);
                    }
                  }}
                >
                  {cancelling ? "Cancelando…" : "Sim, cancelar"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <CompletePaymentModal
            open={payOpen}
            onOpenChange={setPayOpen}
            reservation={{
              id: mapped.dbId,
              reservationNumber: mapped.id,
              totalAmount: mapped.amount,
              paidAmount: mapped.paid,
              commissionAmount: mapped.commission || undefined,
              guestId: mapped.guestId,
              guestName: mapped.guest,
            }}
            onSuccess={loadReservation}
          />

          <SendReservationChannelsModal
            open={sendOpen}
            onOpenChange={setSendOpen}
            reservationNumber={mapped.id}
            guestEmail={mapped.email}
            guestPhone={mapped.phone}
            onSend={async (channels) => {
              await api.sendReservationDetails(mapped.dbId, channels);
            }}
          />

          <ChannelManagerFlowModal
            open={channelOpen}
            onOpenChange={setChannelOpen}
            reservationId={mapped.dbId}
            reservationNumber={mapped.id}
          />

          <ReservationSummaryModal
            open={voucherOpen}
            onOpenChange={setVoucherOpen}
            reservation={{
              protocolNumber: mapped.id,
              guestName: mapped.guest,
              guestEmail: mapped.email,
              guestPhone: mapped.phone,
              guestCPF: mapped.guestDoc,
              guestAddress: mapped.raw?.guest?.address,
              guestCity: mapped.raw?.guest?.city,
              guestState: mapped.raw?.guest?.state,
              guestZipCode: mapped.raw?.guest?.zipCode,
              checkIn: mapped.raw?.checkIn,
              checkOut: mapped.raw?.checkOut,
              checkInTime: mapped.checkInTime,
              checkOutTime: mapped.checkOutTime,
              adults: String(mapped.adults),
              children: String(mapped.children),
              infants: mapped.infants != null ? String(mapped.infants) : undefined,
              propertyName: mapped.propertyName,
              roomId: mapped.raw?.unit?.id ? String(mapped.raw.unit.id) : mapped.room,
              selectedRooms: mapped.room !== "—" ? [mapped.room] : undefined,
              category: mapped.roomType,
              ratePlan: mapped.ratePlan,
              breakfast: mapped.breakfast,
              parking: mapped.parking,
              airportTransfer: mapped.airportTransfer,
              latecheckout: mapped.latecheckout,
              earlyCheckin: mapped.earlyCheckin,
              spa: mapped.spa,
              laundry: mapped.laundry,
              petFriendly: mapped.petFriendly,
              specialRequests: mapped.guestNotes,
              paymentMethod: mapped.paymentMethod || "Não informado",
              paymentStatus: mapped.paymentStatus || "pending",
              totalAmount: mapped.amount,
              paidAmount: mapped.paid,
              depositAmount: mapped.depositAmount || undefined,
              discount: mapped.discount || undefined,
              discountType: mapped.discountType,
            }}
          />

          <CheckInSheet
            open={checkInOpen}
            onOpenChange={setCheckInOpen}
            reservation={{
              id: mapped.id,
              guest: mapped.guest,
              email: mapped.email,
              phone: mapped.phone,
              room: mapped.room,
              roomType: mapped.roomType,
              propertyType: mapped.propertyType || "",
              stayType: mapped.raw?.stayType || "",
              checkIn: mapped.checkIn,
              checkOut: mapped.checkOut,
              nights: mapped.nights,
              guests: mapped.guests,
              status: mapped.status,
              amount: mapped.amount,
              paid: mapped.paid,
              channel: mapped.channel,
              createdAt: mapped.createdAt,
            }}
            onComplete={() => {
              // Fluxo visual por enquanto — integração API no próximo passo
              onCheckIn?.();
            }}
          />
        </>
      )}
    </>
  );
}
