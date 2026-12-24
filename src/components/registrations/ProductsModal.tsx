import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  ShoppingBag,
  ChevronRight,
  Check,
  Package,
  Tag,
  DollarSign,
  Warehouse,
  Settings2,
  Plus,
  Search,
  Edit,
  Trash2,
  AlertTriangle,
  Boxes,
  Upload,
  Image as ImageIcon,
  X,
  Loader2,
  ArrowDownToLine,
  ArrowUpFromLine,
  RefreshCw,
  Building2,
  Camera,
  Images,
  Barcode,
  Wand2,
  ScanLine,
  FileCode2,
  FileText,
} from "lucide-react";
import type { NFeImportSource } from "@/types/nfeImport";
import { ProductNfeImportModal } from "@/components/registrations/ProductNfeImportModal";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  attachPropertyLinks,
  groupProductsByProperty,
  mapInventoryLinks,
  type ProductPropertyLink,
} from "@/lib/productPropertyGroups";

interface ProductsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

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
  status: string;
  images: string[] | null;
  propertyId?: number | null;
  propertyLinks: ProductPropertyLink[];
};

type ProductCategoryRow = { id: number; name: string; code?: string; icon?: string | null };
type UnitRow = { id: number; name: string; abbreviation?: string };
type PropertyRow = { id: number; name: string };

const WIZARD_STEPS = [
  { id: "info", title: "Identidade", description: "Nome, código e imagem", icon: Package },
  { id: "category", title: "Classificação", description: "Categoria e unidade", icon: Tag },
  { id: "pricing", title: "Preços", description: "Custo e venda", icon: DollarSign },
  { id: "stock", title: "Estoque", description: "Níveis e movimentação", icon: Warehouse },
  { id: "publish", title: "Publicação", description: "Status e revisão", icon: Settings2 },
];

const MOVEMENT_TYPES = [
  {
    id: "in" as const,
    label: "Entrada",
    desc: "Compra / reposição inicial",
    icon: ArrowDownToLine,
  },
  {
    id: "out" as const,
    label: "Saída",
    desc: "Baixa / consumo",
    icon: ArrowUpFromLine,
  },
  {
    id: "adjustment" as const,
    label: "Ajuste",
    desc: "Correção de inventário",
    icon: RefreshCw,
  },
];

const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=400";

/** Imagem de fundo do header do modal (catálogo / estoque) */
const HEADER_IMAGE =
  "https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=1600&q=80";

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
    margin: "",
    trackStock: true,
    minStock: "5",
    maxStock: "",
    reorderPoint: "",
    initialStock: "0",
    propertyId: "",
    location: "",
    createInventory: true,
    movementType: "in" as "in" | "out" | "adjustment" | "",
    movementQty: "",
    movementReason: "",
    isActive: true,
  };
}

