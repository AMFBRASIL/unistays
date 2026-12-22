import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChefHat,
  Clock3,
  Eye,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Sparkles,
  User,
  Waves,
  BellRing,
  CreditCard,
  Wallet,
  Receipt,
  StickyNote,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type OrderStatus = "awaiting_proof" | "paid" | "preparing" | "delivered" | "cancelled";

type GuestOrderItem = {
  productId?: number;
  name: string;
  price: number;
  quantity: number;
};

type GuestOrderRow = {
  id: number;
  uuid: string;
  orderNumber: string;
  status: OrderStatus | string;
  chargeType: string;
  total: number;
  guestName: string;
  guestPhone?: string | null;
  unitNumber?: string | null;
  propertyId: number;
  propertyName?: string | null;
  notes?: string | null;
  items: GuestOrderItem[];
  proofUrl?: string | null;
  proofAiStatus?: string;
  proofAi?: { summary?: string; amount?: number; confidence?: number; match?: unknown } | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  awaiting_proof: "Aguardando comprovante",
  paid: "Liberado",
  preparing: "Preparando",
  delivered: "Entregue",
  cancelled: "Cancelado",
};

function formatWhen(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function minutesAgo(iso?: string | null) {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "agora";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function playChime() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.value = 0.0001;
    o.connect(g);
    g.connect(ctx.destination);
    const now = ctx.currentTime;
    g.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    o.start(now);
    o.stop(now + 0.4);
  } catch {
    /* ignore */
  }
}

