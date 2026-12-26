import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { LateralSheet, LateralSheetSummary } from "@/components/registrations/LateralSheet";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  ChefHat,
  Clock3,
  CreditCard,
  Hash,
  Loader2,
  MapPin,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  StickyNote,
  User,
  Wallet,
  Waves,
} from "lucide-react";

type OrderStatus =
  | "pending_payment"
  | "awaiting_proof"
  | "paid"
  | "preparing"
  | "delivered"
  | "cancelled";

type GuestOrderItem = {
  productId?: number;
  name: string;
  price: number;
  quantity: number;
  image?: string | null;
};

type ProofAi = {
  summary?: string;
  amount?: number | null;
  confidence?: number | null;
  isPixReceipt?: boolean;
  date?: string | null;
  time?: string | null;
  payerName?: string | null;
  receiverName?: string | null;
  pixKey?: string | null;
  txid?: string | null;
  institution?: string | null;
  statusText?: string | null;
  mismatchReasons?: string[];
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
  guestId?: number | null;
  unitId?: number | null;
  unitNumber?: string | null;
  propertyId: number;
  propertyName?: string | null;
  reservationId?: number | null;
  notes?: string | null;
  items: GuestOrderItem[];
  pixProvider?: string | null;
  pixTxid?: string | null;
  pixBrCode?: string | null;
  transactionId?: number | null;
  stockReserved?: boolean;
  proofUrl?: string | null;
  proofAiStatus?: string;
  proofAi?: ProofAi | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

const STATUS_META: Record<string, { label: string; chip: string; dot: string }> = {
  pending_payment: {
    label: "Aguardando pagamento",
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  },
  awaiting_proof: {
    label: "Aguardando comprovante",
    chip: "bg-orange-50 text-orange-800 border-orange-200",
    dot: "bg-orange-500",
  },
  paid: {
    label: "Liberado",
    chip: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  preparing: {
    label: "Preparando",
    chip: "bg-sky-50 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
  },
  delivered: {
    label: "Entregue",
    chip: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
  cancelled: {
    label: "Cancelado",
    chip: "bg-rose-50 text-rose-800 border-rose-200",
    dot: "bg-rose-500",
  },
};

const PROOF_AI_LABEL: Record<string, string> = {
  none: "Sem análise",
  matched: "Comprovante confere",
  mismatch: "Comprovante divergente",
  inconclusive: "Análise inconclusiva",
  error: "Falha na análise",
};

const FILTERS: Array<{ id: "all" | OrderStatus; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "pending_payment", label: "Pagamento" },
  { id: "awaiting_proof", label: "Comprovante" },
  { id: "paid", label: "Liberados" },
  { id: "preparing", label: "Preparando" },
  { id: "delivered", label: "Entregues" },
  { id: "cancelled", label: "Cancelados" },
];

const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatWhen(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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

function textOrDash(value?: string | number | null) {
  if (value == null) return "—";
  const text = String(value).trim();
  return text || "—";
}

export default function GuestOrdersAdmin() {
  const queryClient = useQueryClient();
  const [propertyId, setPropertyId] = useState<number | "all">("all");
  const [days, setDays] = useState(7);
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [search, setSearch] = useState("");
  const [details, setDetails] = useState<GuestOrderRow | null>(null);

  const propertiesQuery = useQuery({
    queryKey: ["properties", "guest-orders-admin"],
    queryFn: async () => {
      const res = await api.getProperties();
      if (!res.success) throw new Error(res.error?.message || "Falha ao carregar propriedades");
      return (res.data?.properties || []) as Array<{ id: number; name: string }>;
    },
  });

  const ordersQuery = useQuery({
    queryKey: ["guest-orders-admin", propertyId, days],
    queryFn: async () => {
      const res = await api.getGuestOrdersStaff({
        propertyId: propertyId === "all" ? undefined : propertyId,
        days,
        scope: "admin",
      });
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || "Falha ao carregar pedidos");
      }
      return res.data;
    },
    refetchInterval: 6000,
  });

  const statusMutation = useMutation({
    mutationFn: async (payload: { uuid: string; status: OrderStatus }) => {
      const res = await api.updateGuestOrderStatus(payload.uuid, payload.status);
      if (!res.success) throw new Error(res.error?.message || "Falha ao atualizar");
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["guest-orders-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["guest-orders-staff"] });
      toast.success("Pedido atualizado");
    },
    onError: (e: Error) => toast.error(e.message || "Erro ao atualizar status"),
  });

  const orders = (ordersQuery.data?.orders || []) as GuestOrderRow[];
  const counts = ordersQuery.data?.counts || {
    pendingPayment: 0,
    awaitingProof: 0,
    paid: 0,
    preparing: 0,
    delivered: 0,
    cancelled: 0,
  };

  useEffect(() => {
    if (!details) return;
    const fresh = orders.find((order) => order.uuid === details.uuid);
    if (fresh && fresh.updatedAt !== details.updatedAt) setDetails(fresh);
  }, [orders, details]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        order.orderNumber,
        order.guestName,
        order.guestPhone,
        order.unitNumber,
        order.propertyName,
        order.notes,
        order.pixTxid,
        ...(order.items || []).map((it) => it.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, search, statusFilter]);

  const openCount =
    (counts.pendingPayment || 0) +
    (counts.awaitingProof || 0) +
    (counts.paid || 0) +
    (counts.preparing || 0);

  return (
    <DashboardLayout>
      <div className="w-full space-y-5 pb-10">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-5 text-white shadow-xl sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-300" />
                Gestão · ao vivo
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Pedidos</h1>
              <p className="mt-1 text-sm text-slate-300">
                Todos os pedidos do cardápio QR. Toque em uma venda para abrir o detalhe completo.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 lg:justify-end">
              <select
                value={propertyId === "all" ? "all" : String(propertyId)}
                onChange={(e) =>
                  setPropertyId(e.target.value === "all" ? "all" : Number(e.target.value))
                }
                className="h-11 min-w-[200px] rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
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
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="h-11 rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
              >
                <option value={1} className="bg-slate-900">Hoje</option>
                <option value={7} className="bg-slate-900">7 dias</option>
                <option value={14} className="bg-slate-900">14 dias</option>
                <option value={30} className="bg-slate-900">30 dias</option>
              </select>
              <button
                type="button"
                onClick={() => void ordersQuery.refetch()}
                className="inline-flex h-11 items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white"
              >
                {ordersQuery.isFetching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Atualizar
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Em aberto", value: openCount },
              { label: "Pagamento", value: counts.pendingPayment || 0 },
              { label: "Comprovante", value: counts.awaitingProof || 0 },
              { label: "Liberados", value: counts.paid || 0 },
              { label: "Preparando", value: counts.preparing || 0 },
              { label: "Entregues", value: counts.delivered || 0 },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-center">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">{kpi.label}</p>
                <p className="text-2xl font-bold">{kpi.value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mx-auto w-full">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pedido, cliente, unidade, item..."
            className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-3 text-base outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={cn(
                "h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold",
                statusFilter === f.id
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {ordersQuery.isLoading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            Carregando pedidos…
          </div>
        ) : ordersQuery.isError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center text-rose-800">
            {(ordersQuery.error as Error)?.message || "Erro ao carregar pedidos."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">Nenhum pedido neste filtro</p>
            <p className="mt-1 text-sm text-slate-500">Os pedidos do cardápio aparecem aqui em tempo real.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="hidden grid-cols-[1.3fr_1.3fr_1.6fr_0.9fr_0.7fr] gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 xl:grid">
              <span>Pedido</span>
              <span>Cliente</span>
              <span>Itens</span>
              <span>Status</span>
              <span className="text-right">Total</span>
            </div>
            <div className="divide-y divide-slate-100">
              {filtered.map((order) => {
                const meta = STATUS_META[order.status] || STATUS_META.pending_payment;
                const preview = (order.items || [])
                  .slice(0, 2)
                  .map((it) => `${it.quantity}× ${it.name}`)
                  .join(" · ");
                return (
                  <button
                    key={order.uuid}
                    type="button"
                    onClick={() => setDetails(order)}
                    className="flex w-full flex-col gap-2 px-4 py-4 text-left transition hover:bg-teal-50/40 xl:grid xl:grid-cols-[1.3fr_1.3fr_1.6fr_0.9fr_0.7fr] xl:items-center xl:gap-3 xl:px-5"
                  >
                    <div className="min-w-0">
                      <p className="whitespace-nowrap text-sm font-bold text-slate-900">{order.orderNumber}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatWhen(order.createdAt)} · {minutesAgo(order.createdAt)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {order.guestName || "Convidado"}
                        {order.unitNumber ? ` · Un. ${order.unitNumber}` : ""}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {order.propertyName || `Propriedade #${order.propertyId}`}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm text-slate-600">{preview || "Sem itens"}</p>
                      {(order.items || []).length > 2 ? (
                        <p className="text-xs text-slate-400">+{(order.items || []).length - 2} item(ns)</p>
                      ) : null}
                      {order.notes ? (
                        <p className="mt-1 line-clamp-1 text-xs text-amber-700">Obs.: {order.notes}</p>
                      ) : null}
                    </div>
                    <div>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                          meta.chip,
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 xl:block xl:text-right">
                      <p className="text-sm font-extrabold text-slate-900">{money(order.total)}</p>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        {order.chargeType === "room" ? "Conta" : "PIX"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <OrderDetailsSheet
        order={details}
        open={!!details}
        busy={statusMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDetails(null);
        }}
        onStatus={(status) => {
          if (!details) return;
          statusMutation.mutate({ uuid: details.uuid, status });
        }}
      />
    </DashboardLayout>
  );
}

function OrderDetailsSheet({
  order,
  open,
  busy,
  onOpenChange,
  onStatus,
}: {
  order: GuestOrderRow | null;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onStatus: (status: OrderStatus) => void;
}) {
  if (!order) return null;
  const meta = STATUS_META[order.status] || STATUS_META.pending_payment;
  const items = order.items || [];
  const itemsTotal = items.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0);
  const proof = order.proofAi;

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title={order.orderNumber}
      subtitle={`${order.guestName || "Convidado"} · ${order.propertyName || `Propriedade #${order.propertyId}`}`}
      badge="Pedidos"
      badgeIcon={ShoppingBag}
      headerMeta={money(order.total)}
      maxWidthClass="sm:max-w-6xl"
      sidebar={
        <div className="flex h-full flex-col">
          <LateralSheetSummary
            title="Venda"
            rows={[
              { label: "Status", value: meta.label, emphasis: true },
              { label: "Cobrança", value: order.chargeType === "room" ? "Conta do quarto" : "PIX" },
              { label: "Itens", value: String(items.length) },
              { label: "Total", value: money(order.total), emphasis: true },
            ]}
          />
          <LateralSheetSummary
            title="Cliente"
            rows={[
              { label: "Nome", value: order.guestName || "Convidado" },
              { label: "Unidade", value: order.unitNumber ? `Un. ${order.unitNumber}` : "Sem unidade" },
              { label: "Telefone", value: textOrDash(order.guestPhone) },
            ]}
          />
          <div className="mt-auto px-4 pb-4">
            <p className="text-xs text-slate-500">Criado em {formatWhen(order.createdAt)}</p>
          </div>
        </div>
      }
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          {order.status === "awaiting_proof" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus("paid")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              Validar comprovante e liberar
            </button>
          ) : null}
          {order.status === "paid" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus("preparing")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              <ChefHat className="h-4 w-4" />
              Iniciar preparo
            </button>
          ) : null}
          {order.status === "preparing" || order.status === "paid" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus("delivered")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              Marcar entregue
            </button>
          ) : null}
          {["pending_payment", "awaiting_proof", "paid", "preparing"].includes(order.status) ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Cancelar este pedido e devolver os itens ao estoque?")) {
                  onStatus("cancelled");
                }
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              <Ban className="h-4 w-4" />
              Cancelar pedido
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
          >
            Fechar
          </button>
        </div>
      }
    >
      <div className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide", meta.chip)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
            {meta.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
            {order.chargeType === "room" ? <CreditCard className="h-3 w-3" /> : <Wallet className="h-3 w-3" />}
            {order.chargeType === "room" ? "Conta do quarto" : "PIX"}
          </span>
          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
            {items.length} item(ns)
          </span>
        </div>

        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Cliente e entrega</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <InfoTile icon={User} label="Cliente" value={order.guestName || "Convidado"} />
            <InfoTile icon={Phone} label="Telefone" value={textOrDash(order.guestPhone)} />
            <InfoTile icon={Hash} label="Hóspede" value={order.guestId ? `#${order.guestId}` : "Não vinculado"} />
            <InfoTile
              icon={MapPin}
              label="Unidade"
              value={order.unitNumber ? `Un. ${order.unitNumber}` : "Convidado / sem unidade"}
            />
            <InfoTile icon={Hash} label="Unidade interna" value={order.unitId ? `#${order.unitId}` : "—"} />
            <InfoTile
              icon={Waves}
              label="Empreendimento"
              value={order.propertyName || `Propriedade #${order.propertyId}`}
            />
            <InfoTile icon={Hash} label="Reserva" value={order.reservationId ? `#${order.reservationId}` : "Sem reserva"} />
            <InfoTile icon={Clock3} label="Criado em" value={formatWhen(order.createdAt)} />
            <InfoTile icon={Clock3} label="Atualizado em" value={formatWhen(order.updatedAt)} />
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Pagamento</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <InfoTile
              icon={order.chargeType === "room" ? CreditCard : Wallet}
              label="Forma"
              value={order.chargeType === "room" ? "Conta do quarto" : "PIX"}
            />
            <InfoTile icon={CheckCircle2} label="Pago / liberado" value={formatWhen(order.paidAt)} />
            <InfoTile icon={Receipt} label="Provedor PIX" value={textOrDash(order.pixProvider)} />
            <InfoTile icon={Hash} label="TXID" value={textOrDash(order.pixTxid)} />
            <InfoTile icon={Hash} label="Transação" value={order.transactionId ? `#${order.transactionId}` : "—"} />
            <InfoTile
              icon={ShoppingBag}
              label="Estoque"
              value={order.stockReserved ? "Reservado neste pedido" : "Sem reserva de estoque"}
            />
          </div>
          {order.pixBrCode ? (
            <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Código PIX</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-700">{order.pixBrCode}</p>
            </div>
          ) : null}
        </section>

        <section>
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Identificação</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <InfoTile icon={Hash} label="Número" value={order.orderNumber} />
            <InfoTile icon={Hash} label="ID interno" value={String(order.id)} />
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 sm:col-span-2">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">UUID</p>
              <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-900">{order.uuid}</p>
            </div>
          </div>
        </section>

        {order.notes ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              <StickyNote className="h-3.5 w-3.5" />
              Observações
            </p>
            <p className="whitespace-pre-wrap text-sm text-amber-950">{order.notes}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
            Sem observações neste pedido.
          </div>
        )}

        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Itens</h3>
            <p className="text-sm font-semibold text-slate-700">Soma dos itens {money(itemsTotal)}</p>
          </div>
          <ul className="space-y-2">
            {items.map((it, idx) => (
              <li
                key={`${order.uuid}-${idx}`}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3"
              >
                {it.image ? (
                  <img src={it.image} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-sm font-extrabold text-teal-700">
                    {it.quantity}×
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {it.quantity}× {it.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Unitário {money(it.price)}
                    {it.productId ? ` · Produto #${it.productId}` : ""}
                  </p>
                </div>
                <p className="text-sm font-bold text-slate-900">{money(it.price * it.quantity)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-slate-950 px-4 py-3 text-white">
            <span className="text-sm font-medium text-slate-300">Total do pedido</span>
            <span className="text-lg font-extrabold">{money(order.total)}</span>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50/60 p-4">
          <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-800">
            <Receipt className="h-3.5 w-3.5" />
            Comprovante
          </h3>
          <p className="text-sm font-semibold text-slate-800">
            {PROOF_AI_LABEL[order.proofAiStatus || "none"] || order.proofAiStatus || "Sem análise"}
          </p>
          {order.proofUrl ? (
            <div className="space-y-2">
              <a
                href={order.proofUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-semibold text-orange-800 underline"
              >
                Abrir comprovante
              </a>
              <img
                src={order.proofUrl}
                alt={`Comprovante do pedido ${order.orderNumber}`}
                className="max-h-[420px] w-full rounded-2xl border border-orange-100 bg-white object-contain"
              />
            </div>
          ) : (
            <p className="text-sm text-slate-600">Nenhum comprovante enviado.</p>
          )}
          {proof ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <InfoTile icon={User} label="Pagador" value={textOrDash(proof.payerName)} />
              <InfoTile icon={User} label="Recebedor" value={textOrDash(proof.receiverName)} />
              <InfoTile
                icon={Wallet}
                label="Valor lido"
                value={proof.amount != null ? money(Number(proof.amount)) : "—"}
              />
              <InfoTile
                icon={CheckCircle2}
                label="Confiança"
                value={proof.confidence != null ? `${Math.round(Number(proof.confidence) * 100)}%` : "—"}
              />
              <InfoTile icon={Clock3} label="Data do comprovante" value={[proof.date, proof.time].filter(Boolean).join(" ") || "—"} />
              <InfoTile icon={Receipt} label="Instituição" value={textOrDash(proof.institution)} />
              <InfoTile icon={Hash} label="Chave PIX lida" value={textOrDash(proof.pixKey)} />
              <InfoTile icon={Hash} label="TXID lido" value={textOrDash(proof.txid)} />
              <InfoTile icon={Receipt} label="Status lido" value={textOrDash(proof.statusText)} />
              <InfoTile
                icon={Receipt}
                label="É comprovante PIX"
                value={proof.isPixReceipt == null ? "—" : proof.isPixReceipt ? "Sim" : "Não"}
              />
              {proof.summary ? (
                <div className="rounded-2xl border border-orange-100 bg-white px-3.5 py-3 sm:col-span-2">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">Resumo da análise</p>
                  <p className="mt-1 text-sm text-slate-800">{proof.summary}</p>
                </div>
              ) : null}
              {proof.mismatchReasons?.length ? (
                <div className="rounded-2xl border border-rose-100 bg-white px-3.5 py-3 sm:col-span-2">
                  <p className="text-[11px] uppercase tracking-wider text-rose-500">Divergências</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-800">
                    {proof.mismatchReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </LateralSheet>
  );
}

function InfoTile({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof User;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}
