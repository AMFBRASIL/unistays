import { useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { GuestPortalRegistrationPanel } from "@/components/guests/GuestPortalRegistrationPanel";
import hotelLobby from "@/assets/website-hotel-lobby.jpg";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Briefcase,
  Building2,
  Calendar,
  Coins,
  Copy,
  CreditCard,
  Hash,
  Heart,
  History,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  Shield,
  Trash2,
  User,
  Users,
  Wallet,
} from "lucide-react";

export interface GuestSheetGuest {
  id: number;
  uuid?: string;
  name: string;
  email: string;
  phone: string;
  document: string;
  documentType?: string;
  nationality?: string;
  city: string;
  totalStays: number;
  totalSpent: number;
  lastStay?: string;
  nextStay?: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  tags: string[];
  preferences: string[];
  avatar?: string;
  createdAt: string;
  address?: string;
  state?: string;
  zipCode?: string;
  country?: string;
  type?: "physical" | "legal";
  whatsapp?: string;
  companyName?: string;
  tradeName?: string;
  stateRegistration?: string;
  cnpj?: string;
  contactName?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  memberSince?: string;
  marketingEmail?: boolean;
  marketingSms?: boolean;
  marketingWhatsapp?: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyRelation?: string;
  birthDate?: string;
  gender?: string;
  occupation?: string;
  notes?: string;
  loyaltyPoints?: number;
}

interface Props {
  open: boolean;
  guestId: number | null;
  initialGuest?: GuestSheetGuest | null;
  refreshKey?: number;
  onOpenChange: (open: boolean) => void;
  onEdit?: (guest: GuestSheetGuest) => void;
  onMessage?: (guest: GuestSheetGuest) => void;
  onNewReservation?: (guest: GuestSheetGuest) => void;
  onRemove?: (guest: GuestSheetGuest) => void;
  onAddPoints?: (guest: GuestSheetGuest) => void;
  onRemovePoints?: (guest: GuestSheetGuest) => void;
  onLoyaltyHistory?: (guest: GuestSheetGuest) => void;
  loyaltyPointsOverride?: number;
  initialTab?: "financeiro" | "perfil" | "reservas" | "fidelidade";
}

const tierConfig = {
  bronze: { label: "Bronze", className: "bg-white/15 text-white border-white/20" },
  silver: { label: "Prata", className: "bg-white/15 text-white border-white/20" },
  gold: { label: "Ouro", className: "bg-white/15 text-white border-white/20" },
  platinum: { label: "Platina", className: "bg-white/15 text-white border-white/20" },
};

const statusLabel: Record<string, string> = {
  pending: "Pendente",
  confirmed: "Confirmada",
  checked_in: "Check-in",
  checked_out: "Check-out",
  cancelled: "Cancelada",
  no_show: "No-show",
};

const brl = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (d?: string | null, withWeekday = false) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(
    "pt-BR",
    withWeekday
      ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
      : { day: "2-digit", month: "short", year: "numeric" },
  );
};

const genderLabel: Record<string, string> = {
  male: "Masculino",
  female: "Feminino",
  other: "Outro",
  prefer_not_to_say: "Prefere não informar",
};

const documentTypeLabel: Record<string, string> = {
  cpf: "CPF",
  passport: "Passaporte",
  rg: "RG",
  cnh: "CNH",
  other: "Outro",
};

const toDateKey = (d?: string | Date | null) => {
  if (!d) return "";
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
};

const deriveStayDates = (reservations: any[]) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const completed = reservations
    .filter((r) => String(r.status) === "checked_out")
    .sort(
      (a, b) =>
        new Date(b.checkOut || b.checkIn || 0).getTime() - new Date(a.checkOut || a.checkIn || 0).getTime(),
    );

  const upcoming = reservations
    .filter((r) => ["pending", "confirmed"].includes(String(r.status)))
    .filter((r) => {
      const key = toDateKey(r.checkIn);
      if (!key) return false;
      const d = new Date(`${key}T12:00:00`);
      return d >= today;
    })
    .sort((a, b) => new Date(a.checkIn).getTime() - new Date(b.checkIn).getTime());

  const current = reservations.find((r) => String(r.status) === "checked_in");

  return {
    lastStay: completed[0]?.checkOut || completed[0]?.checkIn || undefined,
    nextStay: upcoming[0]?.checkIn || current?.checkOut || undefined,
    completedCount: completed.length,
    paidFromStays: completed.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
  };
};