export default function PoolBar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [propertyId, setPropertyId] = useState<number | "all">("all");
  const [soundOn, setSoundOn] = useState(true);
  const [nowTick, setNowTick] = useState(0);
  const [detailsOrder, setDetailsOrder] = useState<GuestOrderRow | null>(null);
  const seenPaidRef = useRef<Set<number>>(new Set());
  const primedRef = useRef(false);

  useEffect(() => {
    const id = "pool-bar-fonts";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap";
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNowTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const propertiesQuery = useQuery({
    queryKey: ["properties", "pool-bar"],
    queryFn: async () => {
      const res = await api.getProperties();
      if (!res.success) throw new Error(res.error?.message || "Falha ao carregar propriedades");
      return (res.data?.properties || []) as Array<{ id: number; name: string }>;
    },
  });

  const ordersQuery = useQuery({
    queryKey: ["guest-orders-staff", propertyId],
    queryFn: async () => {
      const res = await api.getGuestOrdersStaff({
        propertyId: propertyId === "all" ? undefined : propertyId,
        days: 2,
      });
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || "Falha ao carregar pedidos");
      }
      return res.data;
    },
    refetchInterval: 6000,
  });

  useEffect(() => {
    const orders = ordersQuery.data?.orders || [];
    const proofIds = orders.filter((o) => o.status === "awaiting_proof").map((o) => o.id);
    if (!primedRef.current) {
      proofIds.forEach((id) => seenPaidRef.current.add(id));
      primedRef.current = true;
      return;
    }
    const fresh = proofIds.filter((id) => !seenPaidRef.current.has(id));
    if (fresh.length && soundOn) playChime();
    proofIds.forEach((id) => seenPaidRef.current.add(id));
  }, [ordersQuery.data, soundOn]);

  const statusMutation = useMutation({
    mutationFn: async (payload: { uuid: string; status: OrderStatus }) => {
      const res = await api.updateGuestOrderStatus(payload.uuid, payload.status);
      if (!res.success) throw new Error(res.error?.message || "Falha ao atualizar");
      return res.data;
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["guest-orders-staff"] });
      if (vars.status === "paid") toast.success("Comprovante validado — liberado para preparo");
      if (vars.status === "cancelled") toast.success("Pedido cancelado — estoque devolvido");
    },
    onError: (e: any) => toast.error(e?.message || "Erro ao atualizar status"),
  });

  const columns = useMemo(() => {
    void nowTick;
    const orders = (ordersQuery.data?.orders || []) as GuestOrderRow[];
    return {
      awaitingProof: orders.filter((o) => o.status === "awaiting_proof"),
      paid: orders.filter((o) => o.status === "paid"),
      preparing: orders.filter((o) => o.status === "preparing"),
      delivered: orders.filter((o) => o.status === "delivered").slice(-24).reverse(),
    };
  }, [ordersQuery.data, nowTick]);

  const counts = ordersQuery.data?.counts || {
    awaitingProof: 0,
    paid: 0,
    preparing: 0,
    delivered: 0,
    cancelled: 0,
  };

  return (
      <div
        className="min-h-screen p-4 sm:p-6"
        style={{
          fontFamily: "'IBM Plex Sans', sans-serif",
          background:
            "radial-gradient(900px 420px at 0% 0%, rgba(13,148,136,0.18), transparent 55%), radial-gradient(700px 380px at 100% 0%, rgba(245,158,11,0.12), transparent 50%), linear-gradient(165deg, #0b1220 0%, #111827 42%, #0f172a 100%)",
        }}
      >
        {/* Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <button
                type="button"
                onClick={() => navigate("/dashboard")}
                className="h-9 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Sair
              </button>
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1 text-[11px] uppercase tracking-[0.22em] text-teal-200/90">
                <Waves className="h-3.5 w-3.5" />
                Operação ao vivo
              </div>
            </div>
            <h1
              className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight"
              style={{ fontFamily: "Outfit, sans-serif" }}
            >
              Bar / Piscina
            </h1>
            <p className="mt-1.5 text-slate-400 text-sm max-w-xl">
              Fila de pedidos do cardápio QR — prepare, entregue e acompanhe em tempo real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={propertyId === "all" ? "all" : String(propertyId)}
              onChange={(e) =>
                setPropertyId(e.target.value === "all" ? "all" : Number(e.target.value))
              }
              className="h-10 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-slate-100 outline-none focus:ring-2 focus:ring-teal-500/40 min-w-[200px]"
            >
              <option value="all" className="bg-slate-900">
                Todos os empreendimentos
              </option>
              {(propertiesQuery.data || []).map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900">
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              className={cn(
                "h-10 inline-flex items-center gap-2 rounded-xl border px-3 text-sm font-medium transition",
                soundOn
                  ? "border-amber-400/40 bg-amber-400/15 text-amber-100"
                  : "border-white/10 bg-white/5 text-slate-400",
              )}
            >
              <BellRing className="h-4 w-4" />
              {soundOn ? "Som on" : "Som off"}
            </button>

            <button
              type="button"
              onClick={() => void ordersQuery.refetch()}
              className="h-10 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-slate-200 hover:bg-white/10"
            >
              {ordersQuery.isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Atualizar
            </button>
          </div>
        </header>

        {/* KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          {[
            {
              label: "Comprovante",
              value: counts.awaitingProof ?? 0,
              accent: "text-orange-300",
              ring: "border-orange-400/30",
            },
            { label: "Liberados", value: counts.paid, accent: "text-amber-300", ring: "border-amber-400/25" },
            { label: "Preparando", value: counts.preparing, accent: "text-sky-300", ring: "border-sky-400/25" },
            { label: "Entregues", value: counts.delivered, accent: "text-emerald-300", ring: "border-emerald-400/25" },
            { label: "Cancelados", value: counts.cancelled, accent: "text-rose-300", ring: "border-rose-400/20" },
          ].map((k) => (
            <div
              key={k.label}
              className={cn(
                "rounded-2xl border bg-white/[0.04] backdrop-blur px-4 py-3",
                k.ring,
              )}
            >
              <p className="text-[11px] uppercase tracking-wider text-slate-400">{k.label}</p>
              <p
                className={cn("text-3xl font-bold mt-1", k.accent)}
                style={{ fontFamily: "Outfit, sans-serif" }}
              >
                {k.value}
              </p>
            </div>
          ))}
        </div>

        {ordersQuery.isLoading ? (
          <div className="flex items-center justify-center py-24 text-slate-400 gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-teal-300" />
            Carregando fila…
          </div>
        ) : ordersQuery.isError ? (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-6 text-rose-100">
            {(ordersQuery.error as Error)?.message || "Erro ao carregar pedidos."}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-4 gap-4">
            <BoardColumn
              title="Aguardando comprovante"
              subtitle="Cliente disse que pagou — validar PIX"
              icon={Receipt}
              tone="orange"
              count={columns.awaitingProof.length}
              empty="Nenhum comprovante pendente"
            >
              {columns.awaitingProof.map((order) => (
                <OrderCard
                  key={order.uuid}
                  order={order}
                  busy={statusMutation.isPending}
                  proofMode
                  onOpenDetails={() => setDetailsOrder(order)}
                  onApproveProof={() =>
                    statusMutation.mutate({ uuid: order.uuid, status: "paid" })
                  }
                  onRejectProof={() =>
                    statusMutation.mutate({ uuid: order.uuid, status: "cancelled" })
                  }
                />
              ))}
            </BoardColumn>

            <BoardColumn
              title="Liberados"
              subtitle="Comprovante ok — iniciar preparo"
              icon={Sparkles}
              tone="amber"
              count={columns.paid.length}
              empty="Nenhum pedido liberado"
            >
              {columns.paid.map((order) => (
                <OrderCard
                  key={order.uuid}
                  order={order}
                  busy={statusMutation.isPending}
                  primaryLabel="Iniciar preparo"
                  primaryIcon={ChefHat}
                  onOpenDetails={() => setDetailsOrder(order)}
                  onPrimary={() =>
                    statusMutation.mutate({ uuid: order.uuid, status: "preparing" })
                  }
                  onCancel={() => statusMutation.mutate({ uuid: order.uuid, status: "cancelled" })}
                  onDeliver={() =>
                    statusMutation.mutate({ uuid: order.uuid, status: "delivered" })
                  }
                />
              ))}
            </BoardColumn>

            <BoardColumn
              title="Preparando"
              subtitle="Em produção no bar"
              icon={ChefHat}
              tone="sky"
              count={columns.preparing.length}
              empty="Nada em preparo"
            >
              {columns.preparing.map((order) => (
                <OrderCard
                  key={order.uuid}
                  order={order}
                  busy={statusMutation.isPending}
                  primaryLabel="Marcar entregue"
                  primaryIcon={CheckCircle2}
                  onOpenDetails={() => setDetailsOrder(order)}
                  onPrimary={() =>
                    statusMutation.mutate({ uuid: order.uuid, status: "delivered" })
                  }
                  onCancel={() => statusMutation.mutate({ uuid: order.uuid, status: "cancelled" })}
                />
              ))}
            </BoardColumn>

            <BoardColumn
              title="Entregues"
              subtitle="Últimos concluídos"
              icon={CheckCircle2}
              tone="emerald"
              count={columns.delivered.length}
              empty="Nenhuma entrega recente"
            >
              {columns.delivered.map((order) => (
                <OrderCard
                  key={order.uuid}
                  order={order}
                  busy={false}
                  done
                  onOpenDetails={() => setDetailsOrder(order)}
                />
              ))}
            </BoardColumn>
          </div>
        )}

        <OrderDetailsModal
          order={detailsOrder}
          open={!!detailsOrder}
          onOpenChange={(open) => {
            if (!open) setDetailsOrder(null);
          }}
        />
      </div>
  );
}

function BoardColumn({
  title,
  subtitle,
  icon: Icon,
  tone,
  count,
  empty,
  children,
}: {
  title: string;
  subtitle: string;
  icon: typeof Sparkles;
  tone: "orange" | "amber" | "sky" | "emerald";
  count: number;
  empty: string;
  children: ReactNode;
}) {
  const toneMap = {
    orange: "from-orange-500/25 to-transparent border-orange-400/30 text-orange-200",
    amber: "from-amber-500/20 to-transparent border-amber-400/20 text-amber-200",
    sky: "from-sky-500/20 to-transparent border-sky-400/20 text-sky-200",
    emerald: "from-emerald-500/20 to-transparent border-emerald-400/20 text-emerald-200",
  };
  return (
    <section className="rounded-3xl border border-white/10 bg-black/20 backdrop-blur-sm min-h-[420px] flex flex-col overflow-hidden">
      <div className={cn("px-4 py-4 border-b border-white/10 bg-gradient-to-r", toneMap[tone])}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/25">
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <h2
                className="text-lg font-bold text-white leading-none"
                style={{ fontFamily: "Outfit, sans-serif" }}
              >
                {title}
              </h2>
              <p className="text-xs text-white/55 mt-1">{subtitle}</p>
            </div>
          </div>
          <span className="min-w-8 h-8 rounded-full bg-black/30 text-white text-sm font-bold flex items-center justify-center">
            {count}
          </span>
        </div>
      </div>
      <div className="flex-1 p-3 space-y-3 overflow-auto max-h-[70vh]">
        {count === 0 ? (
          <div className="h-40 flex items-center justify-center text-sm text-slate-500">{empty}</div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function OrderCard({
  order,
  busy,
  primaryLabel,
  primaryIcon: PrimaryIcon,
  onPrimary,
  onCancel,
  onDeliver,
  onOpenDetails,
  done,
  proofMode,
  onApproveProof,
  onRejectProof,
}: {
  order: GuestOrderRow;
  busy: boolean;
  primaryLabel?: string;
  primaryIcon?: typeof CheckCircle2;
  onPrimary?: () => void;
  onCancel?: () => void;
  onDeliver?: () => void;
  onOpenDetails?: () => void;
  done?: boolean;
  proofMode?: boolean;
  onApproveProof?: () => void;
  onRejectProof?: () => void;
}) {
  const age = minutesAgo(order.paidAt || order.updatedAt || order.createdAt);
  const urgent =
    (order.status === "paid" &&
      order.paidAt &&
      Date.now() - new Date(order.paidAt).getTime() > 8 * 60 * 1000) ||
    (order.status === "awaiting_proof" &&
      Date.now() - new Date(order.updatedAt || order.createdAt).getTime() > 5 * 60 * 1000);

  return (
    <article
      className={cn(
        "rounded-2xl border bg-gradient-to-b from-white/[0.07] to-white/[0.03] p-3.5 shadow-lg shadow-black/20 transition",
        urgent ? "border-amber-400/50 ring-1 ring-amber-400/30" : "border-white/10",
        proofMode && "border-orange-400/40 ring-1 ring-orange-400/20",
        done && "opacity-80",
      )}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <p
            className="text-sm font-bold text-white tracking-wide"
            style={{ fontFamily: "Outfit, sans-serif" }}
          >
            {order.orderNumber}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
            <Clock3 className="h-3 w-3" />
            {age}
            {urgent ? <span className="text-amber-300 font-semibold ml-1">· atrasado</span> : null}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
              order.chargeType === "room"
                ? "bg-sky-400/15 text-sky-200 border border-sky-400/25"
                : "bg-teal-400/15 text-teal-200 border border-teal-400/25",
            )}
          >
            {order.chargeType === "room" ? (
              <CreditCard className="h-3 w-3" />
            ) : (
              <Wallet className="h-3 w-3" />
            )}
            {order.chargeType === "room" ? "Conta" : "PIX"}
          </span>
          <span className="text-sm font-bold text-white">{money(order.total)}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-1 text-xs text-slate-200">
          <User className="h-3 w-3 text-slate-400" />
          {order.guestName || "Convidado"}
        </span>
        {order.unitNumber ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/10 border border-amber-400/20 px-2 py-1 text-xs text-amber-100 font-semibold">
            Un. {order.unitNumber}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-1 text-xs text-slate-400">
            Convidado
          </span>
        )}
        {order.propertyName ? (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 px-2 py-1 text-[11px] text-slate-400">
            <MapPin className="h-3 w-3" />
            {order.propertyName}
          </span>
        ) : null}
      </div>

      <ul className="space-y-1.5 mb-3">
        {(order.items || []).slice(0, 3).map((it, idx) => (
          <li
            key={`${order.uuid}-${idx}`}
            className="flex items-center justify-between gap-2 text-sm rounded-lg bg-black/25 px-2.5 py-1.5"
          >
            <span className="text-slate-100 min-w-0 truncate">
              <span className="font-bold text-teal-300 mr-1.5">{it.quantity}×</span>
              {it.name}
            </span>
            <span className="text-slate-400 text-xs shrink-0">{money(it.price * it.quantity)}</span>
          </li>
        ))}
        {(order.items || []).length > 3 ? (
          <li className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            +{(order.items || []).length - 3} item(ns) — abra os detalhes
          </li>
        ) : null}
      </ul>

      {order.notes ? (
        <p className="mb-3 line-clamp-2 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-1.5 text-xs text-amber-100">
          Obs.: {order.notes}
        </p>
      ) : null}

      <button
        type="button"
        onClick={onOpenDetails}
        className="mb-2 w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 text-sm font-semibold text-slate-100 inline-flex items-center justify-center gap-2 hover:bg-white/10"
      >
        <Eye className="h-4 w-4" />
        Ver detalhes do pedido
      </button>

      {proofMode && (order.proofUrl || order.proofAi?.summary || order.proofAiStatus) ? (
        <div className="mb-3 rounded-xl border border-orange-400/25 bg-orange-500/10 p-2.5 space-y-2">
          {order.proofUrl ? (
            <a
              href={order.proofUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-orange-100 underline underline-offset-2"
            >
              Ver comprovante enviado
            </a>
          ) : null}
          {order.proofAiStatus && order.proofAiStatus !== "none" ? (
            <p className="text-[11px] uppercase tracking-wide text-orange-200/80">
              IA: {order.proofAiStatus}
            </p>
          ) : null}
          {order.proofAi?.summary ? (
            <p className="text-xs text-slate-200 leading-snug">{String(order.proofAi.summary)}</p>
          ) : null}
        </div>
      ) : null}

      {proofMode ? (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={onApproveProof}
            className="w-full min-h-[52px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm sm:text-base px-3 py-3 inline-flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-emerald-900/30"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            Cliente mostrou comprovante
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Cancelar este pedido e devolver os itens ao estoque?")) {
                onRejectProof?.();
              }
            }}
            className="w-full min-h-[48px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm tracking-wide px-3 py-3 inline-flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-rose-900/40"
          >
            <Ban className="h-5 w-5 shrink-0" />
            CANCELAR
          </button>
        </div>
      ) : !done ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {onPrimary && PrimaryIcon && (
              <button
                type="button"
                disabled={busy}
                onClick={onPrimary}
                className="flex-1 min-w-[140px] h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <PrimaryIcon className="h-4 w-4" />
                {primaryLabel}
              </button>
            )}
            {onDeliver && order.status === "paid" && (
              <button
                type="button"
                disabled={busy}
                onClick={onDeliver}
                className="h-11 px-3 rounded-xl border border-emerald-400/30 text-emerald-200 text-xs font-semibold hover:bg-emerald-400/10 disabled:opacity-60"
                title="Entregar direto"
              >
                Entregar
              </button>
            )}
          </div>
          {onCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Cancelar este pedido e devolver os itens ao estoque?")) {
                  onCancel();
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm tracking-wide px-3 py-2.5 inline-flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-rose-900/40"
            >
              <Ban className="h-4 w-4 shrink-0" />
              CANCELAR
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

function OrderDetailsModal({
  order,
  open,
  onOpenChange,
}: {
  order: GuestOrderRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!order) return null;
  const items = order.items || [];
  const itemsTotal = items.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] w-[min(96vw,560px)] max-w-none overflow-hidden border-white/10 bg-[#0f172a] p-0 text-slate-100 shadow-2xl sm:rounded-3xl [&>button]:hidden"
        style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
      >
        <div className="border-b border-white/10 bg-gradient-to-r from-teal-500/20 to-transparent px-5 py-4">
          <DialogHeader className="space-y-2 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-teal-200/80">Detalhes do pedido</p>
                <DialogTitle
                  className="mt-1 text-2xl font-extrabold tracking-tight text-white"
                  style={{ fontFamily: "Outfit, sans-serif" }}
                >
                  {order.orderNumber}
                </DialogTitle>
                <DialogDescription className="mt-1 text-slate-400">
                  Conferência completa para o preparador, sem cortar item ou observação.
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                aria-label="Fechar detalhes"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="rounded-full border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-100">
                {STATUS_LABEL[order.status] || order.status}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                {order.chargeType === "room" ? "Conta do quarto" : "PIX"}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                {money(order.total)}
              </span>
            </div>
          </DialogHeader>
        </div>

        <div className="max-h-[calc(90vh-180px)] space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <DetailTile icon={User} label="Cliente" value={order.guestName || "Convidado"} />
            <DetailTile
              icon={Phone}
              label="Telefone"
              value={order.guestPhone || "Não informado"}
            />
            <DetailTile
              icon={MapPin}
              label="Unidade"
              value={order.unitNumber ? `Un. ${order.unitNumber}` : "Convidado / sem unidade"}
            />
            <DetailTile
              icon={Waves}
              label="Empreendimento"
              value={order.propertyName || `Propriedade #${order.propertyId}`}
            />
            <DetailTile icon={Clock3} label="Criado em" value={formatWhen(order.createdAt)} />
            <DetailTile icon={CheckCircle2} label="Pago / liberado" value={formatWhen(order.paidAt)} />
          </div>

          {order.notes ? (
            <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4">
              <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
                <StickyNote className="h-3.5 w-3.5" />
                Observações do cliente
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-amber-50">{order.notes}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-400">
              Sem observações neste pedido.
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Itens para preparar</p>
              <p className="text-xs text-slate-500">{items.length} item(ns)</p>
            </div>
            <ul className="space-y-2">
              {items.map((it, idx) => (
                <li
                  key={`${order.uuid}-detail-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-snug text-white">
                      <span className="mr-2 inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-teal-400/15 px-1.5 text-sm font-extrabold text-teal-200">
                        {it.quantity}×
                      </span>
                      {it.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">Unitário {money(it.price)}</p>
                  </div>
                  <p className="shrink-0 text-sm font-bold text-white">{money(it.price * it.quantity)}</p>
                </li>
              ))}
            </ul>
          </div>

          {(order.proofUrl || order.proofAi?.summary) && (
            <div className="rounded-2xl border border-orange-400/25 bg-orange-500/10 p-4 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-orange-200">Comprovante</p>
              {order.proofUrl ? (
                <a
                  href={order.proofUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-semibold text-orange-100 underline underline-offset-2"
                >
                  Abrir comprovante enviado
                </a>
              ) : null}
              {order.proofAi?.summary ? (
                <p className="text-sm text-slate-200">{String(order.proofAi.summary)}</p>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-black/20 px-5 py-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Total do pedido</p>
            <p className="text-xl font-extrabold text-white" style={{ fontFamily: "Outfit, sans-serif" }}>
              {money(order.total || itemsTotal)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-11 rounded-xl bg-teal-500 px-5 text-sm font-bold text-slate-950 hover:bg-teal-400"
          >
            Fechar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DetailTile({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof User;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-white break-words">{value}</p>
    </div>
  );
}
