import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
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
import { ProductNfeImportModal } from "@/components/registrations/ProductNfeImportModal";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { NFeImportSource } from "@/types/nfeImport";
import { toast } from "sonner";
import {
  attachPropertyLinks,
  groupProductsByProperty,
  mapInventoryLinks,
  type ProductPropertyLink,
} from "@/lib/productPropertyGroups";
import {
  ArrowLeft,
  Camera,
  Check,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
  X,
} from "lucide-react";

type ProductRow = {
  id: number;
  name: string;
  code: string;
  barcode?: string | null;
  category: string | null;
  categoryId: number | null;
  unitId?: number | null;
  description?: string | null;
  costPrice?: number | null;
  salePrice: number | null;
  stockQuantity: number;
  minStock: number;
  trackStock?: boolean;
  isFeatured?: boolean;
  isPromotion?: boolean;
  status: string;
  images: string[] | null;
  propertyId?: number | null;
  propertyLinks: ProductPropertyLink[];
};

type CategoryRow = { id: number; name: string };
type UnitRow = { id: number; name: string; abbreviation?: string };
type PropertyRow = { id: number; name: string };
type StatusFilter = "all" | "low" | "out" | "inactive";

const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=400";

function maskBRL(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits.length) return "";
  const decimalPart = digits.slice(-2).padStart(2, "0");
  let integerPart = digits.slice(0, -2) || "0";
  integerPart = integerPart.replace(/^0+/, "") || "0";
  return `${integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${decimalPart}`;
}

function parseBRL(value: string): number {
  if (!value?.trim()) return 0;
  return parseFloat(value.replace(/\./g, "").replace(",", ".")) || 0;
}

