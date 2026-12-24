import { useState, useEffect, useCallback, useMemo } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  TrendingDown,
  BarChart3,
  ShoppingCart,
  Truck,
  Edit,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Download,
  Upload,
  QrCode,
  History,
  ClipboardCheck,
  Building,
  Hotel,
  Home,
  TreePine,
  ArrowRightLeft,
  Eye,
  ChevronDown,
  ChevronUp,
  Loader2,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { NewMovementModal } from "@/components/inventory/NewMovementModal";
import { NewOrderModal } from "@/components/inventory/NewOrderModal";
import { InventoryCountModal } from "@/components/inventory/InventoryCountModal";
import { InventoryCountHistory } from "@/components/inventory/InventoryCountHistory";
import { TransferStockModal } from "@/components/inventory/TransferStockModal";
import { AddStockModal } from "@/components/inventory/AddStockModal";
import { NewInventoryItemModal } from "@/components/inventory/NewInventoryItemModal";
import { ViewOrderModal } from "@/components/inventory/ViewOrderModal";
import { EditOrderStatusModal } from "@/components/inventory/EditOrderStatusModal";
import { ImportNFeWizardModal } from "@/components/inventory/ImportNFeWizardModal";
import { InventoryItemActionSheet, type InventoryActionItem } from "@/components/inventory/InventoryItemActionSheet";
import { toast } from "sonner";

type PropertyType = "hotel" | "apart-hotel" | "loft" | "temporada";
type StockStatus = "normal" | "low" | "critical" | "overstock";

interface Property {
  id: string;
  name: string;
  type: PropertyType;
  totalItems: number;
  totalValue: number;
  criticalItems: number;
  lowItems: number;
}

interface PropertyStock {
  itemId: string;
  itemName: string;
  sku: string;
  category: string;
  currentStock: number;
  minStock: number;
  maxStock: number;
  unit: string;
  unitCost: number;
  status: StockStatus;
  barcode?: string | null;
  notes?: string | null;
}

type OrderStatus =
  | "cotacao"
  | "rascunho"
  | "aguardando_aprovacao"
  | "aprovado"
  | "em_transito"
  | "recebido"
  | "devolucao_mercadoria"
  | "cancelado";

interface PurchaseOrder {
  id: string;
  protocol: string;
  supplierName: string;
  supplierCategory: string;
  propertyNames: string[];
  totalItems: number;
  totalValue: number;
  status: OrderStatus;
  createdAt: string;
  expectedDelivery: string;
  createdBy: string;
}

interface Movement {
  id: string;
  itemId: number;
  propertyName: string;
  item: string;
  type: "entrada" | "saida" | "ajuste" | "transferencia";
  quantity: number;
  date: string;
  user: string;
  reason: string;
}

interface ApiInventoryItem {
  id: string;
  propertyId: number;
  propertyName?: string;
  name: string;
  category?: string | null;
  sku?: string | null;
  barcode?: string | null;
  notes?: string | null;
  unit: string;
  currentStock: number;
  minStock: number;
  maxStock: number | null;
  unitCost: number | null;
  status: StockStatus;
}

interface ApiMovement {
  id: string;
  itemId: number;
  itemName: string;
  propertyName?: string | null;
  type: string;
  quantity: number;
  reason: string | null;
  createdByName: string | null;
  createdAt: string;
}

interface ApiPurchaseOrder {
  id: string;
  propertyId?: number;
  propertyName?: string | null;
  supplierName?: string | null;
  status: string;
  orderNumber?: string | null;
  orderDate?: string | null;
  expectedDeliveryDate?: string | null;
  totalAmount?: number | null;
  createdBy?: string | null;
  createdAt: string;
}

interface ApiProperty {
  id: number;
  name: string;
  type?: string;
}

const propertyTypeConfig: Record<PropertyType, { label: string; icon: typeof Hotel }> = {
  hotel: { label: "Hotel", icon: Hotel },
  "apart-hotel": { label: "Apart-Hotel", icon: Building },
  loft: { label: "Loft", icon: Home },
  temporada: { label: "Temporada", icon: TreePine },
};

