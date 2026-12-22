import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  ChefHat,
  Clock3,
  CreditCard,
  Eye,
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
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
  proofAi?: { summary?: string } | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

const STATUS_META: Record<
  string,
  { label: string; chip: string; dot: string }
> = {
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
      setDetails(null);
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
      <div className="mx-auto max-w-5xl space-y-4 pb-8">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-5 text-white shadow-xl sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-teal-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-300" />
                Gestão · ao vivo
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Pedidos</h1>
              <p className="mt-1 max-w-xl text-sm text-slate-300">
                Todos os pedidos do cardápio QR, em lista para celular. Toque para ver o detalhe completo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={propertyId === "all" ? "all" : String(propertyId)}
                onChange={(e) =>
                  setPropertyId(e.target.value === "all" ? "all" : Number(e.target.value))
                }
                className="h-11 min-w-[180px] rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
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
                <option value={1} className="bg-slate-900">
                  Hoje
                </option>
                <option value={7} className="bg-slate-900">
                  7 dias
                </option>
                <option value={14} className="bg-slate-900">
                  14 dias
                </option>
                <option value={30} className="bg-slate-900">
                  30 dias
                </option>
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

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Em aberto", value: openCount },
              { label: "Pagamento", value: counts.pendingPayment || 0 },
              { label: "Comprovante", value: counts.awaitingProof || 0 },
              { label: "Liberados", value: counts.paid || 0 },
              { label: "Preparando", value: counts.preparing || 0 },
              { label: "Entregues", value: counts.delivered || 0 },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">{kpi.label}</p>
                <p className="text-2xl font-bold">{kpi.value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pedido, cliente, unidade, item..."
            className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-3 text-base outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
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
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-800">
            {(ordersQuery.error as Error)?.message || "Erro ao carregar pedidos."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">Nenhum pedido neste filtro</p>
            <p className="mt-1 text-sm text-slate-500">Os pedidos do cardápio aparecem aqui em tempo real.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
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
                  className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-300 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900">{order.orderNumber}</p>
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
                      <p className="mt-1 truncate text-sm font-medium text-slate-700">
                        {order.guestName || "Convidado"}
                        {order.unitNumber ? ` · Un. ${order.unitNumber}` : " · Convidado"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {order.propertyName || `Propriedade #${order.propertyId}`} · {minutesAgo(order.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-slate-900">{money(order.total)}</p>
                      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        {order.chargeType === "room" ? "Conta" : "PIX"}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm text-slate-600">
                    {preview || "Sem itens"}
                    {(order.items || []).length > 2
                      ? ` · +${(order.items || []).length - 2}`
                      : ""}
                  </p>
                  {order.notes ? (
                    <p className="mt-2 line-clamp-1 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                      Obs.: {order.notes}
                    </p>
                  ) : null}
                  <div className="mt-3 flex items-center justify-between text-xs font-semibold text-teal-700">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" />
                      Ver detalhes
                    </span>
                    <span className="text-slate-400">{formatWhen(order.createdAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <OrderDetailsModal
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

function OrderDetailsModal({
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(92dvh,92vh)] w-[min(96vw,560px)] max-w-none flex-col overflow-hidden rounded-3xl border-slate-200 p-0 [&>button]:hidden">
        <div className="shrink-0 border-b border-slate-100 bg-slate-950 px-5 py-4 text-white">
          <DialogHeader className="space-y-2 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-teal-200/80">Detalhes do pedido</p>
                <DialogTitle className="mt-1 text-2xl font-extrabold">{order.orderNumber}</DialogTitle>
                <DialogDescription className="mt-1 text-slate-400">
                  Visão completa para o admin acompanhar o pedido no celular.
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5"
                aria-label="Fechar detalhes"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className={cn("rounded-full border px-2.5 py-1 text-[11px] font-bold", meta.chip)}>
                {meta.label}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold">
                {order.chargeType === "room" ? <CreditCard className="h-3 w-3" /> : <Wallet className="h-3 w-3" />}
                {order.chargeType === "room" ? "Conta do quarto" : "PIX"}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold">
                {money(order.total)}
              </span>
            </div>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <InfoTile icon={User} label="Cliente" value={order.guestName || "Convidado"} />
            <InfoTile icon={Phone} label="Telefone" value={order.guestPhone || "Não informado"} />
            <InfoTile
              icon={MapPin}
              label="Unidade"
              value={order.unitNumber ? `Un. ${order.unitNumber}` : "Convidado / sem unidade"}
            />
            <InfoTile
              icon={Waves}
              label="Empreendimento"
              value={order.propertyName || `Propriedade #${order.propertyId}`}
            />
            <InfoTile icon={Clock3} label="Criado em" value={formatWhen(order.createdAt)} />
            <InfoTile icon={CheckCircle2} label="Pago / liberado" value={formatWhen(order.paidAt)} />
          </div>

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

          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Itens</p>
            <ul className="space-y-2">
              {items.map((it, idx) => (
                <li
                  key={`${order.uuid}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      <span className="mr-2 inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-teal-50 px-1.5 text-sm font-extrabold text-teal-700">
                        {it.quantity}×
                      </span>
                      {it.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Unitário {money(it.price)}</p>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{money(it.price * it.quantity)}</p>
                </li>
              ))}
            </ul>
          </div>

          {order.proofUrl || order.proofAi?.summary ? (
            <div className="space-y-2 rounded-2xl border border-orange-200 bg-orange-50 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-800">
                <Receipt className="h-3.5 w-3.5" />
                Comprovante
              </p>
              {order.proofUrl ? (
                <a
                  href={order.proofUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-semibold text-orange-800 underline"
                >
                  Abrir comprovante
                </a>
              ) : null}
              {order.proofAi?.summary ? (
                <p className="text-sm text-slate-700">{String(order.proofAi.summary)}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="shrink-0 space-y-2 border-t border-slate-100 bg-white px-5 py-4">
          {order.status === "awaiting_proof" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatus("paid")}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-60"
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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 text-sm font-bold text-white disabled:opacity-60"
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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-bold text-white disabled:opacity-60"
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
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 text-sm font-bold text-white disabled:opacity-60"
            >
              <Ban className="h-4 w-4" />
              Cancelar pedido
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex h-11 w-full items-center justify-center rounded-2xl border border-slate-200 text-sm font-semibold text-slate-700"
          >
            Fechar
          </button>
        </div>
      </DialogContent>
    </Dialog>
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