/** Mapeia SOMENTE o payload da API — sem misturar outro hóspede. */
const mapApiGuest = (g: any): GuestSheetGuest => {
  const first = String(g.firstName || "").trim();
  const last = String(g.lastName || "").trim();
  const name = `${first} ${last}`.trim() || String(g.name || "").trim() || "Hóspede";
  const tags = Array.isArray(g.tags)
    ? g.tags
    : typeof g.tags === "string"
      ? (() => {
          try {
            return JSON.parse(g.tags);
          } catch {
            return [];
          }
        })()
      : [];
  const preferences = Array.isArray(g.preferences)
    ? g.preferences
    : typeof g.preferences === "string"
      ? (() => {
          try {
            return JSON.parse(g.preferences);
          } catch {
            return [];
          }
        })()
      : [];

  return {
    id: Number(g.id),
    uuid: g.uuid || undefined,
    name,
    email: g.email || "",
    phone: g.phone || "",
    document: g.documentNumber || g.document || "",
    documentType: g.documentType || undefined,
    nationality: g.nationality || "",
    city: g.city || "",
    totalStays: Number(g.totalStays ?? 0) || 0,
    totalSpent: Number(g.totalSpent ?? 0) || 0,
    tier: (g.tier || "bronze") as GuestSheetGuest["tier"],
    tags,
    preferences,
    avatar: g.avatar || undefined,
    createdAt: g.createdAt || new Date().toISOString(),
    address: g.address || undefined,
    state: g.state || undefined,
    zipCode: g.zipCode || undefined,
    country: g.country || undefined,
    type: g.type || undefined,
    whatsapp: g.whatsapp || undefined,
    companyName: g.companyName || undefined,
    tradeName: g.tradeName || undefined,
    stateRegistration: g.stateRegistration || undefined,
    cnpj: g.cnpj || undefined,
    contactName: g.contactName || undefined,
    addressNumber: g.addressNumber || undefined,
    addressComplement: g.addressComplement || undefined,
    addressNeighborhood: g.addressNeighborhood || undefined,
    memberSince: g.memberSince || undefined,
    marketingEmail: g.marketingEmail ?? undefined,
    marketingSms: g.marketingSms ?? undefined,
    marketingWhatsapp: g.marketingWhatsapp ?? undefined,
    emergencyContactName: g.emergencyContactName || undefined,
    emergencyContactPhone: g.emergencyContactPhone || undefined,
    emergencyRelation: g.emergencyContactRelation || g.emergencyRelation || undefined,
    birthDate: g.birthDate || undefined,
    gender: g.gender || undefined,
    occupation: g.occupation || undefined,
    notes: g.notes || undefined,
    loyaltyPoints: Number(g.loyaltyPoints ?? 0) || 0,
  };
};

const belongsToGuest = (reservation: any, id: number) => {
  const rid = Number(reservation?.guestId ?? reservation?.guest_id ?? reservation?.guest?.id ?? 0);
  return rid === id;
};