function toPropertyType(t?: string): PropertyType {
  if (t === "apart-hotel" || t === "loft" || t === "temporada") return t;
  return "hotel";
}

function mapOrderStatus(apiStatus: string | undefined): OrderStatus {
  const map: Record<string, OrderStatus> = {
    draft: "rascunho",
    quotation: "cotacao",
    cotacao: "cotacao",
    rascunho: "rascunho",
    pending_approval: "aguardando_aprovacao",
    aguardando_aprovacao: "aguardando_aprovacao",
    approved: "aprovado",
    aprovado: "aprovado",
    sent_to_supplier: "em_transito",
    in_transit: "em_transito",
    em_transito: "em_transito",
    delivered: "recebido",
    completed: "devolucao_mercadoria",
    received: "recebido",
    recebido: "recebido",
    devolucao_mercadoria: "devolucao_mercadoria",
    cancelled: "cancelado",
    cancelado: "cancelado",
  };
  const mapped = apiStatus ? map[apiStatus] : undefined;
  return mapped ?? "rascunho";
}

const statusConfig = {
  normal: { label: "Normal", color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  low: { label: "Baixo", color: "border-amber-200 bg-amber-50 text-amber-700" },
  critical: { label: "Crítico", color: "border-rose-200 bg-rose-50 text-rose-700" },
  overstock: { label: "Excesso", color: "border-sky-200 bg-sky-50 text-sky-700" },
};

const orderStatusConfig: Record<OrderStatus, { label: string; color: string; icon: typeof ShoppingCart }> = {
  cotacao: { label: "Cotação", color: "border-slate-200 bg-slate-50 text-slate-600", icon: ShoppingCart },
  rascunho: { label: "Rascunho", color: "border-slate-200 bg-white text-slate-600", icon: ShoppingCart },
  aguardando_aprovacao: { label: "Aguardando aprovação", color: "border-amber-200 bg-amber-50 text-amber-700", icon: ShoppingCart },
  aprovado: { label: "Aprovado", color: "border-emerald-200 bg-emerald-50 text-emerald-700", icon: ShoppingCart },
  em_transito: { label: "Em trânsito", color: "border-sky-200 bg-sky-50 text-sky-700", icon: Truck },
  recebido: { label: "Recebido", color: "border-emerald-200 bg-emerald-50 text-emerald-700", icon: ShoppingCart },
  devolucao_mercadoria: { label: "Devolver mercadoria", color: "border-rose-200 bg-rose-50 text-rose-700", icon: ArrowRightLeft },
  cancelado: { label: "Cancelado", color: "border-rose-200 bg-rose-50 text-rose-700", icon: ShoppingCart },
};

export default function InventoryManagement() {
  const [searchQuery, setSearchQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | StockStatus>("all");
  const [movementQuery, setMovementQuery] = useState("");
  const [movementFilter, setMovementFilter] = useState<"all" | Movement["type"]>("all");
  const [orderQuery, setOrderQuery] = useState("");
  const [orderFilter, setOrderFilter] = useState<"all" | OrderStatus>("all");
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [movementPreset, setMovementPreset] = useState<{ propertyId: string; itemId: string } | null>(null);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [countModalOpen, setCountModalOpen] = useState(false);
  const [countListRefreshTrigger, setCountListRefreshTrigger] = useState(0);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [expandedProperties, setExpandedProperties] = useState<string[]>([]);
  const [addStockModalOpen, setAddStockModalOpen] = useState(false);
  const [selectedPropertyForStock, setSelectedPropertyForStock] = useState<Property | null>(null);
  const [newItemModalOpen, setNewItemModalOpen] = useState(false);
  const [viewOrderModalOpen, setViewOrderModalOpen] = useState(false);
  const [editOrderStatusModalOpen, setEditOrderStatusModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);
  const [importNFeModalOpen, setImportNFeModalOpen] = useState(false);
  const [actionItem, setActionItem] = useState<InventoryActionItem | null>(null);
  const [actionMode, setActionMode] = useState<"edit" | "qr" | "remove">("edit");
  const [actionOpen, setActionOpen] = useState(false);

  const [items, setItems] = useState<ApiInventoryItem[]>([]);
  const [propertyCatalog, setPropertyCatalog] = useState<ApiProperty[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [orders, setOrders] = useState<ApiPurchaseOrder[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const fetchItems = useCallback(async () => {
    setLoadingItems(true);
    try {
      const [itemsRes, propsRes] = await Promise.all([
        api.getInventoryItems({}),
        api.getProperties(),
      ]);
      if (itemsRes.success && itemsRes.data && Array.isArray((itemsRes.data as { items?: unknown[] }).items)) {
        setItems(((itemsRes.data as { items: ApiInventoryItem[] }).items) ?? []);
      } else {
        setItems([]);
      }
      const props = (propsRes?.data as { properties?: ApiProperty[] })?.properties ?? [];
      setPropertyCatalog(Array.isArray(props) ? props : []);
    } finally {
      setLoadingItems(false);
    }
  }, []);

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const res = await api.getInventoryMovements({ limit: 100 });
      if (res.success && res.data && Array.isArray((res.data as { movements?: unknown[] }).movements)) {
        const list = (res.data as { movements: ApiMovement[] }).movements;
        const propertyByItem = new Map(items.map((item) => [Number(item.id), item.propertyName ?? ""]));
        setMovements(list.map((m) => ({
          id: m.id,
          itemId: Number(m.itemId),
          propertyName: m.propertyName || propertyByItem.get(Number(m.itemId)) || "",
          item: m.itemName ?? "",
          type: (m.type === "in" ? "entrada" : m.type === "out" ? "saida" : m.type === "adjustment" ? "ajuste" : "transferencia") as Movement["type"],
          quantity: m.quantity,
          date: m.createdAt ? new Date(m.createdAt).toLocaleString("pt-BR") : "",
          user: m.createdByName ?? "",
          reason: m.reason ?? "",
        })));
      } else {
        setMovements([]);
      }
    } finally {
      setLoadingMovements(false);
    }
  }, [items]);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await api.getPurchaseOrders({ limit: 100 });
      if (res.success && res.data && Array.isArray((res.data as { orders?: unknown[] }).orders)) {
        setOrders((res.data as { orders: ApiPurchaseOrder[] }).orders ?? []);
      } else {
        setOrders([]);
      }
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    fetchMovements();
  }, [fetchMovements]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const togglePropertyExpanded = (propertyId: string) => {
    setExpandedProperties((prev) =>
      prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId],
    );
  };

  const getItemStockStatus = (item: ApiInventoryItem): StockStatus => {
    const current = item.currentStock;
    const min = item.minStock;
    const max = item.maxStock ?? null;
    if (max != null && current > max) return "overstock";
    if (current <= 0 || (min > 0 && current < min * 0.5)) return "critical";
    if (min > 0 && current < min) return "low";
    return "normal";
  };

  const propertiesFromItems: Property[] = useMemo(() => {
    const byProp = new Map<number, { name: string; type?: string; items: ApiInventoryItem[] }>();
    for (const property of propertyCatalog) {
      byProp.set(property.id, { name: property.name, type: property.type, items: [] });
    }
    for (const item of items) {
      const pid = item.propertyId;
      if (!byProp.has(pid)) {
        byProp.set(pid, { name: item.propertyName ?? `Propriedade ${pid}`, type: undefined, items: [] });
      }
      byProp.get(pid)!.items.push(item);
    }
    return Array.from(byProp.entries()).map(([id, { name, type, items: propItems }]) => {
      const totalValue = propItems.reduce((sum, item) => sum + item.currentStock * (item.unitCost ?? 0), 0);
      return {
        id: String(id),
        name,
        type: toPropertyType(type),
        totalItems: propItems.length,
        totalValue: Math.round(totalValue * 100) / 100,
        criticalItems: propItems.filter((item) => getItemStockStatus(item) === "critical").length,
        lowItems: propItems.filter((item) => getItemStockStatus(item) === "low").length,
      };
    });
  }, [items, propertyCatalog]);

  const propertyStocksByPropId: Record<string, PropertyStock[]> = useMemo(() => {
    const out: Record<string, PropertyStock[]> = {};
    for (const item of items) {
      const pid = String(item.propertyId);
      if (!out[pid]) out[pid] = [];
      out[pid].push({
        itemId: item.id,
        itemName: item.name,
        sku: item.sku ?? "",
        category: item.category ?? "",
        currentStock: item.currentStock,
        minStock: item.minStock,
        maxStock: item.maxStock ?? 0,
        unit: item.unit,
        unitCost: item.unitCost ?? 0,
        status: getItemStockStatus(item),
        barcode: item.barcode,
        notes: item.notes,
      });
    }
    return out;
  }, [items]);

  const purchaseOrdersForUI: PurchaseOrder[] = orders.map((order) => ({
    id: order.id,
    protocol: order.orderNumber ?? `#${order.id}`,
    supplierName: order.supplierName ?? "—",
    supplierCategory: "—",
    propertyNames: order.propertyName ? [order.propertyName] : [],
    totalItems: 0,
    totalValue: order.totalAmount ?? 0,
    status: mapOrderStatus(order.status),
    createdAt: order.createdAt ? new Date(order.createdAt).toLocaleDateString("pt-BR") : "",
    expectedDelivery: order.expectedDeliveryDate ? new Date(order.expectedDeliveryDate).toLocaleDateString("pt-BR") : "—",
    createdBy: order.createdBy ?? "—",
  }));

  const totalCriticalItems = propertiesFromItems.reduce((acc, property) => acc + property.criticalItems, 0);
  const totalLowItems = propertiesFromItems.reduce((acc, property) => acc + property.lowItems, 0);
  const totalValue = propertiesFromItems.reduce((acc, property) => acc + property.totalValue, 0);
  const totalItemsCount = items.length;

  const query = searchQuery.trim().toLowerCase();
  const filteredProperties = propertiesFromItems.filter((property) => {
    const stocks = propertyStocksByPropId[property.id] || [];
    const matchesProperty = !query || property.name.toLowerCase().includes(query);
    const matchesItem = stocks.some((stock) =>
      stock.itemName.toLowerCase().includes(query) || stock.sku.toLowerCase().includes(query) || stock.category.toLowerCase().includes(query),
    );
    const matchesStatus = stockFilter === "all" || stocks.some((stock) => stock.status === stockFilter);
    return (matchesProperty || matchesItem) && matchesStatus;
  });

  const filteredMovements = movements.filter((movement) => {
    const text = `${movement.item} ${movement.propertyName} ${movement.reason} ${movement.user}`.toLowerCase();
    const matchesQuery = !movementQuery.trim() || text.includes(movementQuery.trim().toLowerCase());
    const matchesType = movementFilter === "all" || movement.type === movementFilter;
    return matchesQuery && matchesType;
  });

  const filteredOrders = purchaseOrdersForUI.filter((order) => {
    const text = `${order.protocol} ${order.supplierName} ${order.propertyNames.join(" ")}`.toLowerCase();
    const matchesQuery = !orderQuery.trim() || text.includes(orderQuery.trim().toLowerCase());
    const matchesStatus = orderFilter === "all" || order.status === orderFilter;
    return matchesQuery && matchesStatus;
  });

  const exportInventory = () => {
    const header = ["Propriedade", "Item", "SKU", "Categoria", "Estoque", "Minimo", "Maximo", "Unidade", "Custo", "Status"];
    const rows = items.map((item) => [
      item.propertyName ?? "",
      item.name,
      item.sku ?? "",
      item.category ?? "",
      String(item.currentStock),
      String(item.minStock),
      String(item.maxStock ?? ""),
      item.unit,
      String(item.unitCost ?? 0),
      getItemStockStatus(item),
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `estoque-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Estoque exportado.");
  };

  const openItemAction = (stock: PropertyStock, propertyName: string, mode: "edit" | "qr" | "remove") => {
    setActionItem({ ...stock, propertyName });
    setActionMode(mode);
    setActionOpen(true);
  };

  return (
    <DashboardLayout>
      <div className="w-full space-y-5 pb-8">
        <div
          className="relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 text-white shadow-xl"
          style={{
            backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.92) 0%, rgba(15,23,42,.78) 48%, rgba(12,74,110,.72) 100%), url("${INTEGRATION_HEADER_IMAGE}")`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="relative space-y-5 p-5 sm:p-7">
            <div className="flex flex-col gap-4">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                  Operação · estoque
                </span>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Gestão de Estoque</h1>
                <p className="mt-1 max-w-2xl text-sm text-slate-300">
                  Controle itens, contagens, movimentações, pedidos e a conferência da nota fiscal em um só lugar.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="h-10 rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => setTransferModalOpen(true)}>
                  <ArrowRightLeft className="mr-2 h-4 w-4" strokeWidth={1.5} />
                  Transferência
                </Button>
                <Button variant="outline" className="h-10 rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => setImportNFeModalOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" strokeWidth={1.5} />
                  Importar NF-e
                </Button>
                <Button variant="outline" className="h-10 rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={exportInventory}>
                  <Download className="mr-2 h-4 w-4" strokeWidth={1.5} />
                  Exportar
                </Button>
                <Button className="h-10 rounded-xl bg-white text-slate-900 hover:bg-slate-100" onClick={() => setNewItemModalOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" strokeWidth={1.5} />
                  Cadastrar item
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              {[
                { label: "Itens críticos", value: loadingItems ? "—" : totalCriticalItems, icon: AlertTriangle },
                { label: "Estoque baixo", value: loadingItems ? "—" : totalLowItems, icon: TrendingDown },
                { label: "Valor total", value: loadingItems ? "—" : `R$ ${totalValue.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`, icon: BarChart3 },
                { label: "Itens", value: loadingItems ? "—" : totalItemsCount, icon: Package },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                  <div className="flex items-center gap-2 text-slate-300">
                    <kpi.icon className="h-4 w-4" strokeWidth={1.5} />
                    <p className="text-[10px] uppercase tracking-wider">{kpi.label}</p>
                  </div>
                  <p className="mt-1 text-2xl font-bold">{kpi.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <Tabs defaultValue="properties" className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-2xl border border-slate-200 bg-white p-1">
            <TabsTrigger value="properties" className="gap-2 rounded-xl data-[state=active]:bg-slate-900 data-[state=active]:text-white">
              <Building className="h-4 w-4" strokeWidth={1.5} />
              Por propriedade
            </TabsTrigger>
            <TabsTrigger value="count" className="gap-2 rounded-xl data-[state=active]:bg-slate-900 data-[state=active]:text-white">
              <ClipboardCheck className="h-4 w-4" strokeWidth={1.5} />
              Contagem
            </TabsTrigger>
            <TabsTrigger value="movements" className="gap-2 rounded-xl data-[state=active]:bg-slate-900 data-[state=active]:text-white">
              <History className="h-4 w-4" strokeWidth={1.5} />
              Movimentações
            </TabsTrigger>
            <TabsTrigger value="orders" className="gap-2 rounded-xl data-[state=active]:bg-slate-900 data-[state=active]:text-white">
              <ShoppingCart className="h-4 w-4" strokeWidth={1.5} />
              Pedidos
            </TabsTrigger>
          </TabsList>

          <TabsContent value="properties" className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={1.5} />
                  <Input
                    placeholder="Buscar propriedade, item, SKU ou categoria..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-11 rounded-xl border-slate-200 pl-9"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ["all", "Todos"],
                    ["critical", "Críticos"],
                    ["low", "Baixos"],
                    ["overstock", "Excesso"],
                  ] as Array<["all" | StockStatus, string]>).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStockFilter(id)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-semibold",
                        stockFilter === id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loadingItems ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                Carregando estoque...
              </div>
            ) : filteredProperties.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-500">
                Nenhuma propriedade encontrada para este filtro.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredProperties.map((property) => {
                  const config = propertyTypeConfig[property.type];
                  const PropertyIcon = config.icon;
                  const isExpanded = expandedProperties.includes(property.id);
                  const stocks = (propertyStocksByPropId[property.id] || []).filter((stock) => {
                    const matchesQuery = !query
                      || property.name.toLowerCase().includes(query)
                      || stock.itemName.toLowerCase().includes(query)
                      || stock.sku.toLowerCase().includes(query)
                      || stock.category.toLowerCase().includes(query);
                    const matchesStatus = stockFilter === "all" || stock.status === stockFilter;
                    return matchesQuery && matchesStatus;
                  });

                  return (
                    <article key={property.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="flex cursor-pointer items-center gap-4 p-4" onClick={() => togglePropertyExpanded(property.id)}>
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                          <PropertyIcon className="h-5 w-5" strokeWidth={1.5} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-slate-900">{property.name}</h3>
                            <Badge variant="outline" className="rounded-full border-slate-200 text-slate-600">{config.label}</Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-3 text-sm text-slate-500">
                            <span>{property.totalItems} itens</span>
                            <span>R$ {property.totalValue.toLocaleString("pt-BR")}</span>
                            {property.criticalItems > 0 && <span className="text-rose-600">{property.criticalItems} críticos</span>}
                            {property.lowItems > 0 && <span className="text-amber-600">{property.lowItems} baixos</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-xl"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPropertyForStock(property);
                              setAddStockModalOpen(true);
                            }}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
                            Adicionar
                          </Button>
                          <Button variant="ghost" size="icon" className="h-9 w-9">
                            {isExpanded ? <ChevronUp className="h-4 w-4" strokeWidth={1.5} /> : <ChevronDown className="h-4 w-4" strokeWidth={1.5} />}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-100">
                          {stocks.length === 0 ? (
                            <div className="p-8 text-center text-slate-500">
                              Nenhum item neste filtro.
                              <div className="mt-3">
                                <Button variant="outline" className="rounded-xl" onClick={() => setNewItemModalOpen(true)}>
                                  Cadastrar item
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {stocks.map((stock) => {
                                const stockPercent = stock.maxStock > 0 ? Math.min(100, (stock.currentStock / stock.maxStock) * 100) : 0;
                                const status = statusConfig[stock.status];
                                return (
                                  <div key={stock.itemId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                                      <Package className="h-4 w-4" strokeWidth={1.5} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <h4 className="font-medium text-slate-900">{stock.itemName}</h4>
                                        <Badge variant="outline" className={cn("rounded-full", status.color)}>{status.label}</Badge>
                                      </div>
                                      <p className="text-xs text-slate-500">SKU {stock.sku || "—"} · {stock.category || "Sem categoria"}</p>
                                    </div>
                                    <div className="text-left sm:text-center">
                                      <p className="text-xl font-bold text-slate-900">{stock.currentStock}</p>
                                      <p className="text-xs text-slate-500">{stock.unit}</p>
                                    </div>
                                    <div className="w-full sm:w-28">
                                      <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                                        <span>{stock.minStock}</span>
                                        <span>{stock.maxStock}</span>
                                      </div>
                                      <Progress value={stockPercent} className="h-1.5" />
                                    </div>
                                    <div className="text-sm text-slate-600 sm:w-24 sm:text-right">
                                      R$ {stock.unitCost.toFixed(2)}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8"
                                        onClick={() => {
                                          setMovementPreset({ propertyId: property.id, itemId: stock.itemId });
                                          setMovementModalOpen(true);
                                        }}
                                      >
                                        <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                                      </Button>
                                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openItemAction(stock, property.name, "edit")}>
                                        <Edit className="h-4 w-4" strokeWidth={1.5} />
                                      </Button>
                                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openItemAction(stock, property.name, "qr")}>
                                        <QrCode className="h-4 w-4" strokeWidth={1.5} />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                        aria-label={`Remover ${stock.itemName}`}
                                        onClick={() => openItemAction(stock, property.name, "remove")}
                                      >
                                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                                      </Button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="movements" className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={1.5} />
                  <Input
                    placeholder="Buscar item, propriedade ou motivo..."
                    value={movementQuery}
                    onChange={(e) => setMovementQuery(e.target.value)}
                    className="h-11 rounded-xl border-slate-200 pl-9"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ["all", "Todas"],
                    ["entrada", "Entradas"],
                    ["saida", "Saídas"],
                    ["ajuste", "Ajustes"],
                    ["transferencia", "Transferências"],
                  ] as Array<["all" | Movement["type"], string]>).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMovementFilter(id)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-semibold",
                        movementFilter === id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  <Button className="h-9 rounded-xl bg-slate-900 hover:bg-slate-800" onClick={() => { setMovementPreset(null); setMovementModalOpen(true); }}>
                    <Plus className="mr-1 h-4 w-4" strokeWidth={1.5} />
                    Nova movimentação
                  </Button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white">
              {loadingMovements ? (
                <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Carregando...
                </div>
              ) : filteredMovements.length === 0 ? (
                <div className="p-10 text-center text-slate-500">Nenhuma movimentação neste filtro.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredMovements.map((movement) => (
                    <div key={movement.id} className="flex items-center gap-4 p-4">
                      <div className={cn(
                        "flex h-10 w-10 items-center justify-center rounded-xl",
                        movement.type === "entrada" && "bg-emerald-50 text-emerald-700",
                        movement.type === "saida" && "bg-rose-50 text-rose-700",
                        movement.type === "ajuste" && "bg-amber-50 text-amber-700",
                        movement.type === "transferencia" && "bg-sky-50 text-sky-700",
                      )}>
                        {movement.type === "entrada" && <ArrowDown className="h-4 w-4" strokeWidth={1.5} />}
                        {movement.type === "saida" && <ArrowUp className="h-4 w-4" strokeWidth={1.5} />}
                        {movement.type === "ajuste" && <RefreshCw className="h-4 w-4" strokeWidth={1.5} />}
                        {movement.type === "transferencia" && <ArrowRightLeft className="h-4 w-4" strokeWidth={1.5} />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-slate-900">{movement.item}</h4>
                          <Badge variant="outline" className="rounded-full border-slate-200 text-slate-600">
                            {movement.type === "entrada" ? "Entrada" : movement.type === "saida" ? "Saída" : movement.type === "ajuste" ? "Ajuste" : "Transferência"}
                          </Badge>
                        </div>
                        <p className="text-sm text-slate-500">{movement.propertyName || "Propriedade"} · {movement.reason || "Sem motivo"}</p>
                      </div>
                      <p className="text-lg font-bold text-slate-900">
                        {movement.type === "entrada" ? "+" : movement.type === "saida" ? "-" : ""}{Math.abs(movement.quantity)}
                      </p>
                      <div className="hidden text-right text-sm text-slate-500 sm:block">
                        <p>{movement.date}</p>
                        <p>{movement.user}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="orders" className="space-y-4">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
              {(["cotacao", "rascunho", "aguardando_aprovacao", "aprovado", "em_transito", "recebido"] as OrderStatus[]).map((status) => {
                const config = orderStatusConfig[status];
                const count = purchaseOrdersForUI.filter((order) => order.status === status).length;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setOrderFilter(orderFilter === status ? "all" : status)}
                    className={cn(
                      "rounded-2xl border px-3 py-3 text-left",
                      orderFilter === status ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white",
                    )}
                  >
                    <p className="text-2xl font-bold">{count}</p>
                    <p className={cn("text-xs", orderFilter === status ? "text-slate-200" : "text-slate-500")}>{config.label}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={1.5} />
                <Input
                  placeholder="Buscar pedido por protocolo, fornecedor ou propriedade..."
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  className="h-11 rounded-xl border-slate-200 pl-9"
                />
              </div>
              <Button className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800" onClick={() => setOrderModalOpen(true)}>
                <Plus className="mr-2 h-4 w-4" strokeWidth={1.5} />
                Novo pedido
              </Button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white">
              {loadingOrders ? (
                <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Carregando...
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="p-10 text-center">
                  <ShoppingCart className="mx-auto mb-3 h-10 w-10 text-slate-300" strokeWidth={1.5} />
                  <h3 className="font-semibold text-slate-900">Nenhum pedido neste filtro</h3>
                  <p className="mt-1 text-sm text-slate-500">Crie um pedido de reposição para as propriedades.</p>
                  <Button className="mt-4 rounded-xl bg-slate-900 hover:bg-slate-800" onClick={() => setOrderModalOpen(true)}>Novo pedido</Button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => {
                    const statusConf = orderStatusConfig[order.status];
                    return (
                      <div key={order.id} className="flex items-center gap-4 p-4">
                        <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl border", statusConf.color)}>
                          <statusConf.icon className="h-4 w-4" strokeWidth={1.5} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-slate-900">{order.protocol}</span>
                            <Badge variant="outline" className={cn("rounded-full", statusConf.color)}>{statusConf.label}</Badge>
                          </div>
                          <p className="text-sm text-slate-500">{order.supplierName} · {order.propertyNames.join(", ") || "Sem propriedade"}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-slate-900">R$ {order.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</p>
                          <p className="text-xs text-slate-500">{order.expectedDelivery !== "—" ? `Previsão ${order.expectedDelivery}` : "Sem data"}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setSelectedOrder(order); setViewOrderModalOpen(true); }}>
                            <Eye className="h-4 w-4" strokeWidth={1.5} />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setSelectedOrder(order); setEditOrderStatusModalOpen(true); }}>
                            <Edit className="h-4 w-4" strokeWidth={1.5} />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="count">
            <InventoryCountHistory
              onStartNewCount={() => setCountModalOpen(true)}
              refreshTrigger={countListRefreshTrigger}
            />
          </TabsContent>
        </Tabs>

        <NewMovementModal
          open={movementModalOpen}
          onOpenChange={(open) => {
            setMovementModalOpen(open);
            if (!open) setMovementPreset(null);
          }}
          preset={movementPreset}
          onSuccess={() => { fetchItems(); fetchMovements(); }}
        />
        <NewOrderModal
          open={orderModalOpen}
          onOpenChange={setOrderModalOpen}
          onSuccess={() => { fetchOrders(); fetchItems(); }}
        />
        <InventoryCountModal
          open={countModalOpen}
          onOpenChange={setCountModalOpen}
          onSuccess={() => {
            fetchItems();
            fetchMovements();
            setCountListRefreshTrigger((value) => value + 1);
          }}
        />
        <TransferStockModal
          open={transferModalOpen}
          onOpenChange={setTransferModalOpen}
          onSuccess={() => { fetchItems(); fetchMovements(); }}
        />
        <AddStockModal
          open={addStockModalOpen}
          onOpenChange={setAddStockModalOpen}
          property={selectedPropertyForStock}
          onSuccess={() => { fetchItems(); fetchMovements(); }}
        />
        <NewInventoryItemModal
          open={newItemModalOpen}
          onOpenChange={setNewItemModalOpen}
          onSuccess={fetchItems}
        />
        <ViewOrderModal
          open={viewOrderModalOpen}
          onOpenChange={setViewOrderModalOpen}
          order={selectedOrder}
        />
        <EditOrderStatusModal
          open={editOrderStatusModalOpen}
          onOpenChange={setEditOrderStatusModalOpen}
          order={selectedOrder}
          onSuccess={() => {
            fetchOrders();
            setSelectedOrder(null);
          }}
        />
        <ImportNFeWizardModal
          open={importNFeModalOpen}
          onOpenChange={setImportNFeModalOpen}
          onSuccess={() => {
            fetchItems();
            fetchMovements();
          }}
        />
        <InventoryItemActionSheet
          open={actionOpen}
          mode={actionMode}
          item={actionItem}
          onOpenChange={setActionOpen}
          onSuccess={fetchItems}
          onRequestRemove={() => setActionMode("remove")}
        />
      </div>
    </DashboardLayout>
  );
}