function formatBRL(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function emptyForm() {
  return {
    name: "",
    sku: "",
    barcode: "",
    description: "",
    unit: "",
    category: "",
    costPrice: "",
    salePrice: "",
    trackStock: true,
    isFeatured: false,
    isPromotion: false,
    minStock: "5",
    initialStock: "0",
    propertyId: "",
    isActive: true,
  };
}

function deriveStatus(p: ProductRow): "active" | "low" | "out" | "inactive" {
  if (p.status === "inactive") return "inactive";
  if (p.stockQuantity === 0) return "out";
  if (p.minStock > 0 && p.stockQuantity < p.minStock) return "low";
  return "active";
}

export default function ProductsMobile() {
  const navigate = useNavigate();
  const [view, setView] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [inventoryItems, setInventoryItems] = useState<unknown[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{
    productId: number;
    productName: string;
    propertyId: number;
    propertyName: string;
    inventoryItemId: number | null;
    remainingPropertyIds: number[];
  } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [formData, setFormData] = useState(emptyForm());
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [inventoryItemId, setInventoryItemId] = useState<number | null>(null);
  const [baselineStock, setBaselineStock] = useState(0);
  const [stockMoveType, setStockMoveType] = useState<"in" | "out">("in");
  const [stockMoveQty, setStockMoveQty] = useState("0");
  const [importOpen, setImportOpen] = useState(false);
  const [importSource, setImportSource] = useState<NFeImportSource | null>(null);
  const [preferCamera, setPreferCamera] = useState(false);
  const [importHubOpen, setImportHubOpen] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const isEdit = editingId != null;

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const [res, invRes] = await Promise.all([api.getProducts(), api.getInventoryItems()]);
      const list = (res?.data as { products?: unknown[] })?.products ?? res?.data ?? [];
      const arr = Array.isArray(list) ? list : [];
      const invItems = (invRes?.data as { items?: unknown[] })?.items ?? [];
      setInventoryItems(Array.isArray(invItems) ? invItems : []);
      const mapped = arr.map((p: Record<string, unknown>) => ({
          id: p.id as number,
          name: (p.name as string) ?? "",
          code: (p.code as string) ?? "",
          barcode: (p.barcode as string) ?? null,
          category: (p.category as string) ?? null,
          categoryId: (p.categoryId as number) ?? null,
          unitId: (p.unitId as number) ?? null,
          description: (p.description as string) ?? null,
          costPrice: p.costPrice != null ? Number(p.costPrice) : null,
          salePrice: p.salePrice != null ? Number(p.salePrice) : null,
          stockQuantity: Number(p.stockQuantity ?? 0),
          minStock: Number(p.minStock ?? 0),
          trackStock: p.trackStock !== false,
          isFeatured: p.isFeatured === true || p.isFeatured === 1,
          isPromotion: p.isPromotion === true || p.isPromotion === 1,
          status: (p.status as string) ?? "active",
          images: (p.images as string[] | null) ?? null,
          propertyId: p.propertyId != null ? Number(p.propertyId) : null,
          propertyLinks: [],
        }));
      setProducts(mapped);
    } catch {
      setProducts([]);
      setInventoryItems([]);
      toast.error("Não foi possível carregar os produtos");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMeta = useCallback(async () => {
    try {
      const [catRes, unitRes, propRes] = await Promise.all([
        api.getProductCategories(),
        api.getUnitsOfMeasure(),
        api.getProperties(),
      ]);
      const cats =
        (catRes?.data as { productCategories?: unknown[] })?.productCategories ?? catRes?.data ?? [];
      setCategories(
        (Array.isArray(cats) ? cats : []).map((c: Record<string, unknown>) => ({
          id: c.id as number,
          name: (c.name as string) ?? "",
        })),
      );
      const unitList =
        (unitRes?.data as { unitsOfMeasure?: unknown[] })?.unitsOfMeasure ?? unitRes?.data ?? [];
      setUnits(
        (Array.isArray(unitList) ? unitList : []).map((u: Record<string, unknown>) => ({
          id: u.id as number,
          name: (u.name as string) ?? "",
          abbreviation: u.abbreviation as string | undefined,
        })),
      );
      const props =
        (propRes?.data as { properties?: unknown[] })?.properties ?? propRes?.data ?? [];
      setProperties(
        (Array.isArray(props) ? props : []).map((p: Record<string, unknown>) => ({
          id: p.id as number,
          name: (p.name as string) ?? `Propriedade #${p.id}`,
        })),
      );
    } catch {
      /* meta opcional */
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
    void fetchMeta();
  }, [fetchProducts, fetchMeta]);

  const stats = useMemo(
    () => ({
      total: products.length,
      low: products.filter((p) => deriveStatus(p) === "low").length,
      out: products.filter((p) => deriveStatus(p) === "out").length,
    }),
    [products],
  );

  const productsWithLinks = useMemo(
    () =>
      attachPropertyLinks(
        products.map(({ propertyLinks: _links, ...product }) => product),
        mapInventoryLinks(inventoryItems, properties),
        properties,
      ),
    [products, inventoryItems, properties],
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return productsWithLinks
      .filter((product) => {
        const status = deriveStatus(product);
        const matchesSearch =
          !q ||
          product.name.toLowerCase().includes(q) ||
          product.code.toLowerCase().includes(q) ||
          (product.barcode || "").toLowerCase().includes(q);
        const matchesCategory =
          filterCategory === "all" || String(product.categoryId) === filterCategory;
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "low" && status === "low") ||
          (statusFilter === "out" && status === "out") ||
          (statusFilter === "inactive" && status === "inactive");
        return matchesSearch && matchesCategory && matchesStatus;
      })
      .sort((a, b) => {
        const featuredDelta = Number(!!b.isFeatured) - Number(!!a.isFeatured);
        if (featuredDelta !== 0) return featuredDelta;
        return a.name.localeCompare(b.name, "pt-BR");
      });
  }, [productsWithLinks, searchTerm, filterCategory, statusFilter]);

  const propertyGroups = useMemo(
    () => groupProductsByProperty(filtered, properties, "all"),
    [filtered, properties],
  );

  const resetForm = () => {
    setFormData(emptyForm());
    setImagePreview(null);
    setUploadedImageUrl(null);
    setInventoryItemId(null);
    setBaselineStock(0);
    setStockMoveType("in");
    setStockMoveQty("0");
    setEditingId(null);
  };

  const openCreate = () => {
    resetForm();
    setFormData((p) => ({
      ...p,
      propertyId: properties[0] ? String(properties[0].id) : "",
      category: categories[0] ? String(categories[0].id) : "",
      unit: units[0] ? String(units[0].id) : "",
    }));
    setView("form");
  };

  const openEdit = async (product: ProductRow, propertyId?: number | null) => {
    setEditingId(product.id);
    setFormData({
      ...emptyForm(),
      name: product.name,
      sku: product.code,
      barcode: product.barcode || "",
      description: product.description || "",
      unit: product.unitId ? String(product.unitId) : "",
      category: product.categoryId ? String(product.categoryId) : "",
      costPrice: product.costPrice != null ? maskBRL(String(Math.round(product.costPrice * 100))) : "",
      salePrice: product.salePrice != null ? maskBRL(String(Math.round(product.salePrice * 100))) : "",
      trackStock: product.trackStock !== false,
      isFeatured: product.isFeatured === true,
      isPromotion: product.isPromotion === true,
      minStock: String(product.minStock ?? 0),
      initialStock: String(product.stockQuantity ?? 0),
      propertyId: propertyId
        ? String(propertyId)
        : product.propertyId
          ? String(product.propertyId)
          : properties[0]
            ? String(properties[0].id)
            : "",
      isActive: product.status !== "inactive",
    });
    setBaselineStock(Number(product.stockQuantity ?? 0));
    setStockMoveType("in");
    setStockMoveQty("0");
    const img = product.images?.[0] || null;
    setImagePreview(img);
    setUploadedImageUrl(img);
    setInventoryItemId(null);
    setView("form");

    try {
      const lookupPropertyId = propertyId || product.propertyId;
      const inv = await api.getInventoryItems({
        ...(lookupPropertyId ? { propertyId: lookupPropertyId } : {}),
        search: product.code,
      });
      const items = (inv?.data as { items?: unknown[] })?.items ?? [];
      const match = (Array.isArray(items) ? items : []).find((it: Record<string, unknown>) => {
        return Number(it.productId) === product.id || String(it.sku || "") === product.code;
      }) as Record<string, unknown> | undefined;
      if (match?.id) {
        const current = Number(match.currentStock ?? product.stockQuantity ?? 0);
        setInventoryItemId(Number(match.id));
        setBaselineStock(current);
        setFormData((p) => ({
          ...p,
          propertyId: String(match.propertyId || product.propertyId || properties[0]?.id || ""),
          initialStock: String(current),
          minStock: String(match.minStock ?? product.minStock ?? 0),
        }));
      }
    } catch {
      /* estoque opcional */
    }
  };

  const uploadProductImage = async (file: File) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (file.type && !allowed.includes(file.type) && !file.type.startsWith("image/")) {
      toast.error("Use JPEG, PNG ou WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Imagem até 5MB.");
      return;
    }
    setUploadingImage(true);
    try {
      const res = await api.uploadImage(file, "products");
      if (res.success && res.data) {
        const data = res.data as { url?: string; fullUrl?: string };
        const url = data.fullUrl ?? data.url ?? null;
        if (url) {
          setUploadedImageUrl(url);
          setImagePreview(url);
          toast.success("Foto do produto salva");
        } else toast.error("Servidor não retornou URL da imagem");
      } else toast.error(res.error?.message ?? "Falha no upload");
    } catch {
      toast.error("Erro ao enviar imagem");
    } finally {
      setUploadingImage(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const suggestSku = () => {
    const base = formData.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 16);
    const sku = base || `PROD-${Date.now().toString(36).toUpperCase()}`;
    setFormData((p) => ({ ...p, sku }));
  };

  const bumpStock = (delta: number) => {
    setFormData((p) => {
      const cur = Math.max(0, (parseInt(p.initialStock, 10) || 0) + delta);
      return { ...p, initialStock: String(cur) };
    });
  };

  const bumpMove = (delta: number) => {
    setStockMoveQty((prev) => {
      const next = Math.max(0, (parseInt(prev, 10) || 0) + delta);
      if (stockMoveType === "out") return String(Math.min(next, baselineStock));
      return String(next);
    });
  };

  const stockMoveAmount = parseInt(stockMoveQty, 10) || 0;
  const predictedStock = isEdit
    ? stockMoveType === "out"
      ? Math.max(0, baselineStock - stockMoveAmount)
      : baselineStock + stockMoveAmount
    : parseInt(formData.initialStock, 10) || 0;
  const appliedMove = predictedStock - baselineStock;
  const unitLabel = units.find((u) => String(u.id) === formData.unit)?.abbreviation || "un";
  const stockWouldExceed = isEdit && stockMoveType === "out" && stockMoveAmount > baselineStock;

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error("Informe o nome do produto");
      return;
    }
    const sku = formData.sku.trim() || "";
    if (!sku) {
      toast.error("Informe ou gere o código SKU");
      return;
    }
    if (!formData.category) {
      toast.error("Selecione a categoria");
      return;
    }
    if (!formData.salePrice) {
      toast.error("Informe o preço de venda");
      return;
    }
    if (properties.length > 0 && !formData.propertyId) {
      toast.error("Selecione a propriedade");
      return;
    }

    setSubmitting(true);
    try {
      const costPrice = formData.costPrice ? parseBRL(formData.costPrice) : null;
      const salePrice = formData.salePrice ? parseBRL(formData.salePrice) : null;
      const stockQty = predictedStock;
      const minStock = parseInt(formData.minStock, 10) || 0;
      const payload = {
        code: sku,
        name: formData.name.trim(),
        barcode: formData.barcode?.trim() || null,
        categoryId: formData.category ? Number(formData.category) : null,
        unitId: formData.unit ? Number(formData.unit) : null,
        description: formData.description?.trim() || null,
        costPrice: Number.isFinite(costPrice) ? costPrice : null,
        salePrice: Number.isFinite(salePrice) ? salePrice : null,
        stockQuantity: stockQty,
        minStock,
        trackStock: formData.trackStock,
        isFeatured: formData.isFeatured,
        isPromotion: formData.isPromotion,
        status: (formData.isActive ? "active" : "inactive") as "active" | "inactive",
        images: uploadedImageUrl ? [uploadedImageUrl] : null,
        propertyId: formData.propertyId ? Number(formData.propertyId) : null,
      };

      const res = isEdit
        ? await api.updateProduct(editingId!, payload)
        : await api.createProduct(payload);

      if (!res.success) {
        toast.error(res.error?.message ?? "Erro ao salvar produto");
        return;
      }

      const saved = (res.data as Record<string, unknown>) || {};
      let productId = Number(saved.id ?? editingId);
      if (!productId && !isEdit) {
        const listRes = await api.getProducts(sku);
        const list = (listRes?.data as { products?: unknown[] })?.products ?? [];
        const found = (Array.isArray(list) ? list : []).find(
          (p: Record<string, unknown>) => String(p.code || p.sku || "") === sku,
        ) as Record<string, unknown> | undefined;
        productId = Number(found?.id) || 0;
      }

      const propId = Number(formData.propertyId) || properties[0]?.id || 0;
      if (formData.trackStock && productId && propId) {
        const unitLabel = units.find((u) => String(u.id) === formData.unit)?.abbreviation || "un";
        try {
          let invId = inventoryItemId;
          if (!invId) {
            const invList = await api.getInventoryItems({ search: sku });
            const items = (invList?.data as { items?: unknown[] })?.items ?? [];
            const match = (Array.isArray(items) ? items : []).find(
              (it: Record<string, unknown>) =>
                Number(it.productId) === productId || String(it.sku || "") === sku,
            ) as Record<string, unknown> | undefined;
            invId = Number(match?.id) || null;
          }
          if (invId) {
            await api.updateInventoryItem(invId, {
              propertyId: propId,
              currentStock: stockQty,
              minStock,
              costPrice,
              sellingPrice: salePrice,
            });
          } else {
            await api.createInventoryItem({
              productId,
              propertyId: propId,
              name: formData.name.trim(),
              sku,
              barcode: formData.barcode?.trim() || null,
              unit: unitLabel,
              currentStock: stockQty,
              minStock,
              costPrice,
              sellingPrice: salePrice,
              imageUrl: uploadedImageUrl,
            });
          }
        } catch {
          toast.message("Produto salvo", { description: "Estoque não sincronizou agora" });
        }
      }

      toast.success(isEdit ? "Produto atualizado" : "Produto cadastrado");
      await fetchProducts();
      setView("list");
      resetForm();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (deleteId == null) return;
    setDeleting(true);
    try {
      const res = await api.deleteProduct(deleteId);
      if (res.success) {
        toast.success("Produto removido");
        await fetchProducts();
      } else toast.error(res.error?.message ?? "Erro ao excluir");
    } finally {
      setDeleting(false);
      setDeleteId(null);
    }
  };

  const handleRemoveFromProperty = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      if (removeTarget.inventoryItemId) {
        const res = await api.deleteInventoryItem(removeTarget.inventoryItemId);
        if (!res.success) {
          toast.error(res.error?.message ?? "Não foi possível remover o produto desta propriedade.");
          return;
        }
      }
      const current = products.find((product) => product.id === removeTarget.productId);
      if (current?.propertyId === removeTarget.propertyId) {
        const nextPropertyId = removeTarget.remainingPropertyIds[0] ?? null;
        await api.updateProduct(removeTarget.productId, { propertyId: nextPropertyId });
      }
      toast.success(`Produto removido de ${removeTarget.propertyName}.`);
      await fetchProducts();
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  };

  const openImport = (source: NFeImportSource | null, camera = false) => {
    setImportHubOpen(false);
    setImportSource(source);
    setPreferCamera(camera);
    setImportOpen(true);
  };

  const fieldClass =
    "h-12 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20";

  return (
    <div className="min-h-[100dvh] bg-[#f4f7fb] text-slate-900" style={{ fontFamily: "'DM Sans', sans-serif" }}>
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadProductImage(f);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadProductImage(f);
        }}
      />

      {view === "list" ? (
        <>
          <header className="sticky top-0 z-30 bg-[#0f234d] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
            <div className="mx-auto flex max-w-lg items-center gap-3">
              <button
                type="button"
                onClick={() => navigate("/registrations")}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10"
                aria-label="Voltar aos cadastros"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-lg font-bold">Produtos Mobile</h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-100">
                    <Smartphone className="h-3 w-3" />
                    Mobile
                  </span>
                </div>
                <p className="text-xs text-white/70">Lista, câmera e leitura de nota</p>
              </div>
            </div>
            <div className="mx-auto mt-3 grid max-w-lg grid-cols-3 gap-2">
              {[
                { label: "Total", value: stats.total, filter: "all" as StatusFilter },
                { label: "Baixo", value: stats.low, filter: "low" as StatusFilter },
                { label: "Zerados", value: stats.out, filter: "out" as StatusFilter },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setStatusFilter(item.filter)}
                  className={cn(
                    "rounded-2xl px-2 py-2 text-center",
                    statusFilter === item.filter ? "bg-white text-[#0f234d]" : "bg-white/10 text-white",
                  )}
                >
                  <p className="text-base font-bold">{item.value}</p>
                  <p className="text-[10px] uppercase tracking-wide opacity-80">{item.label}</p>
                </button>
              ))}
            </div>
          </header>

          <main className="mx-auto max-w-lg px-3 pb-32 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar nome, SKU ou código de barras"
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-3 text-base outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setFilterCategory("all")}
                className={cn(
                  "h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold",
                  filterCategory === "all" ? "bg-[#0f234d] text-white" : "border border-slate-200 bg-white text-slate-600",
                )}
              >
                Todas
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilterCategory(String(cat.id))}
                  className={cn(
                    "h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold",
                    filterCategory === String(cat.id)
                      ? "bg-[#0f234d] text-white"
                      : "border border-slate-200 bg-white text-slate-600",
                  )}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="flex h-48 items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                Carregando produtos…
              </div>
            ) : filtered.length === 0 ? (
              <div className="mt-4 rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center">
                <p className="font-semibold text-slate-800">Nenhum produto encontrado</p>
                <p className="mt-1 text-sm text-slate-500">Cadastre pela câmera ou leia uma nota</p>
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-4 inline-flex h-12 items-center rounded-2xl bg-sky-600 px-5 text-sm font-semibold text-white"
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  Novo produto
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                {propertyGroups.map((group) => (
                  <section key={group.key} className="space-y-2.5">
                    <div className="flex items-end justify-between px-1">
                      <h2 className="text-sm font-semibold text-slate-900">{group.propertyName}</h2>
                      <p className="text-xs text-slate-500">{group.products.length} produto(s)</p>
                    </div>
                    {group.products.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
                        Nenhum produto nesta propriedade.
                      </div>
                    ) : group.products.map((product) => {
                  const status = deriveStatus({ ...product, stockQuantity: product.propertyStock });
                  return (
                    <article key={`${group.key}-${product.id}`} className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
                      <button
                        type="button"
                        onClick={() => void openEdit(product, group.propertyId)}
                        className="flex w-full gap-3 p-3 text-left"
                      >
                        <img
                          src={product.images?.[0] ?? PLACEHOLDER_IMAGE}
                          alt=""
                          className="h-[72px] w-[72px] shrink-0 rounded-2xl object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h2 className="line-clamp-2 text-sm font-semibold leading-snug">{product.name}</h2>
                              {(product.isFeatured || product.isPromotion) ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {product.isFeatured ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                      <Sparkles className="h-3 w-3" />
                                      Destaque
                                    </span>
                                  ) : null}
                                  {product.isPromotion ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                      <Tag className="h-3 w-3" />
                                      Promoção
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                status === "active" && "bg-emerald-50 text-emerald-700",
                                status === "low" && "bg-amber-50 text-amber-700",
                                status === "out" && "bg-rose-50 text-rose-700",
                                status === "inactive" && "bg-slate-100 text-slate-500",
                              )}
                            >
                              {status === "active"
                                ? "Ativo"
                                : status === "low"
                                  ? "Baixo"
                                  : status === "out"
                                    ? "Zerado"
                                    : "Inativo"}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {product.code} · {product.category || "Sem categoria"}
                          </p>
                          <div className="mt-2 flex items-end justify-between">
                            <p className="text-sm font-bold text-[#0f234d]">{formatBRL(product.salePrice)}</p>
                            <p
                              className={cn(
                                "text-sm font-bold",
                                product.propertyStock === 0
                                  ? "text-rose-600"
                                  : product.minStock > 0 && product.propertyStock < product.minStock
                                    ? "text-amber-600"
                                    : "text-emerald-600",
                              )}
                            >
                              {product.propertyStock} un
                            </p>
                          </div>
                        </div>
                      </button>
                      <div className="flex border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => void openEdit(product, group.propertyId)}
                          className="h-11 flex-1 text-sm font-semibold text-sky-700"
                        >
                          Editar
                        </button>
                        {group.propertyId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRemoveTarget({
                                productId: product.id,
                                productName: product.name,
                                propertyId: group.propertyId as number,
                                propertyName: group.propertyName,
                                inventoryItemId: product.inventoryItemId,
                                remainingPropertyIds: product.propertyLinks
                                  .filter((link) => link.propertyId !== group.propertyId)
                                  .map((link) => link.propertyId),
                              })
                            }
                            className="h-11 px-3 text-sm font-semibold text-rose-600"
                          >
                            Tirar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteId(product.id)}
                            className="flex h-11 w-14 items-center justify-center text-rose-600"
                            aria-label={`Excluir ${product.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                  </section>
                ))}
              </div>
            )}
          </main>

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
            <div className="mx-auto grid max-w-lg grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setImportHubOpen(true)}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
              >
                <FileText className="h-4 w-4" />
                Ler nota
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-sky-600 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
                Novo produto
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <header className="sticky top-0 z-30 bg-[#0f234d] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
            <div className="mx-auto flex max-w-lg items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setView("list");
                  resetForm();
                }}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10"
                aria-label="Voltar à lista"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-lg font-bold">{isEdit ? "Editar produto" : "Novo produto"}</h1>
                  <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-100">
                    Mobile
                  </span>
                </div>
                <p className="text-xs text-white/70">Foto, dados e estoque em uma tela</p>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-lg space-y-3 px-3 pb-32 pt-3">
            <section className="rounded-3xl border border-slate-100 bg-white p-4">
              <p className="text-sm font-semibold">Foto do produto</p>
              <p className="mt-0.5 text-xs text-slate-500">Abra a câmera ou escolha da galeria</p>
              <div className="mt-3 overflow-hidden rounded-2xl bg-slate-50">
                {uploadingImage ? (
                  <div className="flex h-44 flex-col items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="h-7 w-7 animate-spin text-sky-600" />
                    Enviando foto…
                  </div>
                ) : imagePreview ? (
                  <div className="relative">
                    <img src={imagePreview} alt="Foto do produto" className="h-44 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview(null);
                        setUploadedImageUrl(null);
                      }}
                      className="absolute right-2 top-2 rounded-full bg-slate-900/90 p-2 text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex h-36 items-center justify-center text-slate-400">
                    <Camera className="h-10 w-10" />
                  </div>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-sky-600 text-sm font-semibold text-white"
                >
                  <Camera className="h-4 w-4" />
                  Tirar foto
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 text-sm font-semibold"
                >
                  <ImageIcon className="h-4 w-4" />
                  Galeria
                </button>
              </div>
            </section>

            {!isEdit ? (
              <section className="rounded-3xl border border-slate-100 bg-white p-4">
                <p className="text-sm font-semibold">Ler produtos da nota</p>
                <p className="mt-0.5 text-xs text-slate-500">XML, PDF, foto ou câmera da NF</p>
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {[
                    { id: "xml" as const, icon: FileCode2, label: "XML" },
                    { id: "pdf" as const, icon: FileText, label: "PDF" },
                    { id: "image" as const, icon: ImageIcon, label: "Imagem" },
                    { id: "camera" as const, icon: Camera, label: "Câmera" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openImport(item.id === "camera" ? "image" : item.id, item.id === "camera")}
                      className="flex h-[72px] flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                    >
                      <item.icon className="h-5 w-5 text-sky-700" />
                      {item.label}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="space-y-3 rounded-3xl border border-slate-100 bg-white p-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Nome</span>
                <input
                  value={formData.name}
                  onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ex: Água mineral 500ml"
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  SKU
                  <button type="button" onClick={suggestSku} className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700">
                    <Wand2 className="h-3.5 w-3.5" />
                    Gerar
                  </button>
                </span>
                <input
                  value={formData.sku}
                  onChange={(e) => setFormData((p) => ({ ...p, sku: e.target.value.toUpperCase() }))}
                  placeholder="Código do produto"
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Código de barras</span>
                <input
                  value={formData.barcode}
                  onChange={(e) => setFormData((p) => ({ ...p, barcode: e.target.value }))}
                  inputMode="numeric"
                  placeholder="EAN opcional"
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Descrição</span>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                  rows={3}
                  placeholder="Detalhe rápido para o cardápio ou estoque"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-base outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </label>
            </section>

            <section className="space-y-3 rounded-3xl border border-slate-100 bg-white p-4">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Categoria</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, category: String(cat.id) }))}
                      className={cn(
                        "h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold",
                        formData.category === String(cat.id)
                          ? "bg-[#0f234d] text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-600",
                      )}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Unidade</span>
                <select
                  value={formData.unit}
                  onChange={(e) => setFormData((p) => ({ ...p, unit: e.target.value }))}
                  className={fieldClass}
                >
                  <option value="">Selecione</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                      {u.abbreviation ? ` (${u.abbreviation})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            <section className="grid grid-cols-2 gap-3 rounded-3xl border border-slate-100 bg-white p-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Custo</span>
                <input
                  value={formData.costPrice}
                  onChange={(e) => setFormData((p) => ({ ...p, costPrice: maskBRL(e.target.value) }))}
                  inputMode="numeric"
                  placeholder="0,00"
                  className={fieldClass}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Venda</span>
                <input
                  value={formData.salePrice}
                  onChange={(e) => setFormData((p) => ({ ...p, salePrice: maskBRL(e.target.value) }))}
                  inputMode="numeric"
                  placeholder="0,00"
                  className={fieldClass}
                />
              </label>
            </section>

            <section className="space-y-3 rounded-3xl border border-slate-100 bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Controlar estoque</p>
                  <p className="text-xs text-slate-500">Quantidade disponível na listagem</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, trackStock: !p.trackStock }))}
                  className={cn(
                    "relative h-8 w-14 rounded-full transition",
                    formData.trackStock ? "bg-sky-600" : "bg-slate-300",
                  )}
                  aria-pressed={formData.trackStock}
                >
                  <span
                    className={cn(
                      "absolute top-1 h-6 w-6 rounded-full bg-white transition",
                      formData.trackStock ? "left-7" : "left-1",
                    )}
                  />
                </button>
              </div>
              {formData.trackStock ? (
                <>
                  {isEdit ? (
                    <>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Estoque atual</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">
                          {baselineStock} <span className="text-sm font-semibold text-slate-500">{unitLabel}</span>
                        </p>
                      </div>

                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Movimento</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setStockMoveType("in")}
                            className={cn(
                              "h-11 rounded-2xl text-sm font-semibold",
                              stockMoveType === "in"
                                ? "bg-emerald-600 text-white"
                                : "border border-slate-200 bg-white text-slate-600",
                            )}
                          >
                            Adicionar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStockMoveType("out");
                              setStockMoveQty((prev) => String(Math.min(parseInt(prev, 10) || 0, baselineStock)));
                            }}
                            className={cn(
                              "h-11 rounded-2xl text-sm font-semibold",
                              stockMoveType === "out"
                                ? "bg-rose-600 text-white"
                                : "border border-slate-200 bg-white text-slate-600",
                            )}
                          >
                            Subtrair
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Quantidade a {stockMoveType === "in" ? "adicionar" : "subtrair"}
                        </p>
                        <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-3 py-2">
                          <button
                            type="button"
                            onClick={() => bumpMove(-1)}
                            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100"
                          >
                            <Minus className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                          <input
                            value={stockMoveQty}
                            onChange={(e) => {
                              setStockMoveQty(e.target.value.replace(/\D/g, ""));
                            }}
                            inputMode="numeric"
                            className="h-11 w-20 bg-transparent text-center text-xl font-bold outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => bumpMove(1)}
                            className={cn(
                              "flex h-11 w-11 items-center justify-center rounded-2xl text-white",
                              stockMoveType === "in" ? "bg-emerald-600" : "bg-rose-600",
                            )}
                          >
                            <Plus className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                        <div className="mt-2 flex gap-2">
                          {[1, 5, 10].map((qty) => (
                            <button
                              key={qty}
                              type="button"
                              onClick={() => bumpMove(qty)}
                              className="h-9 flex-1 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600"
                            >
                              {stockMoveType === "in" ? `+${qty}` : `-${qty}`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        className={cn(
                          "rounded-2xl border px-4 py-3",
                          appliedMove > 0 && "border-emerald-200 bg-emerald-50",
                          appliedMove < 0 && "border-rose-200 bg-rose-50",
                          appliedMove === 0 && "border-slate-200 bg-white",
                        )}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Estoque previsto</p>
                        <p
                          className={cn(
                            "mt-1 text-2xl font-bold",
                            appliedMove > 0 && "text-emerald-700",
                            appliedMove < 0 && "text-rose-700",
                            appliedMove === 0 && "text-slate-900",
                          )}
                        >
                          {predictedStock} <span className="text-sm font-semibold opacity-70">{unitLabel}</span>
                        </p>
                        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-slate-500">Atual</p>
                            <p className="text-sm font-semibold text-slate-800">{baselineStock}</p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-slate-500">Ajuste</p>
                            <p className="text-sm font-semibold text-slate-800">
                              {appliedMove > 0 ? `+${appliedMove}` : appliedMove}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-slate-500">Fica com</p>
                            <p className="text-sm font-semibold text-slate-800">{predictedStock}</p>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-slate-600">
                          {appliedMove === 0
                            ? "Sem alteração no estoque."
                            : appliedMove > 0
                              ? `Ao salvar, entram ${appliedMove} ${unitLabel} e o estoque fica com ${predictedStock} ${unitLabel}.`
                              : `Ao salvar, saem ${Math.abs(appliedMove)} ${unitLabel} e o estoque fica com ${predictedStock} ${unitLabel}.`}
                        </p>
                        {stockWouldExceed ? (
                          <p className="mt-1 text-xs font-medium text-rose-700">
                            A saída foi limitada ao estoque atual.
                          </p>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Estoque inicial</p>
                      <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => bumpStock(-1)}
                          className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100"
                        >
                          <Minus className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                        <input
                          value={formData.initialStock}
                          onChange={(e) => setFormData((p) => ({ ...p, initialStock: e.target.value.replace(/\D/g, "") }))}
                          inputMode="numeric"
                          className="h-11 w-20 bg-transparent text-center text-xl font-bold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => bumpStock(1)}
                          className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0f234d] text-white"
                        >
                          <Plus className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  )}
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Estoque mínimo</span>
                    <input
                      value={formData.minStock}
                      onChange={(e) => setFormData((p) => ({ ...p, minStock: e.target.value.replace(/\D/g, "") }))}
                      inputMode="numeric"
                      className={fieldClass}
                    />
                  </label>
                </>
              ) : null}
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Propriedade</span>
                <select
                  value={formData.propertyId}
                  onChange={(e) => setFormData((p) => ({ ...p, propertyId: e.target.value }))}
                  className={fieldClass}
                >
                  <option value="">Selecione</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-sm font-semibold">Em destaque</p>
                  <p className="text-xs text-slate-500">Aparece primeiro na listagem</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, isFeatured: !p.isFeatured }))}
                  className={cn(
                    "relative h-8 w-14 rounded-full transition",
                    formData.isFeatured ? "bg-amber-500" : "bg-slate-300",
                  )}
                  aria-pressed={formData.isFeatured}
                >
                  <span
                    className={cn(
                      "absolute top-1 h-6 w-6 rounded-full bg-white transition",
                      formData.isFeatured ? "left-7" : "left-1",
                    )}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-sm font-semibold">Promoção</p>
                  <p className="text-xs text-slate-500">Exibe selo de promoção na listagem</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, isPromotion: !p.isPromotion }))}
                  className={cn(
                    "relative h-8 w-14 rounded-full transition",
                    formData.isPromotion ? "bg-rose-500" : "bg-slate-300",
                  )}
                  aria-pressed={formData.isPromotion}
                >
                  <span
                    className={cn(
                      "absolute top-1 h-6 w-6 rounded-full bg-white transition",
                      formData.isPromotion ? "left-7" : "left-1",
                    )}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between pt-1">
                <p className="text-sm font-semibold">Produto ativo</p>
                <button
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, isActive: !p.isActive }))}
                  className={cn(
                    "relative h-8 w-14 rounded-full transition",
                    formData.isActive ? "bg-emerald-600" : "bg-slate-300",
                  )}
                  aria-pressed={formData.isActive}
                >
                  <span
                    className={cn(
                      "absolute top-1 h-6 w-6 rounded-full bg-white transition",
                      formData.isActive ? "left-7" : "left-1",
                    )}
                  />
                </button>
              </div>
            </section>
          </main>

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="mx-auto flex h-12 w-full max-w-lg items-center justify-center gap-2 rounded-2xl bg-[#0f234d] text-sm font-semibold text-white disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {isEdit ? "Salvar alterações" : "Cadastrar produto"}
            </button>
          </div>
        </>
      )}

      {importHubOpen ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/45">
          <button type="button" className="absolute inset-0" aria-label="Fechar" onClick={() => setImportHubOpen(false)} />
          <div className="relative w-full rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-base font-bold">Ler nota fiscal</p>
                <p className="text-xs text-slate-500">XML, PDF, imagem ou câmera</p>
              </div>
              <button type="button" onClick={() => setImportHubOpen(false)} className="rounded-full p-2 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { source: "xml" as const, icon: FileCode2, title: "XML", desc: "NF-e oficial" },
                { source: "pdf" as const, icon: FileText, title: "PDF", desc: "DANFE" },
                { source: "image" as const, icon: ImageIcon, title: "Imagem", desc: "Galeria da nota" },
                { source: "camera" as const, icon: Camera, title: "Câmera", desc: "Fotografar a nota" },
              ].map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() =>
                    openImport(item.source === "camera" ? "image" : item.source, item.source === "camera")
                  }
                  className="rounded-2xl border border-slate-200 p-4 text-left"
                >
                  <item.icon className="mb-2 h-5 w-5 text-sky-700" />
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <ProductNfeImportModal
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open) {
            setImportSource(null);
            setPreferCamera(false);
          }
        }}
        initialSource={importSource}
        preferCamera={preferCamera}
        onSuccess={() => void fetchProducts()}
        categories={categories}
        units={units}
        properties={properties}
        existingProducts={products.map((p) => ({
          id: p.id,
          code: p.code,
          barcode: p.barcode,
          name: p.name,
          image: p.images?.[0] || null,
        }))}
      />

      <AlertDialog open={deleteId != null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent className="max-w-[calc(100%-1.5rem)] rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Remover produto?</AlertDialogTitle>
            <AlertDialogDescription>
              O item sai do catálogo e da listagem. O histórico de estoque permanece.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 bg-rose-600 hover:bg-rose-700" onClick={() => void handleDelete()}>
              {deleting ? "Excluindo…" : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeTarget != null} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <AlertDialogContent className="max-w-[calc(100%-1.5rem)] rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar desta propriedade?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? `${removeTarget.productName} sai do estoque de ${removeTarget.propertyName}. O produto continua no catálogo.`
                : "O produto continua no catálogo."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={removing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11 bg-rose-600 hover:bg-rose-700"
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                void handleRemoveFromProperty();
              }}
            >
              {removing ? "Removendo…" : "Tirar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