export function GuestDetailSheet({
  open,
  guestId,
  initialGuest,
  refreshKey = 0,
  onOpenChange,
  onEdit,
  onMessage,
  onNewReservation,
  onRemove,
  onAddPoints,
  onRemovePoints,
  onLoyaltyHistory,
  loyaltyPointsOverride,
  initialTab = "financeiro",
}: Props) {
  const [guest, setGuest] = useState<GuestSheetGuest | null>(initialGuest || null);
  const [loading, setLoading] = useState(false);
  const [reservations, setReservations] = useState<any[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(false);

  useEffect(() => {
    if (!open || !guestId) {
      setGuest(null);
      setReservations([]);
      return;
    }

    let cancelled = false;
    const requestedId = Number(guestId);

    // Limpa estado do hóspede anterior imediatamente
    setReservations([]);
    setGuest(
      initialGuest && Number(initialGuest.id) === requestedId
        ? { ...initialGuest }
        : null,
    );
    setLoading(true);
    setLoadingReservations(true);

    void (async () => {
      try {
        const [guestRes, reservationsRes] = await Promise.all([
          api.getGuestById(requestedId),
          api.getReservations({
            guestId: requestedId,
            status: "pending,confirmed,checked_in,checked_out,cancelled,no_show",
          }),
        ]);

        if (cancelled) return;

        const rawList = reservationsRes.success
          ? ((reservationsRes.data as any)?.reservations || [])
          : [];
        const reservationList = (Array.isArray(rawList) ? rawList : []).filter((r) =>
          belongsToGuest(r, requestedId),
        );
        setReservations(reservationList);

        const stays = deriveStayDates(reservationList);
        const apiGuest = (guestRes.data as any)?.guest;

        if (guestRes.success && apiGuest && Number(apiGuest.id) === requestedId) {
          const mapped = mapApiGuest(apiGuest);
          setGuest({
            ...mapped,
            lastStay: stays.lastStay,
            nextStay: stays.nextStay,
            totalStays: Math.max(mapped.totalStays, stays.completedCount),
            totalSpent: mapped.totalSpent > 0 ? mapped.totalSpent : stays.paidFromStays,
          });
        } else if (initialGuest && Number(initialGuest.id) === requestedId) {
          // Fallback só se for o mesmo hóspede clicado na lista
          setGuest({
            ...initialGuest,
            lastStay: stays.lastStay,
            nextStay: stays.nextStay,
          });
          if (!guestRes.success) {
            toast.error("Não foi possível atualizar o cadastro completo do hóspede.");
          }
        } else {
          toast.error("Não foi possível carregar o hóspede.");
          setGuest(null);
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          toast.error("Erro ao carregar hóspede.");
          setReservations([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingReservations(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, guestId, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) {
      setGuest(null);
      setReservations([]);
    }
  }, [open]);

  useEffect(() => {
    if (loyaltyPointsOverride == null || !guestId) return;
    setGuest((prev) =>
      prev && Number(prev.id) === Number(guestId)
        ? { ...prev, loyaltyPoints: loyaltyPointsOverride }
        : prev,
    );
  }, [loyaltyPointsOverride, guestId]);

  const financial = useMemo(() => {
    const active = reservations.filter((r) => !["cancelled", "no_show"].includes(String(r.status)));
    const totalBooked = active.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
    const totalPaid = active.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0);
    const totalCommission = active.reduce(
      (s, r) => s + (Number(r.commissionAmount ?? r.commission_amount) || 0),
      0,
    );
    const pending = Math.max(0, totalBooked - totalPaid - totalCommission);
    const cancelledCount = reservations.filter((r) => String(r.status) === "cancelled").length;
    const stays = deriveStayDates(reservations);
    const upcoming = stays.nextStay
      ? reservations
          .filter((r) => ["pending", "confirmed"].includes(String(r.status)))
          .sort((a, b) => new Date(a.checkIn).getTime() - new Date(b.checkIn).getTime())
      : [];
    const past = reservations
      .filter((r) => ["checked_out", "cancelled", "no_show"].includes(String(r.status)))
      .sort(
        (a, b) =>
          new Date(b.checkOut || b.checkIn).getTime() - new Date(a.checkOut || a.checkIn).getTime(),
      );
    const current = reservations.find((r) => String(r.status) === "checked_in");
    return {
      totalBooked,
      totalPaid,
      pending,
      cancelled: cancelledCount,
      upcoming,
      past,
      current,
      count: reservations.length,
      completedCount: stays.completedCount,
    };
  }, [reservations]);

  // Nunca exibe hóspede “preso” de outra seleção
  const displayGuest =
    guest && guestId && Number(guest.id) === Number(guestId) ? guest : null;
  const awaitingGuest = open && !!guestId && (!displayGuest || loading);
  const loyaltyPoints =
    displayGuest && Number(displayGuest.id) === Number(guestId)
      ? (loyaltyPointsOverride ?? displayGuest.loyaltyPoints ?? 0)
      : 0;
  const completedStays = Math.max(displayGuest?.totalStays || 0, financial.completedCount);
  const avgTicket =
    completedStays > 0
      ? (displayGuest?.totalSpent || financial.totalPaid) / completedStays
      : 0;
  const paidPercent = financial.totalBooked
    ? Math.min(100, Math.round((financial.totalPaid / financial.totalBooked) * 100))
    : 0;

  const initials =
    displayGuest?.name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("") || "?";

  const fullAddress = displayGuest
    ? [
        displayGuest.address,
        displayGuest.addressNumber,
        displayGuest.addressComplement,
        displayGuest.addressNeighborhood,
        displayGuest.city,
        displayGuest.state,
        displayGuest.zipCode,
        displayGuest.country,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  const copy = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    toast.success("Copiado!");
  };

  const phoneForWa = (displayGuest?.whatsapp || displayGuest?.phone || "").replace(/\D/g, "");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-5xl p-0 flex flex-col gap-0 overflow-hidden border-l border-slate-200 bg-white h-[100dvh] max-h-[100dvh] [&>button]:z-20 [&>button]:text-white [&>button]:hover:bg-white/10"
      >
        {awaitingGuest ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8">
            <SheetTitle className="sr-only">Carregando hóspede</SheetTitle>
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Carregando dados do hóspede #{guestId}…</p>
          </div>
        ) : !displayGuest ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <SheetTitle className="sr-only">Hóspede</SheetTitle>
            <p className="text-sm text-muted-foreground">Hóspede não encontrado.</p>
          </div>
        ) : (
          <>
            <div className="relative shrink-0 text-white overflow-hidden">
              <img src={hotelLobby} alt="" className="absolute inset-0 w-full h-full object-cover scale-105" />
              <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-slate-950/90 to-slate-900/85" />
              <div className="absolute inset-0 bg-black/35" />
              <div className="relative px-6 pt-6 pb-5 pr-12">
                <div className="flex items-center gap-2 text-xs text-white/65 mb-3">
                  <Hash className="w-3.5 h-3.5" />
                  <button type="button" onClick={() => copy(String(displayGuest.id))} className="hover:underline flex items-center gap-1">
                    ID {displayGuest.id}
                    <Copy className="w-3 h-3" />
                  </button>
                  <span className="opacity-50">•</span>
                  <span>Cliente desde {fmtDate(displayGuest.memberSince || displayGuest.createdAt)}</span>
                </div>

                <div className="flex items-start gap-4">
                  <div className="relative shrink-0">
                    {displayGuest.avatar ? (
                      <img
                        src={displayGuest.avatar}
                        alt=""
                        className="w-16 h-16 rounded-2xl object-cover ring-2 ring-white/25"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center text-xl font-bold ring-2 ring-white/25">
                        {initials}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="text-xl font-semibold tracking-tight text-white sm:text-2xl truncate">
                      {displayGuest.name}
                    </SheetTitle>
                    <SheetDescription className="text-sky-200/90 text-sm mt-0.5 truncate">
                      {displayGuest.email || "Sem e-mail"}
                      {displayGuest.city ? ` · ${displayGuest.city}` : ""}
                    </SheetDescription>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <Badge className={cn("border", tierConfig[displayGuest.tier]?.className)}>
                        {tierConfig[displayGuest.tier]?.label}
                      </Badge>
                      {displayGuest.type === "legal" && (
                        <Badge className="bg-white/15 text-white border-0">PJ</Badge>
                      )}
                      {displayGuest.nextStay && (
                        <Badge className="bg-white/15 text-white border-0">
                          Próx. {fmtDate(displayGuest.nextStay)}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-5 sm:grid-cols-4">
                  {[
                    { label: "Estadias", value: completedStays },
                    { label: "Gasto", value: brl(displayGuest.totalSpent) },
                    { label: "Ticket", value: avgTicket ? brl(avgTicket) : "—" },
                    { label: "Pontos", value: loyaltyPoints.toLocaleString("pt-BR") },
                  ].map((s) => (
                    <div key={s.label} className="rounded-xl bg-white/10 border border-white/10 px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-white/60">{s.label}</p>
                      <p className="font-semibold text-sm mt-0.5 truncate text-white">{s.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50 overflow-x-auto sm:px-6">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 shrink-0 border-slate-200"
                disabled={!phoneForWa}
                onClick={() => window.open(`https://wa.me/55${phoneForWa}`, "_blank")}
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 shrink-0"
                disabled={!displayGuest.email}
                onClick={() => {
                  window.location.href = `mailto:${displayGuest.email}`;
                }}
              >
                <Mail className="w-4 h-4" />
                E-mail
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => onMessage?.(displayGuest)}>
                <MessageSquare className="w-4 h-4" />
                Mensagem
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => onEdit?.(displayGuest)}>
                <User className="w-4 h-4" />
                Editar
              </Button>
            </div>

            <Tabs defaultValue={initialTab} className="flex min-h-0 flex-1 flex-col">
              <TabsList className="mx-4 mt-3 grid grid-cols-4 sm:mx-6">
                <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
                <TabsTrigger value="perfil">Perfil</TabsTrigger>
                <TabsTrigger value="reservas">Reservas</TabsTrigger>
                <TabsTrigger value="fidelidade">Fidelidade</TabsTrigger>
              </TabsList>

              <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
                {(loading || loadingReservations) && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Atualizando dados…
                  </div>
                )}

                <TabsContent value="financeiro" className="mt-0 space-y-4">
                  <section className="rounded-2xl border border-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Volume em reservas</p>
                        <p className="text-2xl font-bold mt-1">{brl(financial.totalBooked || displayGuest.totalSpent)}</p>
                      </div>
                      <Badge variant="secondary" className="gap-1">
                        <Wallet className="w-3.5 h-3.5" />
                        {financial.count} reserva(s)
                      </Badge>
                    </div>
                    <Progress value={paidPercent} className="h-2 mt-4" />
                    <div className="grid grid-cols-3 gap-2 mt-4">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Recebido</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{brl(financial.totalPaid)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Pendente</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{brl(financial.pending)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Ticket médio</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{avgTicket ? brl(avgTicket) : "—"}</p>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-border p-4 space-y-2 text-sm">
                    <h3 className="font-semibold mb-1 flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-primary" />
                      Resumo financeiro
                    </h3>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total gasto (cadastro)</span>
                      <span className="font-medium">{brl(displayGuest.totalSpent)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Estadias registradas</span>
                      <span className="font-medium">{completedStays}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Reservas canceladas</span>
                      <span className="font-medium">{financial.cancelled}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between font-semibold">
                      <span>Saldo em aberto</span>
                      <span className="text-slate-900">{brl(financial.pending)}</span>
                    </div>
                  </section>

                  {financial.current && (
                    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Hospedagem atual</p>
                      <p className="font-semibold">
                        {financial.current.property?.name || "Propriedade"} • Unidade{" "}
                        {financial.current.unit?.number || "—"}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {fmtDate(financial.current.checkIn)} → {fmtDate(financial.current.checkOut)} •{" "}
                        {brl(Number(financial.current.totalAmount) || 0)}
                      </p>
                    </section>
                  )}

                  {financial.upcoming[0] && (
                    <section className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <Calendar className="h-5 w-5 shrink-0 text-slate-600" />
                      <div>
                        <p className="text-sm font-semibold">Próxima reserva</p>
                        <p className="text-xs text-muted-foreground">
                          {fmtDate(financial.upcoming[0].checkIn, true)} •{" "}
                          {financial.upcoming[0].reservationNumber || financial.upcoming[0].id}
                        </p>
                      </div>
                    </section>
                  )}
                </TabsContent>

                <TabsContent value="perfil" className="mt-0 space-y-4">
                  <GuestPortalRegistrationPanel
                    guestId={Number(displayGuest.id)}
                    onLinkUnit={onNewReservation ? () => onNewReservation(displayGuest) : undefined}
                  />
                  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
                        <Phone className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Identificação e contato</h3>
                        <p className="text-[11px] text-slate-500">Dados cadastrais do hóspede</p>
                      </div>
                    </div>
                    <div className="grid gap-3 p-4 sm:grid-cols-2">
                      <ProfileField
                        icon={Mail}
                        label="E-mail"
                        value={displayGuest.email || "—"}
                        onCopy={displayGuest.email ? () => copy(displayGuest.email) : undefined}
                      />
                      <ProfileField icon={Phone} label="Telefone" value={displayGuest.phone || "—"} />
                      <ProfileField
                        icon={MessageCircle}
                        label="WhatsApp"
                        value={displayGuest.whatsapp || displayGuest.phone || "—"}
                      />
                      <ProfileField
                        icon={CreditCard}
                        label={
                          displayGuest.documentType
                            ? documentTypeLabel[displayGuest.documentType] ||
                              displayGuest.documentType.toUpperCase()
                            : "Documento"
                        }
                        value={displayGuest.document || "—"}
                        onCopy={displayGuest.document ? () => copy(displayGuest.document) : undefined}
                      />
                      <ProfileField icon={Users} label="Nacionalidade" value={displayGuest.nationality || "—"} />
                      <ProfileField icon={Calendar} label="Nascimento" value={fmtDate(displayGuest.birthDate)} />
                      <ProfileField
                        icon={Users}
                        label="Gênero"
                        value={
                          displayGuest.gender
                            ? genderLabel[displayGuest.gender] || displayGuest.gender
                            : "—"
                        }
                      />
                      <ProfileField icon={Briefcase} label="Ocupação" value={displayGuest.occupation || "—"} />
                      <ProfileField icon={Calendar} label="Última estadia" value={fmtDate(displayGuest.lastStay)} />
                      <ProfileField icon={Calendar} label="Próxima estadia" value={fmtDate(displayGuest.nextStay)} />
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Endereço</h3>
                        <p className="text-[11px] text-slate-500">Localização cadastrada</p>
                      </div>
                    </div>
                    <div className="p-4">
                      {fullAddress ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                          <p className="text-sm font-medium leading-relaxed text-slate-800">{fullAddress}</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {displayGuest.city ? (
                              <Badge variant="secondary" className="border-0 bg-white text-slate-700 ring-1 ring-slate-200">
                                {displayGuest.city}
                                {displayGuest.state ? `/${displayGuest.state}` : ""}
                              </Badge>
                            ) : null}
                            {displayGuest.zipCode ? (
                              <Badge variant="secondary" className="border-0 bg-white text-slate-700 ring-1 ring-slate-200">
                                CEP {displayGuest.zipCode}
                              </Badge>
                            ) : null}
                            {displayGuest.country ? (
                              <Badge variant="secondary" className="border-0 bg-white text-slate-700 ring-1 ring-slate-200">
                                {displayGuest.country}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                          Endereço não informado
                        </p>
                      )}
                    </div>
                  </section>

                  {(displayGuest.companyName || displayGuest.cnpj) && (
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">Empresa</h3>
                          <p className="text-[11px] text-slate-500">Dados corporativos</p>
                        </div>
                      </div>
                      <div className="grid gap-3 p-4 sm:grid-cols-2">
                        <ProfileField label="Razão social" value={displayGuest.companyName || "—"} />
                        <ProfileField label="Nome fantasia" value={displayGuest.tradeName || "—"} />
                        <ProfileField label="CNPJ" value={displayGuest.cnpj || "—"} />
                        <ProfileField label="Contato" value={displayGuest.contactName || "—"} />
                      </div>
                    </section>
                  )}

                  {(displayGuest.emergencyContactName || displayGuest.emergencyContactPhone) && (
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                          <Shield className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">Emergência</h3>
                          <p className="text-[11px] text-slate-500">Contato de confiança</p>
                        </div>
                      </div>
                      <div className="grid gap-3 p-4 sm:grid-cols-3">
                        <ProfileField label="Nome" value={displayGuest.emergencyContactName || "—"} />
                        <ProfileField label="Telefone" value={displayGuest.emergencyContactPhone || "—"} />
                        <ProfileField label="Parentesco" value={displayGuest.emergencyRelation || "—"} />
                      </div>
                    </section>
                  )}

                  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Heart className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Preferências e tags</h3>
                        <p className="text-[11px] text-slate-500">Personalização da hospedagem</p>
                      </div>
                    </div>
                    <div className="space-y-4 p-4">
                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Preferências
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {displayGuest.preferences.length ? (
                            displayGuest.preferences.map((pref) => (
                              <span
                                key={pref}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                              >
                                {pref}
                              </span>
                            ))
                          ) : (
                            <p className="text-sm text-slate-500">Sem preferências cadastradas.</p>
                          )}
                        </div>
                      </div>
                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Tags
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {displayGuest.tags.length ? (
                            displayGuest.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                {tag}
                              </span>
                            ))
                          ) : (
                            <p className="text-sm text-slate-500">Nenhuma tag.</p>
                          )}
                        </div>
                      </div>
                      {displayGuest.notes ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Observações
                          </p>
                          <p className="text-sm leading-relaxed text-slate-700">{displayGuest.notes}</p>
                        </div>
                      ) : null}
                    </div>
                  </section>
                </TabsContent>

                <TabsContent value="reservas" className="mt-0 space-y-4">
                  {loadingReservations ? (
                    <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Carregando reservas…
                    </div>
                  ) : !reservations.length ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-14 text-center">
                      <Calendar className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                      <p className="font-medium text-slate-800">Nenhuma reserva</p>
                      <p className="mt-1 text-sm text-slate-500">
                        Este hóspede ainda não possui reservas registradas.
                      </p>
                      <Button
                        size="sm"
                        className="mt-5 gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                        onClick={() => onNewReservation?.(displayGuest)}
                      >
                        <Plus className="h-4 w-4" />
                        Nova reserva
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: "Total", value: String(reservations.length) },
                          {
                            label: "Volume",
                            value: brl(
                              reservations.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
                            ),
                          },
                          {
                            label: "Recebido",
                            value: brl(
                              reservations.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
                            ),
                          },
                        ].map((stat) => (
                          <div
                            key={stat.label}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-3 shadow-sm"
                          >
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              {stat.label}
                            </p>
                            <p className="mt-1 truncate text-sm font-semibold text-slate-900">{stat.value}</p>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-3">
                        {reservations
                          .slice()
                          .sort(
                            (a, b) =>
                              new Date(b.checkIn || b.createdAt).getTime() -
                              new Date(a.checkIn || a.createdAt).getTime(),
                          )
                          .map((res) => {
                            const total = Number(res.totalAmount) || 0;
                            const paid = Number(res.paidAmount) || 0;
                            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
                            const nights = (() => {
                              const a = toDateKey(res.checkIn);
                              const b = toDateKey(res.checkOut);
                              if (!a || !b) return null;
                              const ms =
                                new Date(`${b}T12:00:00`).getTime() -
                                new Date(`${a}T12:00:00`).getTime();
                              const n = Math.round(ms / 86400000);
                              return n > 0 ? n : null;
                            })();
                            const st = String(res.status || "");
                            return (
                              <article
                                key={res.id}
                                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-slate-300"
                              >
                                <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                                        {res.reservationNumber || `#${res.id}`}
                                      </span>
                                      <Badge
                                        variant="secondary"
                                        className="border-0 bg-white text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                                      >
                                        {statusLabel[st] || st || "—"}
                                      </Badge>
                                    </div>
                                    <p className="mt-1.5 truncate text-sm font-semibold text-slate-900">
                                      {res.property?.name || "Propriedade"}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                      Unidade {res.unit?.number || "—"}
                                      {nights != null ? ` · ${nights} noite${nights === 1 ? "" : "s"}` : ""}
                                    </p>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <p className="text-sm font-semibold text-slate-900">{brl(total)}</p>
                                    <p className="text-[11px] text-slate-500">{pct}% pago</p>
                                  </div>
                                </div>
                                <div className="space-y-3 px-4 py-3">
                                  <div className="flex items-center gap-2 text-xs text-slate-600">
                                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                    <span>
                                      {fmtDate(res.checkIn)} → {fmtDate(res.checkOut)}
                                    </span>
                                  </div>
                                  <div>
                                    <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                                      <span>Pago {brl(paid)}</span>
                                      <span>Restante {brl(Math.max(0, total - paid))}</span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                                      <div
                                        className="h-full rounded-full bg-slate-900 transition-all"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                      </div>
                    </>
                  )}
                </TabsContent>

                <TabsContent value="fidelidade" className="mt-0 space-y-4">
                  <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">Saldo de pontos</p>
                        <p className="mt-1 text-3xl font-semibold text-slate-900">
                          {loyaltyPoints.toLocaleString("pt-BR")}
                        </p>
                      </div>
                      <Coins className="h-10 w-10 text-slate-300" />
                    </div>
                    <div className="flex flex-wrap gap-2 mt-4">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onAddPoints?.(displayGuest)}>
                        <ArrowUpCircle className="w-4 h-4 text-emerald-500" />
                        Adicionar
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onRemovePoints?.(displayGuest)}>
                        <ArrowDownCircle className="w-4 h-4 text-amber-500" />
                        Remover
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onLoyaltyHistory?.(displayGuest)}>
                        <History className="w-4 h-4" />
                        Histórico
                      </Button>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-border p-4 text-sm space-y-2">
                    <h3 className="font-semibold">Programa</h3>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tier atual</span>
                      <span className="font-medium">
                        {tierConfig[displayGuest.tier]?.label}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Estadias</span>
                      <span className="font-medium">{completedStays}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Marketing e-mail</span>
                      <span>{displayGuest.marketingEmail ? "Sim" : "Não"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Marketing WhatsApp</span>
                      <span>{displayGuest.marketingWhatsapp ? "Sim" : "Não"}</span>
                    </div>
                  </section>
                </TabsContent>
              </div>
            </Tabs>

            <div className="flex flex-wrap gap-2 border-t border-slate-200 bg-white p-4 sm:px-6">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 border-slate-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => onRemove?.(displayGuest)}
              >
                <Trash2 className="h-4 w-4" />
                Remover
              </Button>
              <div className="flex-1" />
              <Button variant="outline" size="sm" className="border-slate-200" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
              <Button
                size="sm"
                className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                onClick={() => onNewReservation?.(displayGuest)}
              >
                <Plus className="h-4 w-4" />
                Nova reserva
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function ProfileField({
  icon: Icon,
  label,
  value,
  onCopy,
}: {
  icon?: typeof Mail;
  label: string;
  value: string;
  onCopy?: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
            {label}
          </p>
          <p className="mt-1 break-words text-sm font-medium text-slate-900">{value}</p>
        </div>
        {onCopy ? (
          <button
            type="button"
            onClick={onCopy}
            className="mt-0.5 shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
            aria-label={`Copiar ${label}`}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
