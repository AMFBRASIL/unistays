import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PlaneLanding, PlaneTakeoff, BedDouble, CheckCircle2, Clock, Sparkles, Search,
  Crown, AlertTriangle, LogIn, LogOut, Wrench, Printer, Users, Loader2, CalendarRange,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useDateLocale } from "@/contexts/SystemSettingsContext";
import { CheckInSheet } from "@/components/reservations/CheckInSheet";
import type { ReservationDetail } from "@/components/reservations/ReservationDetailSheet";

type RoomStatus = "clean" | "dirty" | "cleaning" | "inspect" | "maintenance";
type MoveStatus = "pending" | "done";
type RangePreset = "today" | "7" | "30" | "60" | "90" | "custom";

interface Movement {
  id: string;
  reservationId: number;
  unitId?: number;
  type: "arrival" | "departure";
  guest: string;
  room: string;
  roomType: string;
  moveDate: string;
  time: string;
  pax: number;
  nights: number;
  channel: string;
  vip?: boolean;
  balance?: number;
  notes?: string;
  roomStatus: RoomStatus;
  status: MoveStatus;
}

const RANGE_OPTIONS: { value: RangePreset; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7", label: "Próximos 7 dias" },
  { value: "30", label: "Próximos 30 dias" },
  { value: "60", label: "Próximos 60 dias" },
  { value: "90", label: "Próximos 90 dias" },
  { value: "custom", label: "Personalizado" },
];

const roomStatusInfo: Record<RoomStatus, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  clean: { label: "Pronto", cls: "bg-success/15 text-success border-success/30", icon: CheckCircle2 },
  inspect: { label: "Inspeção", cls: "bg-primary/15 text-primary border-primary/30", icon: Search },
  cleaning: { label: "Em limpeza", cls: "bg-warning/15 text-warning border-warning/30", icon: Sparkles },
  dirty: { label: "Sujo", cls: "bg-destructive/15 text-destructive border-destructive/30", icon: AlertTriangle },
  maintenance: { label: "Manutenção", cls: "bg-muted text-muted-foreground border-border", icon: Wrench },
};

const nextRoomStatus: Record<RoomStatus, RoomStatus> = {
  dirty: "cleaning",
  cleaning: "clean",
  inspect: "clean",
  clean: "clean",
  maintenance: "dirty",
};

const roomStatusToUnitStatus: Record<RoomStatus, string> = {
  clean: "available",
  dirty: "checkout",
  cleaning: "cleaning",
  inspect: "available",
  maintenance: "maintenance",
};

function mapUnitStatusToRoom(unitStatus?: string | null): RoomStatus {
  const s = String(unitStatus || "available").toLowerCase();
  if (s === "available") return "clean";
  if (s === "checkout") return "dirty";
  if (s === "cleaning") return "cleaning";
  if (s === "arrangement") return "inspect";
  if (s === "maintenance" || s === "blocked") return "maintenance";
  if (s === "occupied") return "clean";
  return "dirty";
}

function guestDisplayName(guest: any): string {
  if (!guest) return "Hóspede";
  if (guest.name) return String(guest.name).trim();
  const full = `${guest.firstName || ""} ${guest.lastName || ""}`.trim();
  return full || "Hóspede";
}

function isVipGuest(guest: any): boolean {
  if (!guest) return false;
  const tags = Array.isArray(guest.tags) ? guest.tags.map((t: string) => String(t).toLowerCase()) : [];
  if (tags.includes("vip")) return true;
  const tier = String(guest.tier || "").toLowerCase();
  return tier === "gold" || tier === "platinum";
}

function normalizeTime(value?: string | null, fallback = "14:00"): string {
  const raw = String(value || fallback).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
}

function computeBalance(res: any): number {
  const total = Number(res.totalAmount) || 0;
  const paid = Number(res.paidAmount) || 0;
  const commission = Number(res.commissionAmount ?? res.commission_amount ?? 0) || 0;
  if (res.balance != null && res.balance !== "" && !Number.isNaN(Number(res.balance))) {
    return Math.max(0, Number(res.balance));
  }
  return Math.max(0, total - paid - commission);
}