export function ProductsModal({ open, onOpenChange, onSuccess }: ProductsModalProps) {
  const [view, setView] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [maxReach, setMaxReach] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const formTopRef = useRef<HTMLDivElement>(null);

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [inventoryItems, setInventoryItems] = useState<unknown[]>([]);
  const [productCategories, setProductCategories] = useState<ProductCategoryRow[]>([]);
  const [unitsOfMeasure, setUnitsOfMeasure] = useState<UnitRow[]>([]);
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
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
  const [inventoryItemId, setInventoryItemId] = useState<number | null>(null);
  const [nfeImportOpen, setNfeImportOpen] = useState(false);
  const [nfeImportSource, setNfeImportSource] = useState<NFeImportSource | null>(null);

  const isEdit = editingId != null;

  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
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
          status: (p.status as string) ?? "active",
          images: (p.images as string[] | null) ?? null,
          propertyId: (p.propertyId as number) ?? null,
          propertyLinks: [],
        }));
      setProducts(mapped);
    } catch {
      setProducts([]);
      setInventoryItems([]);
    } finally {
      setLoadingProducts(false);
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
      setProductCategories(
        (Array.isArray(cats) ? cats : []).map((c: Record<string, unknown>) => ({
          id: c.id as number,
          name: (c.name as string) ?? "",
          code: c.code as string | undefined,
          icon: c.icon as string | null | undefined,
        })),
      );
      const units =
        (unitRes?.data as { unitsOfMeasure?: unknown[] })?.unitsOfMeasure ?? unitRes?.data ?? [];
      setUnitsOfMeasure(
        (Array.isArray(units) ? units : []).map((u: Record<string, unknown>) => ({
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
      /* ignore meta errors */
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    fetchProducts();
    fetchMeta();
  }, [open, fetchProducts, fetchMeta]);

  useEffect(() => {
    if (!open) {
      setView("list");
      setStep(0);
      setMaxReach(0);
      setEditingId(null);
      setPropertyFilter("all");
      setRemoveTarget(null);
      setFormData(emptyForm());
      setImagePreview(null);
      setUploadedImageUrl(null);
      setInventoryItemId(null);
    }
  }, [open]);

  useEffect(() => {
    formTopRef.current?.scrollIntoView({ block: "start" });
  }, [step, view]);

  const deriveStatus = (p: ProductRow): "active" | "low" | "out" | "inactive" => {
    if (p.status === "inactive") return "inactive";
    if (p.stockQuantity === 0) return "out";
    if (p.minStock > 0 && p.stockQuantity < p.minStock) return "low";
    return "active";
  };

  const productsWithLinks = useMemo(
    () => attachPropertyLinks(
      products.map(({ propertyLinks: _links, ...product }) => product),
      mapInventoryLinks(inventoryItems, properties),
      properties,
    ),
    [products, inventoryItems, properties],
  );

  const filteredProducts = useMemo(() => {
    return productsWithLinks
      .map((p) => ({ ...p, displayStatus: deriveStatus(p) }))
      .filter((product) => {
        const q = searchTerm.trim().toLowerCase();
        const matchesSearch =
          !q ||
          product.name.toLowerCase().includes(q) ||
          product.code.toLowerCase().includes(q);
        const matchesCategory =
          filterCategory === "all" || String(product.categoryId) === filterCategory;
        const matchesProperty =
          propertyFilter === "all" ||
          (propertyFilter === "none" && product.propertyLinks.length === 0) ||
          product.propertyLinks.some((link) => String(link.propertyId) === propertyFilter);
        return matchesSearch && matchesCategory && matchesProperty;
      });
  }, [productsWithLinks, searchTerm, filterCategory, propertyFilter]);

  const propertyGroups = useMemo(
    () => groupProductsByProperty(filteredProducts, properties, propertyFilter),
    [filteredProducts, properties, propertyFilter],
  );

  const stats = useMemo(
    () => ({
      total: products.length,
      active: products.filter((p) => deriveStatus(p) === "active").length,
      low: products.filter((p) => deriveStatus(p) === "low").length,
      out: products.filter((p) => deriveStatus(p) === "out").length,
    }),
    [products],
  );

  const progress = view === "list" ? 100 : Math.round(((step + 1) / WIZARD_STEPS.length) * 100);
  const currentStepMeta = WIZARD_STEPS[step];

  const resetForm = () => {
    setFormData(emptyForm());
    setImagePreview(null);
    setUploadedImageUrl(null);
    setInventoryItemId(null);
    setStep(0);
    setMaxReach(0);
    setEditingId(null);
  };

  const handleCreateNew = () => {
    resetForm();
    if (properties.length > 0) {
      setFormData((p) => ({ ...p, propertyId: String(properties[0].id) }));
    }
    setView("form");
  };

  const openNfeImport = (source: NFeImportSource | null = null) => {
    setNfeImportSource(source);
    setNfeImportOpen(true);
  };

  const handleEdit = async (product: ProductRow, propertyId?: number | null) => {
    setEditingId(product.id);
    setStep(0);
    setMaxReach(WIZARD_STEPS.length - 1);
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
      minStock: String(product.minStock ?? 0),
      initialStock: String(product.stockQuantity ?? 0),
      propertyId: propertyId
        ? String(propertyId)
        : product.propertyId
          ? String(product.propertyId)
          : properties[0]
            ? String(properties[0].id)
            : "",
      createInventory: false,
      movementType: "",
      movementQty: "",
      isActive: product.status !== "inactive",
    });
    const img = product.images?.[0] || null;
    setImagePreview(img);
    setUploadedImageUrl(img);
    setInventoryItemId(null);

    if (propertyId || product.propertyId || properties[0]) {
      try {
        const propId = propertyId || product.propertyId || properties[0]?.id;
        const inv = await api.getInventoryItems({ propertyId: propId, search: product.code });
        const items = (inv?.data as { items?: unknown[] })?.items ?? [];
        const match = (Array.isArray(items) ? items : []).find((it: Record<string, unknown>) => {
          return Number(it.productId) === product.id || String(it.sku || "") === product.code;
        }) as Record<string, unknown> | undefined;
        if (match?.id) {
          setInventoryItemId(Number(match.id));
          setFormData((p) => ({
            ...p,
            propertyId: String(match.propertyId || propId),
            initialStock: String(match.currentStock ?? product.stockQuantity ?? 0),
            minStock: String(match.minStock ?? product.minStock ?? 0),
            maxStock: match.maxStock != null ? String(match.maxStock) : "",
            location: String(match.location || ""),
            createInventory: false,
          }));
        }
      } catch {
        /* optional */
      }
    }

    setView("form");
  };

  const canNext = () => {
    if (step === 0) return !!formData.name.trim() && !!formData.sku.trim();
    if (step === 1) return !!formData.category;
    if (step === 2) return !!formData.salePrice;
    if (step === 3) {
      if (!formData.trackStock) return true;
      if (formData.createInventory && !isEdit && !formData.propertyId) return false;
      return true;
    }
    return true;
  };

  const goNext = () => {
    if (!canNext()) {
      toast.error(
        step === 0
          ? "Informe nome e código (SKU)"
          : step === 1
            ? "Selecione uma categoria"
            : step === 2
              ? "Informe o preço de venda"
              : "Selecione a propriedade para vincular o estoque",
      );
      return;
    }
    const next = Math.min(WIZARD_STEPS.length - 1, step + 1);
    setStep(next);
    setMaxReach((m) => Math.max(m, next));
  };

  const uploadProductImage = async (file: File) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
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
          toast.success("Imagem enviada");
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
    toast.success("Código gerado a partir do nome");
  };

  const bumpStock = (delta: number) => {
    setFormData((p) => {
      const cur = Math.max(0, (parseInt(p.initialStock, 10) || 0) + delta);
      return { ...p, initialStock: String(cur) };
    });
  };

  const calculateMargin = (costStr: string, saleStr: string) => {
    const cost = parseBRL(costStr);
    const sale = parseBRL(saleStr);
    if (cost > 0 && sale > 0) return (((sale - cost) / cost) * 100).toFixed(1);
    return "";
  };

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.sku.trim()) {
      toast.error("Preencha nome e SKU");
      setStep(0);
      return;
    }
    setSubmitting(true);
    try {
      const costPrice = formData.costPrice ? parseBRL(formData.costPrice) : null;
      const salePrice = formData.salePrice ? parseBRL(formData.salePrice) : null;
      const stockQty = parseInt(formData.initialStock, 10) || 0;
      const minStock = parseInt(formData.minStock, 10) || 0;
      const payload = {
        code: formData.sku.trim(),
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
      // Fallback: se a API não devolver id na criação, localiza pelo SKU
      if (!productId && !isEdit) {
        const listRes = await api.getProducts(formData.sku.trim());
        const list = (listRes?.data as { products?: unknown[] })?.products ?? [];
        const found = (Array.isArray(list) ? list : []).find(
          (p: Record<string, unknown>) => String(p.code || p.sku || "") === formData.sku.trim(),
        ) as Record<string, unknown> | undefined;
        productId = Number(found?.id) || 0;
      }

      const propId =
        Number(formData.propertyId) ||
        (properties[0]?.id ? Number(properties[0].id) : 0);

      // Listagem lê SUM(inventory_items). Na criação o backend já cria o item;
      // aqui localizamos, atualizamos na edição e só criamos se ainda não existir.
      if (formData.trackStock && productId && propId) {
        const unitLabel =
          unitsOfMeasure.find((u) => String(u.id) === formData.unit)?.abbreviation || "un";

        try {
          let invId = inventoryItemId;
          if (!invId) {
            try {
              const invList = await api.getInventoryItems({
                propertyId: propId,
                search: formData.sku.trim(),
              });
              const items =
                (invList?.data as { items?: unknown[] })?.items ??
                (invList?.data as { inventoryItems?: unknown[] })?.inventoryItems ??
                [];
              const match = (Array.isArray(items) ? items : []).find(
                (it: Record<string, unknown>) =>
                  Number(it.productId) === productId ||
                  String(it.sku || "") === formData.sku.trim(),
              ) as Record<string, unknown> | undefined;
              invId = Number(match?.id) || null;
            } catch {
              /* segue */
            }
          }

          if (invId) {
            // Na criação o estoque já veio do backend; na edição sincroniza o valor do formulário
            if (isEdit) {
              await api.updateInventoryItem(invId, {
                currentStock: stockQty,
                minStock,
                maxStock: formData.maxStock ? Number(formData.maxStock) : null,
                reorderPoint: formData.reorderPoint ? Number(formData.reorderPoint) : null,
                costPrice,
                sellingPrice: salePrice,
                location: formData.location?.trim() || null,
              });
            }
            if (formData.movementType && Number(formData.movementQty) > 0) {
              await api.createInventoryMovement({
                itemId: invId,
                type: formData.movementType,
                quantity: Number(formData.movementQty),
                reason: formData.movementReason?.trim() || "Movimentação no cadastro de produto",
                unitCost: costPrice,
              });
            }
          } else if (!(isEdit === false && formData.createInventory === false)) {
            // Sem item ainda: cria vínculo (exceto se no cadastro novo o usuário desligar)
            const invRes = await api.createInventoryItem({
              productId,
              propertyId: propId,
              name: formData.name.trim(),
              sku: formData.sku.trim(),
              barcode: formData.barcode?.trim() || null,
              unit: unitLabel,
              currentStock: stockQty,
              minStock,
              maxStock: formData.maxStock ? Number(formData.maxStock) : null,
              reorderPoint: formData.reorderPoint ? Number(formData.reorderPoint) : null,
              costPrice: costPrice,
              sellingPrice: salePrice,
              location: formData.location?.trim() || null,
              imageUrl: uploadedImageUrl,
            });
            if (!invRes.success) {
              toast.error(invRes.error?.message ?? "Produto salvo, mas o estoque não foi vinculado");
            } else {
              const inv = invRes.data as Record<string, unknown>;
              const newInvId = Number(inv?.id);
              if (newInvId && formData.movementType && Number(formData.movementQty) > 0) {
                await api.createInventoryMovement({
                  itemId: newInvId,
                  type: formData.movementType,
                  quantity: Number(formData.movementQty),
                  reason: formData.movementReason?.trim() || "Movimentação no cadastro de produto",
                  unitCost: costPrice,
                });
              }
            }
          }
        } catch (e: unknown) {
          const msg =
            e && typeof e === "object" && "message" in e
              ? String((e as { message: unknown }).message)
              : "Produto salvo, mas falhou ao sincronizar estoque";
          toast.message("Produto salvo", { description: msg });
        }
      } else if (formData.trackStock && !propId) {
        toast.message("Produto salvo", {
          description:
            "Selecione uma propriedade na etapa de estoque para exibir a quantidade na listagem",
        });
      }

      toast.success(isEdit ? "Produto atualizado" : "Produto cadastrado");
      onSuccess?.();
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
        fetchProducts();
        onSuccess?.();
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
      onSuccess?.();
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">Ativo</Badge>;
      case "low":
        return <Badge className="bg-amber-50 text-amber-700 border-amber-200">Estoque baixo</Badge>;
      case "out":
        return <Badge className="bg-rose-50 text-rose-700 border-rose-200">Sem estoque</Badge>;
      default:
        return <Badge variant="secondary">Inativo</Badge>;
    }
  };

  const selectedCategory = productCategories.find((c) => String(c.id) === formData.category);
  const selectedUnit = unitsOfMeasure.find((u) => String(u.id) === formData.unit);
  const selectedProperty = properties.find((p) => String(p.id) === formData.propertyId);

  const listSidebar = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-1 p-4">
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Visão geral
        </p>
        {[
          { label: "Total", value: stats.total, icon: Boxes, tone: "text-sky-600 bg-sky-50" },
          { label: "Ativos", value: stats.active, icon: Check, tone: "text-emerald-600 bg-emerald-50" },
          { label: "Baixo", value: stats.low, icon: AlertTriangle, tone: "text-amber-600 bg-amber-50" },
          { label: "Zerados", value: stats.out, icon: Package, tone: "text-rose-600 bg-rose-50" },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3 rounded-lg px-3 py-2.5">
            <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", s.tone)}>
              <s.icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 text-sm text-slate-700">{s.label}</span>
            <span className="font-semibold text-slate-900">{s.value}</span>
          </div>
        ))}
      </div>
      <LateralSheetSummary
        rows={[
          { label: "Categorias", value: productCategories.length },
          { label: "Unidades", value: unitsOfMeasure.length },
          { label: "Filtro", value: filterCategory === "all" ? "Todas" : selectedCategory?.name || "—" },
        ]}
      />
    </div>
  );

  const formSidebar = (
    <div className="flex h-full flex-col">
      <LateralSheetStepNav
        steps={WIZARD_STEPS}
        currentIndex={step}
        onStepClick={(i) => i <= maxReach && setStep(i)}
      />
      <div className="mt-auto">
        <LateralSheetSummary
          rows={[
            { label: "Produto", value: formData.name || "—" },
            { label: "SKU", value: formData.sku || "—" },
            { label: "Categoria", value: selectedCategory?.name || "—" },
            {
              label: "Estoque",
              value: formData.trackStock ? `${formData.initialStock || 0} un` : "Não controla",
              emphasis: formData.trackStock,
            },
            {
              label: "Status",
              value: formData.isActive ? "Ativo" : "Inativo",
              emphasis: formData.isActive,
            },
          ]}
        />
      </div>
    </div>
  );

  const listFooter = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="grid grid-cols-2 gap-2 sm:order-2 sm:flex sm:flex-none">
        <Button
          variant="outline"
          className="h-12 border-slate-200 sm:h-10"
          onClick={() => openNfeImport(null)}
        >
          <ScanLine className="mr-1.5 h-4 w-4" />
          XML / PDF
        </Button>
        <Button
          className="h-12 bg-sky-600 text-white hover:bg-sky-700 sm:h-10"
          onClick={handleCreateNew}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Novo produto
        </Button>
      </div>
      <Button
        variant="outline"
        className="h-11 border-slate-200 sm:order-1 sm:h-10"
        onClick={() => onOpenChange(false)}
      >
        Fechar
      </Button>
    </div>
  );

  const formFooter = (
    <div className="flex items-center justify-between gap-2 sm:gap-3">
      <Button
        variant="outline"
        className="h-12 min-w-[96px] border-slate-200 sm:h-10"
        onClick={() => {
          if (step > 0) setStep(step - 1);
          else {
            setView("list");
            resetForm();
          }
        }}
      >
        {step > 0 ? "Voltar" : "Cancelar"}
      </Button>
      {step < WIZARD_STEPS.length - 1 ? (
        <Button className="h-12 flex-1 bg-sky-600 text-white hover:bg-sky-700 sm:h-10 sm:flex-none" onClick={goNext}>
          Próxima
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      ) : (
        <Button
          className="h-12 flex-1 bg-sky-600 text-white hover:bg-sky-700 sm:h-10 sm:flex-none"
          disabled={submitting}
          onClick={() => void handleSubmit()}
        >
          {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
          {submitting ? "Salvando…" : "Salvar"}
        </Button>
      )}
    </div>
  );

  const mobileNav =
    view === "form" ? (
      <div className="flex gap-1.5 overflow-x-auto px-3 py-2.5 scrollbar-none">
        {WIZARD_STEPS.map((s, i) => {
          const active = i === step;
          const done = i < step;
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              type="button"
              disabled={i > maxReach}
              onClick={() => i <= maxReach && setStep(i)}
              className={cn(
                "flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition",
                active
                  ? "bg-sky-600 text-white"
                  : done
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-500 disabled:opacity-40",
              )}
            >
              {done && !active ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
              <span>{i + 1}. {s.title}</span>
            </button>
          );
        })}
      </div>
    ) : (
      <div className="grid grid-cols-4 gap-1.5 px-3 py-2.5">
        {[
          { label: "Total", value: stats.total },
          { label: "Ativos", value: stats.active },
          { label: "Baixo", value: stats.low },
          { label: "Zerados", value: stats.out },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-slate-50 px-2 py-1.5 text-center">
            <p className="text-sm font-semibold text-slate-900">{s.value}</p>
            <p className="text-[10px] text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>
    );

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={onOpenChange}
        title={view === "list" ? "Produtos" : isEdit ? "Editar produto" : "Novo produto"}
        subtitle={
          view === "list"
            ? "Catálogo do hotel — cardápio, PDV e estoque"
            : `${currentStepMeta.title} — ${currentStepMeta.description}`
        }
        badge="Cadastros"
        badgeIcon={ShoppingBag}
        headerImage={HEADER_IMAGE}
        progress={progress}
        headerMeta={
          view === "list"
            ? `${products.length} produto(s)`
            : `Etapa ${step + 1} de ${WIZARD_STEPS.length} — ${progress}%`
        }
        sidebar={view === "list" ? listSidebar : formSidebar}
        mobileNav={mobileNav}
        footer={view === "list" ? listFooter : formFooter}
        contentClassName="px-3 py-4 sm:px-8 sm:py-6"
        maxWidthClass="sm:max-w-5xl"
      >
        {view === "list" ? (
          <div ref={formTopRef} className="mx-auto max-w-3xl space-y-4 sm:space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Buscar por nome ou SKU…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-12 border-slate-200 pl-10 text-base sm:h-11 sm:text-sm"
                />
              </div>
              <Select value={filterCategory} onValueChange={setFilterCategory}>
                <SelectTrigger className="h-12 w-full border-slate-200 sm:h-11 sm:w-[200px]">
                  <SelectValue placeholder="Categoria" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas categorias</SelectItem>
                  {productCategories.map((cat) => (
                    <SelectItem key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setPropertyFilter("all")}
                className={cn(
                  "h-9 shrink-0 rounded-full px-3 text-xs font-semibold",
                  propertyFilter === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600",
                )}
              >
                Todas as propriedades
              </button>
              {properties.map((property) => (
                <button
                  key={property.id}
                  type="button"
                  onClick={() => setPropertyFilter(String(property.id))}
                  className={cn(
                    "h-9 shrink-0 rounded-full px-3 text-xs font-semibold",
                    propertyFilter === String(property.id) ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600",
                  )}
                >
                  {property.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPropertyFilter("none")}
                className={cn(
                  "h-9 shrink-0 rounded-full px-3 text-xs font-semibold",
                  propertyFilter === "none" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600",
                )}
              >
                Sem propriedade
              </button>
            </div>

            {loadingProducts ? (
              <div className="flex h-40 items-center justify-center gap-2 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                Carregando…
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
                <ShoppingBag className="mx-auto mb-3 h-8 w-8 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">Nenhum produto encontrado</p>
                <p className="mt-1 text-xs text-slate-500">Cadastre o primeiro item do catálogo</p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button className="h-12 bg-sky-600 text-white hover:bg-sky-700 sm:h-10" onClick={handleCreateNew}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Novo produto
                  </Button>
                  <Button
                    variant="outline"
                    className="h-12 border-slate-200 sm:h-10"
                    onClick={() => openNfeImport(null)}
                  >
                    <ScanLine className="mr-1.5 h-4 w-4" />
                    XML / PDF
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {propertyGroups.map((group) => (
                  <section key={group.key} className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{group.propertyName}</h3>
                        <p className="text-xs text-slate-500">{group.products.length} produto(s)</p>
                      </div>
                    </div>
                    {group.products.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                        Nenhum produto nesta propriedade.
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                {group.products.map((product) => (
                  <div
                    key={`${group.key}-${product.id}`}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-sky-200 hover:shadow-sm"
                  >
                    <div className="flex gap-3 p-3 sm:hidden">
                      <img
                        src={product.images?.[0] ?? PLACEHOLDER_IMAGE}
                        alt={product.name}
                        className="h-16 w-16 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate font-semibold text-slate-900">{product.name}</h3>
                          {getStatusBadge(product.displayStatus)}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {product.code} · {product.category || "Sem categoria"}
                        </p>
                        <div className="mt-2 flex items-center justify-between">
                          <p className="text-sm font-bold text-slate-900">{formatBRL(product.salePrice)}</p>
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
                    </div>
                    <div className="hidden sm:block">
                      <div className="relative h-28 bg-slate-100">
                        <img
                          src={product.images?.[0] ?? PLACEHOLDER_IMAGE}
                          alt={product.name}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/50 to-transparent" />
                        <div className="absolute right-2 top-2">{getStatusBadge(product.displayStatus)}</div>
                        <div className="absolute bottom-2 left-2">
                          <Badge className="border-0 bg-white/90 text-slate-800 backdrop-blur text-xs">
                            {product.category || "Sem categoria"}
                          </Badge>
                        </div>
                      </div>
                      <div className="space-y-3 p-4">
                        <div>
                          <h3 className="truncate font-semibold text-slate-900">{product.name}</h3>
                          <code className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                            {product.code}
                          </code>
                        </div>
                        <div className="flex items-end justify-between">
                          <div>
                            <p className="text-[11px] text-slate-400">Preço</p>
                            <p className="text-base font-bold text-slate-900">{formatBRL(product.salePrice)}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-slate-400">Estoque</p>
                            <p
                              className={cn(
                                "text-base font-bold",
                                product.propertyStock === 0
                                  ? "text-rose-600"
                                  : product.minStock > 0 && product.propertyStock < product.minStock
                                    ? "text-amber-600"
                                    : "text-emerald-600",
                              )}
                            >
                              {product.propertyStock}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 border-t border-slate-100 px-3 py-2.5 sm:px-4 sm:pb-4 sm:pt-3">
                      <Button
                        variant="outline"
                        className="h-11 flex-1 border-slate-200 sm:h-9"
                        onClick={() => void handleEdit(product, group.propertyId)}
                      >
                        <Edit className="mr-1 h-3.5 w-3.5" />
                        Editar
                      </Button>
                      {group.propertyId ? (
                        <Button
                          variant="ghost"
                          className="h-11 px-3 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:h-9"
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
                        >
                          Tirar
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          className="h-11 w-11 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:h-9 sm:w-9"
                          onClick={() => setDeleteId(product.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div ref={formTopRef} className="mx-auto max-w-2xl space-y-4 sm:space-y-6">
            <div className="hidden sm:block">
              <h3 className="text-lg font-semibold text-slate-900">{currentStepMeta.title}</h3>
              <p className="mt-0.5 text-sm text-slate-500">{currentStepMeta.description}</p>
            </div>

            {step === 0 && (
              <div className="space-y-5">
                {!isEdit ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
                    <p className="text-sm font-medium text-slate-800">Ler produtos da nota</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Importe vários itens de uma vez a partir do XML, PDF ou foto da NF.
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-12 min-w-0 flex-col gap-1 border-slate-200 bg-white px-2 text-xs sm:h-11 sm:flex-row sm:justify-start sm:text-sm"
                        onClick={() => openNfeImport("xml")}
                      >
                        <FileCode2 className="h-4 w-4" />
                        XML
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-12 min-w-0 flex-col gap-1 border-slate-200 bg-white px-2 text-xs sm:h-11 sm:flex-row sm:justify-start sm:text-sm"
                        onClick={() => openNfeImport("pdf")}
                      >
                        <FileText className="h-4 w-4" />
                        PDF
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-12 min-w-0 flex-col gap-1 border-slate-200 bg-white px-2 text-xs sm:h-11 sm:flex-row sm:justify-start sm:text-sm"
                        onClick={() => openNfeImport("image")}
                      >
                        <ScanLine className="h-4 w-4" />
                        Foto
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Foto: câmera + galeria (mobile-first) */}
                <div
                  className={cn(
                    "rounded-xl border-2 border-dashed p-4 text-center transition sm:p-6",
                    isDragging || imagePreview
                      ? "border-sky-300 bg-sky-50/50"
                      : "border-slate-200 hover:border-sky-300",
                  )}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f?.type.startsWith("image/")) void uploadProductImage(f);
                  }}
                >
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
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
                  {uploadingImage ? (
                    <div className="flex flex-col items-center gap-2 py-6">
                      <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
                      <p className="text-sm text-slate-500">Enviando foto…</p>
                    </div>
                  ) : imagePreview ? (
                    <div className="relative mx-auto max-w-sm">
                      <img
                        src={imagePreview}
                        alt="Preview"
                        className="mx-auto max-h-52 w-full rounded-xl object-cover sm:max-h-40"
                      />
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
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-12 border-slate-200"
                          onClick={() => cameraInputRef.current?.click()}
                        >
                          <Camera className="mr-1.5 h-4 w-4" />
                          Nova foto
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-12 border-slate-200"
                          onClick={() => galleryInputRef.current?.click()}
                        >
                          <Images className="mr-1.5 h-4 w-4" />
                          Galeria
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 py-1 sm:py-2">
                      <Upload className="mx-auto hidden h-8 w-8 text-sky-600 sm:block" />
                      <p className="text-sm font-medium text-slate-800">Foto do produto</p>
                      <p className="text-xs text-slate-500">Tire uma foto ou escolha da galeria · até 5MB</p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <Button
                          type="button"
                          className="h-12 min-w-0 bg-sky-600 px-2 text-sm text-white hover:bg-sky-700"
                          onClick={() => cameraInputRef.current?.click()}
                        >
                          <Camera className="mr-2 h-5 w-5" />
                          Tirar foto
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-12 min-w-0 border-slate-200 px-2 text-sm"
                          onClick={() => galleryInputRef.current?.click()}
                        >
                          <Images className="mr-2 h-5 w-5" />
                          Galeria
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label className="text-slate-700">Nome do produto *</Label>
                    <Input
                      value={formData.name}
                      onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Ex: Água Mineral 500ml"
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                      autoComplete="off"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-slate-700">Código / SKU *</Label>
                      <button
                        type="button"
                        onClick={suggestSku}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600"
                      >
                        <Wand2 className="h-3 w-3" />
                        Gerar do nome
                      </button>
                    </div>
                    <Input
                      value={formData.sku}
                      onChange={(e) => setFormData((p) => ({ ...p, sku: e.target.value }))}
                      placeholder="Ex: AGUA-500"
                      className="h-12 border-slate-200 font-mono text-base sm:h-11 sm:text-sm"
                      autoComplete="off"
                      autoCapitalize="characters"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5 text-slate-700">
                      <Barcode className="h-3.5 w-3.5" />
                      Código de barras
                    </Label>
                    <Input
                      value={formData.barcode}
                      onChange={(e) => setFormData((p) => ({ ...p, barcode: e.target.value }))}
                      placeholder="EAN / GTIN — leitor ou digitar"
                      className="h-12 border-slate-200 font-mono text-base sm:h-11 sm:text-sm"
                      inputMode="numeric"
                      autoComplete="off"
                    />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label className="text-slate-700">Descrição</Label>
                    <Textarea
                      value={formData.description}
                      onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                      placeholder="Observações internas ou do cardápio…"
                      className="min-h-[72px] border-slate-200 text-base sm:text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <Label className="mb-3 block text-slate-700">Categoria *</Label>
                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    {productCategories.length === 0 ? (
                      <p className="text-sm text-slate-500 col-span-2">
                        Nenhuma categoria cadastrada. Crie em Categorias de Produtos.
                      </p>
                    ) : (
                      productCategories.map((cat) => {
                        const selected = formData.category === String(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setFormData((p) => ({ ...p, category: String(cat.id) }))}
                            className={cn(
                              "relative min-h-16 rounded-xl border p-3 text-left transition sm:p-4",
                              selected
                                ? "border-sky-400 bg-sky-50/80 ring-1 ring-sky-200"
                                : "border-slate-200 bg-white hover:border-slate-300",
                            )}
                          >
                            {selected && (
                              <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-white">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                            <Tag className={cn("mb-1.5 h-4 w-4 sm:mb-2 sm:h-5 sm:w-5", selected ? "text-sky-600" : "text-slate-400")} />
                            <p className={cn("pr-5 text-sm font-semibold", selected ? "text-sky-900" : "text-slate-800")}>
                              {cat.name}
                            </p>
                            {cat.code ? <p className="mt-0.5 text-xs text-slate-500">{cat.code}</p> : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <Label className="mb-3 block text-slate-700">Unidade de medida</Label>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {unitsOfMeasure.map((u) => {
                      const selected = formData.unit === String(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setFormData((p) => ({ ...p, unit: String(u.id) }))}
                          className={cn(
                            "rounded-xl border px-3 py-3 text-left transition",
                            selected
                              ? "border-sky-400 bg-sky-50 ring-1 ring-sky-200"
                              : "border-slate-200 hover:border-slate-300",
                          )}
                        >
                          <p className="text-sm font-semibold text-slate-800">
                            {u.abbreviation || u.name}
                          </p>
                          <p className="text-[11px] text-slate-500">{u.name}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-slate-700">Preço de custo</Label>
                    <Input
                      value={formData.costPrice}
                      onChange={(e) => {
                        const costPrice = maskBRL(e.target.value);
                        setFormData((p) => ({
                          ...p,
                          costPrice,
                          margin: calculateMargin(costPrice, p.salePrice),
                        }));
                      }}
                      placeholder="0,00"
                      inputMode="decimal"
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-slate-700">Preço de venda *</Label>
                    <Input
                      value={formData.salePrice}
                      onChange={(e) => {
                        const salePrice = maskBRL(e.target.value);
                        setFormData((p) => ({
                          ...p,
                          salePrice,
                          margin: calculateMargin(p.costPrice, salePrice),
                        }));
                      }}
                      placeholder="0,00"
                      inputMode="decimal"
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                </div>
                {formData.margin ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                    Margem estimada: <strong>{formData.margin}%</strong>
                  </div>
                ) : null}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <Label className="mb-3 block text-slate-700">Controle de estoque</Label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      { id: true, label: "Controlar estoque", desc: "Níveis, alertas e movimentações" },
                      { id: false, label: "Sem controle", desc: "Apenas catálogo / cardápio" },
                    ].map((opt) => {
                      const selected = formData.trackStock === opt.id;
                      return (
                        <button
                          key={String(opt.id)}
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              trackStock: opt.id,
                              createInventory: opt.id,
                            }))
                          }
                          className={cn(
                            "relative rounded-xl border p-4 text-left transition",
                            selected
                              ? "border-sky-400 bg-sky-50/80 ring-1 ring-sky-200"
                              : "border-slate-200 hover:border-slate-300",
                          )}
                        >
                          {selected && (
                            <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                          <Warehouse
                            className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")}
                          />
                          <p className="text-sm font-semibold text-slate-900">{opt.label}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {formData.trackStock && (
                  <>
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-slate-700">Estoque atual</Label>
                        {inventoryItemId ? (
                          <span className="text-[11px] text-slate-400">Use movimentação para alterar</span>
                        ) : null}
                      </div>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={formData.initialStock}
                        onChange={(e) => setFormData((p) => ({ ...p, initialStock: e.target.value }))}
                        className="h-14 border-slate-200 text-center text-2xl font-bold tabular-nums sm:h-12 sm:text-xl"
                        disabled={!!inventoryItemId}
                      />
                      {!inventoryItemId && (
                        <div className="grid grid-cols-4 gap-2">
                          {[
                            { label: "−1", delta: -1 },
                            { label: "+1", delta: 1 },
                            { label: "+5", delta: 5 },
                            { label: "+10", delta: 10 },
                          ].map((b) => (
                            <Button
                              key={b.label}
                              type="button"
                              variant="outline"
                              className="h-11 border-slate-200 text-sm font-semibold"
                              onClick={() => bumpStock(b.delta)}
                            >
                              {b.label}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label className="text-slate-700">Estoque mínimo</Label>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={formData.minStock}
                          onChange={(e) => setFormData((p) => ({ ...p, minStock: e.target.value }))}
                          className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-slate-700">Estoque máximo</Label>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={formData.maxStock}
                          onChange={(e) => setFormData((p) => ({ ...p, maxStock: e.target.value }))}
                          className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <Label className="mb-3 block text-slate-700">
                        Propriedade {!isEdit && formData.createInventory ? "*" : ""}
                      </Label>
                      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                        {properties.length === 0 ? (
                          <p className="text-sm text-slate-500">Nenhuma propriedade disponível.</p>
                        ) : (
                          properties.map((prop) => {
                            const selected = formData.propertyId === String(prop.id);
                            return (
                              <button
                                key={prop.id}
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({ ...p, propertyId: String(prop.id) }))
                                }
                                className={cn(
                                  "relative min-h-12 rounded-xl border p-3 text-left transition sm:p-4",
                                  selected
                                    ? "border-sky-400 bg-sky-50/80 ring-1 ring-sky-200"
                                    : "border-slate-200 hover:border-slate-300",
                                )}
                              >
                                {selected && (
                                  <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-white">
                                    <Check className="h-3 w-3" />
                                  </span>
                                )}
                                <Building2
                                  className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")}
                                />
                                <p className="text-sm font-semibold text-slate-900">{prop.name}</p>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-slate-700">Localização (opcional)</Label>
                      <Input
                        value={formData.location}
                        onChange={(e) => setFormData((p) => ({ ...p, location: e.target.value }))}
                        placeholder="Ex: Depósito A · Prateleira 2"
                        className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                      />
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Movimentação (opcional)</p>
                        <p className="text-xs text-slate-500">
                          {inventoryItemId
                            ? "Registre entrada, saída ou ajuste no estoque vinculado"
                            : "Ao criar, pode registrar uma entrada junto com o item de inventário"}
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:gap-3">
                        {MOVEMENT_TYPES.map((m) => {
                          const selected = formData.movementType === m.id;
                          const Icon = m.icon;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  movementType: selected ? "" : m.id,
                                }))
                              }
                              className={cn(
                                "min-h-16 rounded-xl border bg-white p-2.5 text-left transition sm:p-3",
                                selected
                                  ? "border-sky-400 ring-1 ring-sky-200"
                                  : "border-slate-200 hover:border-slate-300",
                              )}
                            >
                              <Icon
                                className={cn("mb-1.5 h-4 w-4", selected ? "text-sky-600" : "text-slate-400")}
                              />
                              <p className="text-sm font-semibold text-slate-800">{m.label}</p>
                              <p className="hidden text-[11px] text-slate-500 sm:block">{m.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                      {formData.movementType ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label className="text-slate-700">Quantidade</Label>
                            <Input
                              type="number"
                              min={1}
                              value={formData.movementQty}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, movementQty: e.target.value }))
                              }
                              className="h-12 border-slate-200 bg-white text-base sm:h-11 sm:text-sm"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-slate-700">Motivo</Label>
                            <Input
                              value={formData.movementReason}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, movementReason: e.target.value }))
                              }
                              placeholder="Ex: Compra inicial"
                              className="h-12 border-slate-200 bg-white text-base sm:h-11 sm:text-sm"
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {!isEdit && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-slate-800">Criar item de inventário</p>
                          <p className="text-xs text-slate-500">
                            Vincula o produto ao estoque da propriedade selecionada
                          </p>
                        </div>
                        <Switch
                          checked={formData.createInventory}
                          onCheckedChange={(v) => setFormData((p) => ({ ...p, createInventory: v }))}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-slate-800">Produto ativo</p>
                    <p className="text-xs text-slate-500">Disponível no cardápio / PDV</p>
                  </div>
                  <Switch
                    checked={formData.isActive}
                    onCheckedChange={(v) => setFormData((p) => ({ ...p, isActive: v }))}
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm space-y-2">
                  <p className="font-semibold text-slate-800">Revisão</p>
                  <div className="grid gap-2 text-slate-600 sm:grid-cols-2">
                    <p>
                      <span className="text-slate-400">Nome · </span>
                      {formData.name || "—"}
                    </p>
                    <p>
                      <span className="text-slate-400">SKU · </span>
                      {formData.sku || "—"}
                    </p>
                    <p>
                      <span className="text-slate-400">Categoria · </span>
                      {selectedCategory?.name || "—"}
                    </p>
                    <p>
                      <span className="text-slate-400">Unidade · </span>
                      {selectedUnit?.abbreviation || selectedUnit?.name || "—"}
                    </p>
                    <p>
                      <span className="text-slate-400">Venda · </span>
                      {formData.salePrice ? `R$ ${formData.salePrice}` : "—"}
                    </p>
                    <p>
                      <span className="text-slate-400">Estoque · </span>
                      {formData.trackStock
                        ? `${formData.initialStock || 0} (mín. ${formData.minStock || 0})`
                        : "Sem controle"}
                    </p>
                    {formData.trackStock && selectedProperty ? (
                      <p className="sm:col-span-2">
                        <span className="text-slate-400">Propriedade · </span>
                        {selectedProperty.name}
                      </p>
                    ) : null}
                    {formData.movementType && formData.movementQty ? (
                      <p className="sm:col-span-2">
                        <span className="text-slate-400">Movimento · </span>
                        {MOVEMENT_TYPES.find((m) => m.id === formData.movementType)?.label} de{" "}
                        {formData.movementQty}
                      </p>
                    ) : null}
                  </div>
                  {imagePreview ? (
                    <div className="flex items-center gap-2 pt-2 text-xs text-slate-500">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Imagem anexada
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </LateralSheet>

      <AlertDialog open={deleteId != null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir produto?</AlertDialogTitle>
            <AlertDialogDescription>
              O produto sai do catálogo e o estoque vinculado é encerrado. Histórico de contagens e pedidos permanece.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700"
              onClick={() => void handleDelete()}
            >
              {deleting ? "Excluindo…" : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeTarget != null} onOpenChange={(o) => !o && setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar produto desta propriedade?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? `${removeTarget.productName} sai do estoque de ${removeTarget.propertyName}. O produto continua no catálogo e nas outras propriedades.`
                : "O produto continua no catálogo."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              className="bg-rose-600 hover:bg-rose-700"
              onClick={(event) => {
                event.preventDefault();
                void handleRemoveFromProperty();
              }}
            >
              {removing ? "Removendo…" : "Tirar da propriedade"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ProductNfeImportModal
        open={nfeImportOpen}
        onOpenChange={(open) => {
          setNfeImportOpen(open);
          if (!open) setNfeImportSource(null);
        }}
        initialSource={nfeImportSource}
        onSuccess={() => {
          void fetchProducts();
          setView("list");
        }}
        categories={productCategories}
        units={unitsOfMeasure}
        properties={properties}
        existingProducts={products.map((p) => ({
          id: p.id,
          code: p.code,
          barcode: p.barcode,
          name: p.name,
          image: p.images?.[0] || null,
        }))}
      />
    </>
  );
}