function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function inRange(day: string, from: string, to: string): boolean {
  return !!day && day >= from && day <= to;
}

export default function ArrivalsDepartures() {
  const dateLocale = useDateLocale();
  const queryClient = useQueryClient();
  const todayKey = dateLocale.toDateOnlyKey(new Date());

  const [rangePreset, setRangePreset] = useState<RangePreset>("30");
  const [customFrom, setCustomFrom] = useState(todayKey);
  const [customTo, setCustomTo] = useState(addDaysToKey(todayKey, 30));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [actionId, setActionId] = useState<string | null>(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInReservation, setCheckInReservation] = useState<ReservationDetail | null>(null);
  const [checkInReservationId, setCheckInReservationId] = useState<number | null>(null);

  const { fromKey, toKey } = useMemo(() => {
    if (rangePreset === "today") return { fromKey: todayKey, toKey: todayKey };
    if (rangePreset === "custom") {
      const from = customFrom || todayKey;
      const to = customTo || from;
      return from <= to ? { fromKey: from, toKey: to } : { fromKey: to, toKey: from };
    }
    const days = Number(rangePreset) || 30;
    return { fromKey: todayKey, toKey: addDaysToKey(todayKey, days - 1) };
  }, [rangePreset, customFrom, customTo, todayKey]);

  const isMultiDay = fromKey !== toKey;

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["arrivals-departures", fromKey, toKey],
    queryFn: async () => {
      const res = await api.getReservations({
        movementFrom: fromKey,
        movementTo: toKey,
        status: "pending,confirmed,checked_in,checked_out",
      });
      return (res.data?.reservations || []) as any[];
    },
    staleTime: 30_000,
  });

  const items = useMemo(() => {
    const reservations = data || [];
    const movements: Movement[] = [];

    for (const res of reservations) {
      const checkInKey = dateLocale.extractDateOnly(res.checkIn);
      const checkOutKey = dateLocale.extractDateOnly(res.checkOut);
      const guest = res.guest;
      const unit = res.unit;
      const room = String(unit?.number || unit?.name || "—");
      const roomType = String(unit?.roomType?.name || unit?.type || "—");
      const pax = (Number(res.adults) || 0) + (Number(res.children) || 0) || 1;
      const nights = Number(res.nights) || 1;
      const channel = String(res.channel || res.bookingSource || "Direto");
      const notes = res.specialRequests || res.internalNotes || undefined;
      const vip = isVipGuest(guest);
      const roomStatus = mapUnitStatusToRoom(unit?.status);
      const balance = computeBalance(res);
      const reservationId = Number(res.id);

      if (inRange(checkInKey, fromKey, toKey) && !["cancelled", "no_show"].includes(String(res.status))) {
        movements.push({
          id: `in-${reservationId}`,
          reservationId,
          unitId: unit?.id ? Number(unit.id) : undefined,
          type: "arrival",
          guest: guestDisplayName(guest),
          room,
          roomType,
          moveDate: checkInKey,
          time: normalizeTime(res.checkInTime, "14:00"),
          pax,
          nights,
          channel,
          vip,
          notes: notes ? String(notes) : undefined,
          roomStatus,
          status: res.status === "checked_in" || res.status === "checked_out" ? "done" : "pending",
        });
      }

      if (inRange(checkOutKey, fromKey, toKey) && ["checked_in", "checked_out"].includes(String(res.status))) {
        movements.push({
          id: `out-${reservationId}`,
          reservationId,
          unitId: unit?.id ? Number(unit.id) : undefined,
          type: "departure",
          guest: guestDisplayName(guest),
          room,
          roomType,
          moveDate: checkOutKey,
          time: normalizeTime(res.checkOutTime, "12:00"),
          pax,
          nights,
          channel,
          vip,
          balance,
          notes: notes ? String(notes) : undefined,
          roomStatus: res.status === "checked_out" ? mapUnitStatusToRoom(unit?.status || "checkout") : roomStatus,
          status: res.status === "checked_out" ? "done" : "pending",
        });
      }
    }

    return movements;
  }, [data, fromKey, toKey, dateLocale]);

  const arrivals = items.filter((i) => i.type === "arrival");
  const departures = items.filter((i) => i.type === "departure");
  const readyRooms = arrivals.filter((a) => a.roomStatus === "clean").length;

  const stats = [
    { label: "Chegadas", value: `${arrivals.filter((a) => a.status === "done").length}/${arrivals.length}`, icon: PlaneLanding, cls: "text-primary bg-primary/10" },
    { label: "Saídas", value: `${departures.filter((a) => a.status === "done").length}/${departures.length}`, icon: PlaneTakeoff, cls: "text-warning bg-warning/10" },
    { label: "Quartos prontos", value: `${readyRooms}/${arrivals.length}`, icon: BedDouble, cls: "text-success bg-success/10" },
    { label: "Hóspedes esperados", value: arrivals.reduce((s, a) => s + a.pax, 0), icon: Users, cls: "text-accent-foreground bg-accent" },
  ];

  const apply = (list: Movement[]) =>
    list
      .filter((i) => `${i.guest} ${i.room}`.toLowerCase().includes(search.toLowerCase()))
      .filter((i) => {
        if (filter === "pending") return i.status === "pending";
        if (filter === "done") return i.status === "done";
        if (filter === "notready") return i.roomStatus !== "clean";
        if (filter === "vip") return i.vip;
        return true;
      })
      .sort((a, b) => {
        const byDate = a.moveDate.localeCompare(b.moveDate);
        if (byDate !== 0) return byDate;
        return a.time.localeCompare(b.time);
      });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["arrivals-departures"] });
    queryClient.invalidateQueries({ queryKey: ["room-map-data"] });
    queryClient.invalidateQueries({ queryKey: ["reservations"] });
  };

  const checkInMutation = useMutation({
    mutationFn: (reservationId: number) => api.checkInReservation(reservationId),
    onSuccess: () => invalidate(),
  });

  const checkOutMutation = useMutation({
    mutationFn: (reservationId: number) => api.checkOutReservation(reservationId),
    onSuccess: () => invalidate(),
  });

  const advanceRoomMutation = useMutation({
    mutationFn: async ({ unitId, next }: { unitId: number; next: RoomStatus }) => {
      await api.updateUnit(unitId, { status: roomStatusToUnitStatus[next] });
      return next;
    },
    onSuccess: () => invalidate(),
  });

  const openCheckInSheet = (m: Movement) => {
    if (m.type !== "arrival" || m.status === "done") return;
    if (m.roomStatus !== "clean") {
      toast.error(`Quarto ${m.room} ainda não está pronto`);
      return;
    }

    const res = (data || []).find((r) => Number(r.id) === m.reservationId);
    const amount = Number(res?.totalAmount) || 0;
    const paid = Number(res?.paidAmount) || 0;

    setCheckInReservationId(m.reservationId);
    setCheckInReservation({
      id: String(res?.reservationNumber || m.reservationId),
      guest: m.guest,
      email: res?.guest?.email || "",
      phone: res?.guest?.phone || "",
      room: m.room,
      roomType: m.roomType,
      propertyType: res?.property?.type || "",
      stayType: res?.stayType || "",
      checkIn: dateLocale.extractDateOnly(res?.checkIn) || m.moveDate,
      checkOut: dateLocale.extractDateOnly(res?.checkOut) || m.moveDate,
      nights: m.nights,
      guests: m.pax,
      status: String(res?.status || "confirmed"),
      amount,
      paid,
      channel: m.channel,
      createdAt: dateLocale.extractDateOnly(res?.createdAt) || m.moveDate,
    });
    setCheckInOpen(true);
  };

  const handleCheckInComplete = async () => {
    if (!checkInReservationId) return;
    try {
      await checkInMutation.mutateAsync(checkInReservationId);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao registrar check-in no sistema");
    }
  };

  const handleCheckOut = async (m: Movement) => {
    if (m.balance && m.balance > 0) {
      toast.warning(`Saldo de R$ ${m.balance.toFixed(2)} — verifique a conta do hóspede`);
    }
    setActionId(m.id);
    try {
      await checkOutMutation.mutateAsync(m.reservationId);
      toast.success(`Check-out de ${m.guest} realizado — governança notificada`);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao realizar check-out");
    } finally {
      setActionId(null);
    }
  };

  const handleAdvanceRoom = async (m: Movement) => {
    if (!m.unitId) return toast.error("Unidade não encontrada");
    const next = nextRoomStatus[m.roomStatus];
    if (next === m.roomStatus) return;
    setActionId(`room-${m.id}`);
    try {
      await advanceRoomMutation.mutateAsync({ unitId: m.unitId, next });
      toast.info(`Quarto ${m.room}: ${roomStatusInfo[next].label}`);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao atualizar status do quarto");
    } finally {
      setActionId(null);
    }
  };

  const progress = items.length
    ? Math.round((items.filter((i) => i.status === "done").length / items.length) * 100)
    : 0;

  const rangeLabel =
    fromKey === toKey
      ? dateLocale.formatDateOnly(fromKey)
      : `${dateLocale.formatDateOnly(fromKey)} — ${dateLocale.formatDateOnly(toKey)}`;

  const RoomBadge = ({ m }: { m: Movement }) => {
    const info = roomStatusInfo[m.roomStatus];
    const Icon = info.icon;
    const canAdvance = m.roomStatus !== "clean" && m.type === "arrival";
    const busy = actionId === `room-${m.id}`;
    return (
      <button
        disabled={!canAdvance || busy}
        onClick={() => handleAdvanceRoom(m)}
        title={canAdvance ? "Clique para avançar o status" : undefined}
        className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition", info.cls, canAdvance && "hover:opacity-80 cursor-pointer")}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />} {info.label}
      </button>
    );
  };

  const Row = ({ m }: { m: Movement }) => {
    const done = m.status === "done";
    const late = !done && m.type === "departure" && m.time < "11:00" && m.moveDate <= todayKey;
    const busy = actionId === m.id;
    const canOpenCheckIn = m.type === "arrival" && !done;

    return (
      <div
        role={canOpenCheckIn ? "button" : undefined}
        tabIndex={canOpenCheckIn ? 0 : undefined}
        onClick={() => {
          if (canOpenCheckIn) openCheckInSheet(m);
        }}
        onKeyDown={(e) => {
          if (!canOpenCheckIn) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openCheckInSheet(m);
          }
        }}
        className={cn(
          "flex items-center gap-4 rounded-xl border p-4 transition hover:shadow-md",
          done ? "bg-muted/40 opacity-70" : "bg-card",
          canOpenCheckIn && "cursor-pointer hover:border-primary/40",
        )}
      >
        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/10 text-primary">
          <span className="text-[10px] uppercase">Quarto</span>
          <span className="text-lg font-bold leading-none">{m.room}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold">{m.guest}</p>
            {m.vip && <Badge className="gap-1 bg-warning/15 text-warning border-warning/30" variant="outline"><Crown className="h-3 w-3" />VIP</Badge>}
            {late && <Badge variant="destructive">Atrasado</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {m.roomType} · {m.pax} pax · {m.nights} noite(s) · {m.channel}
          </p>
          {m.notes && <p className="mt-1 text-xs text-primary">📝 {m.notes}</p>}
        </div>
        <div className="hidden flex-col items-end gap-1 sm:flex">
          {isMultiDay && (
            <span className="text-xs font-medium text-muted-foreground">
              {dateLocale.formatDateOnly(m.moveDate)}
            </span>
          )}
          <span className="flex items-center gap-1 text-sm font-medium"><Clock className="h-3.5 w-3.5" />{m.time}</span>
          {m.type === "arrival" ? (
            <span onClick={(e) => e.stopPropagation()}>
              <RoomBadge m={m} />
            </span>
          ) : m.balance && m.balance > 0 ? (
            <span className="text-xs font-medium text-destructive">Saldo R$ {m.balance.toFixed(2)}</span>
          ) : (
            <span className="text-xs text-success">Conta quitada</span>
          )}
        </div>
        {done ? (
          <Badge variant="outline" className="gap-1 bg-success/10 text-success border-success/30"><CheckCircle2 className="h-3 w-3" />{m.type === "arrival" ? "Hospedado" : "Saiu"}</Badge>
        ) : m.type === "arrival" ? (
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              openCheckInSheet(m);
            }}
            disabled={m.roomStatus !== "clean"}
            className="gap-1"
          >
            <LogIn className="h-4 w-4" />
            Check-in
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              void handleCheckOut(m);
            }}
            disabled={busy}
            className="gap-1"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            Check-out
          </Button>
        )}
      </div>
    );
  };

  const fa = apply(arrivals);
  const fd = apply(departures);

  return (
    <DashboardLayout>
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Chegadas e Saídas</h1>
            <p className="text-muted-foreground">Painel da recepção e governança</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={rangePreset}
              onValueChange={(v) => {
                const preset = v as RangePreset;
                setRangePreset(preset);
                if (preset === "custom") {
                  setCustomFrom(todayKey);
                  setCustomTo(addDaysToKey(todayKey, 30));
                }
              }}
            >
              <SelectTrigger className="w-[190px]">
                <CalendarRange className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Período" />
              </SelectTrigger>
              <SelectContent>
                {RANGE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {rangePreset === "custom" ? (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  className="w-[150px]"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                />
                <span className="text-sm text-muted-foreground">até</span>
                <Input
                  type="date"
                  className="w-[150px]"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                />
              </div>
            ) : (
              <div className="min-w-[200px] rounded-md border px-4 py-2 text-center text-sm font-medium">
                {rangeLabel}
              </div>
            )}

            <Button variant="outline" className="gap-1" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Atualizar
            </Button>
            <Button variant="outline" className="gap-1" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir</Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardContent className="flex items-center gap-4 p-5">
                <div className={cn("rounded-xl p-3", s.cls)}><s.icon className="h-5 w-5" /></div>
                <div>
                  <p className="text-sm text-muted-foreground">{s.label}</p>
                  <p className="text-2xl font-bold">{isLoading ? "—" : s.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardContent className="space-y-2 p-5">
            <div className="flex justify-between text-sm">
              <span className="font-medium">{isMultiDay ? "Progresso do período" : "Progresso do dia"}</span>
              <span>{isLoading ? "—" : `${progress}%`}</span>
            </div>
            <Progress value={progress} />
            {arrivals.some((a) => a.status === "pending" && a.roomStatus !== "clean") && (
              <p className="flex items-center gap-1 pt-1 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                {arrivals.filter((a) => a.status === "pending" && a.roomStatus !== "clean").length} chegada(s) com quarto ainda não liberado
              </p>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Buscar hóspede ou quarto..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Tabs value={filter} onValueChange={setFilter}>
            <TabsList>
              <TabsTrigger value="all">Todos</TabsTrigger>
              <TabsTrigger value="pending">Pendentes</TabsTrigger>
              <TabsTrigger value="done">Concluídos</TabsTrigger>
              <TabsTrigger value="notready">Quarto não pronto</TabsTrigger>
              <TabsTrigger value="vip">VIP</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="mb-3 h-8 w-8 animate-spin" />
            Carregando chegadas e saídas…
          </div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2"><PlaneLanding className="h-5 w-5 text-primary" />Quem chega ({fa.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {fa.length ? fa.map((m) => <Row key={m.id} m={m} />) : <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma chegada no período</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2"><PlaneTakeoff className="h-5 w-5 text-warning" />Quem sai ({fd.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {fd.length ? fd.map((m) => <Row key={m.id} m={m} />) : <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma saída no período</p>}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <CheckInSheet
        open={checkInOpen}
        reservation={checkInReservation}
        onOpenChange={(open) => {
          setCheckInOpen(open);
          if (!open) setCheckInReservationId(null);
        }}
        onComplete={() => {
          void handleCheckInComplete();
        }}
      />
    </DashboardLayout>
  );
}
