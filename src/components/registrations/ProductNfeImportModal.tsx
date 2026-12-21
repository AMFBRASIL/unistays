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
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Camera,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Upload,
  Loader2,
  Package,
  Check,
  AlertTriangle,
  ScanLine,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatNFeDate } from "@/lib/nfeImportParser";
import { parseInvoiceDocument } from "@/lib/parseInvoiceDocument";
import { classifyNfeProduct, suggestSku } from "@/lib/productNfeClassifier";
import type { NFeImportSource, ParsedNFe } from "@/types/nfeImport";

type CategoryRow = { id: number; name: string };
type UnitRow = { id: number; name: string; abbreviation?: string };
type PropertyRow = { id: number; name: string };
type ExistingProduct = {
  id: number;
  code: string;
  barcode?: string | null;
  name: string;
  image?: string | null;
};

type ImageStatus = "idle" | "searching" | "found" | "missing" | "manual";

type ImportFailure = {
  lineNumber: number;
  name: string;
  sku: string;
  barcode: string;
  action: "create" | "stock";
  reason: string;
};

type ReviewRow = {
  include: boolean;
  lineNumber: number;
  name: string;
  sku: string;
  barcode: string;
  ncm: string;
  unit: string;
  unitId: string;
  quantity: number;
  costPrice: number;
  salePrice: number;
  suggestedSalePrice: number;
  categoryId: string;
  categoryLabel: string;
  categoryReason: string;
  existingId: number | null;
  existingLabel: string;
  imageUrl: string | null;
  imageStatus: ImageStatus;
  imageSource: string | null;
};

interface ProductNfeImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  categories: CategoryRow[];
  units: UnitRow[];
  properties: PropertyRow[];
  existingProducts: ExistingProduct[];
  initialSource?: NFeImportSource | null;
  preferCamera?: boolean;
}

const STEPS = [
  { id: "upload", title: "Documento", description: "XML, PDF ou foto", icon: Upload },
  { id: "read", title: "Leitura", description: "Extrair itens da nota", icon: ScanLine },
  { id: "review", title: "Revisão", description: "Fotos, preços e códigos", icon: Package },
  { id: "import", title: "Cadastro", description: "Gravar no catálogo", icon: Check },
];

function formatBRL(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function productLookupCode(barcode: string, sku: string): string {
  const ean = barcode.trim();
  if (ean) return ean;
  return sku.trim();
}

function imageStatusLabel(status: ImageStatus, source: string | null): string {
  if (status === "searching") return "Buscando imagem pelo código…";
  if (status === "manual") return "Foto escolhida por você";
  if (status === "found" && source === "catalog") return "Foto do cadastro";
  if (status === "found") return "Imagem encontrada pelo código";
  if (status === "missing") return "Sem imagem para este código";
  return "Sem foto ainda";
}

export function ProductNfeImportModal({
  open,
  onOpenChange,
  onSuccess,
  categories,
  units,
  properties,
  existingProducts,
  initialSource = null,
  preferCamera = false,
}: ProductNfeImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const productGalleryRef = useRef<HTMLInputElement>(null);
  const productCameraRef = useRef<HTMLInputElement>(null);
  const imageTargetRef = useRef<number | null>(null);
  const lookupRunRef = useRef(0);
  const [source, setSource] = useState<NFeImportSource | null>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<ParsedNFe | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    created: number;
    stockAdded: number;
    skipped: number;
    failed: number;
    failures: ImportFailure[];
  } | null>(null);
  const [trackStock, setTrackStock] = useState(true);
  const [markupBoost, setMarkupBoost] = useState("0");

  const reset = useCallback(() => {
    setStep(0);
    setFile(null);
    setPreviewUrl(null);
    setParsing(false);
    setParsed(null);
    setRows([]);
    setImporting(false);
    setImportResult(null);
    setTrackStock(true);
    setMarkupBoost("0");
    setSource(null);
    lookupRunRef.current += 1;
    imageTargetRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    reset();
    if (properties[0]) setPropertyId(String(properties[0].id));
    if (initialSource) {
      setSource(initialSource);
      setTimeout(() => {
        if (initialSource === "image" && preferCamera) cameraRef.current?.click();
        else if (initialSource !== "image") inputRef.current?.click();
      }, 120);
    }
  }, [open, properties, reset, initialSource, preferCamera]);

  useEffect(() => {
    if (!parsed || step !== 2) return;
    const boost = Number(markupBoost) || 0;
    setRows((prev) =>
      prev.map((row) => {
        const classified = classifyNfeProduct(
          row.name,
          row.ncm,
          row.unit,
          row.costPrice,
          categories,
          units,
        );
        const suggested = Number((classified.suggestedSalePrice * (1 + boost / 100)).toFixed(2));
        return { ...row, suggestedSalePrice: suggested, salePrice: suggested };
      }),
    );
    // Recalcula só quando o markup extra muda após a leitura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markupBoost]);

  const findExisting = (sku: string, barcode: string, name: string): ExistingProduct | null => {
    const skuN = sku.trim().toLowerCase();
    const eanN = barcode.trim().toLowerCase();
    const nameN = name.trim().toLowerCase();
    return (
      existingProducts.find((p) => skuN && p.code.toLowerCase() === skuN) ||
      existingProducts.find((p) => eanN && (p.barcode || "").toLowerCase() === eanN) ||
      existingProducts.find((p) => nameN && p.name.toLowerCase() === nameN) ||
      null
    );
  };

  const buildRows = (invoice: ParsedNFe) => {
    const boost = Number(markupBoost) || 0;
    const next = invoice.items.map((item, index) => {
      const classified = classifyNfeProduct(
        item.description,
        item.ncm,
        item.unit,
        item.unitPrice,
        categories,
        units,
      );
      const sku = suggestSku(item.code, item.ean, index + 1);
      const existing = findExisting(sku, item.ean || "", item.description);
      const suggested = Number((classified.suggestedSalePrice * (1 + boost / 100)).toFixed(2));
      const qty = Number(item.quantity) || 0;
      return {
        // Produto já cadastrado: deixa marcado para somar a quantidade no estoque
        include: true,
        lineNumber: item.lineNumber,
        name: item.description,
        sku,
        barcode: item.ean || "",
        ncm: item.ncm || "",
        unit: item.unit,
        unitId: classified.unitId ? String(classified.unitId) : "",
        quantity: qty,
        costPrice: item.unitPrice,
        salePrice: suggested,
        suggestedSalePrice: suggested,
        categoryId: classified.categoryId ? String(classified.categoryId) : "",
        categoryLabel: classified.categoryLabel,
        categoryReason: classified.categoryReason,
        existingId: existing?.id ?? null,
        existingLabel: existing
          ? `Já existe: ${existing.name} (${existing.code}) · +${qty} ao estoque`
          : "",
        imageUrl: existing?.image || null,
        imageStatus: existing?.image ? "found" : "idle",
        imageSource: existing?.image ? "catalog" : null,
      } as ReviewRow;
    });
    setRows(next);
    return next;
  };

  const acceptBySource =
    source === "xml"
      ? ".xml,text/xml,application/xml"
      : source === "pdf"
        ? ".pdf,application/pdf"
        : source === "image"
          ? "image/jpeg,image/png,image/webp,image/*"
          : ".xml,.pdf,image/jpeg,image/png,image/webp,application/xml,application/pdf";

  const pickSource = (next: NFeImportSource) => {
    setSource(next);
    setFile(null);
    setPreviewUrl(null);
    if (next !== "image") {
      setTimeout(() => inputRef.current?.click(), 40);
    }
  };

  const handleFile = (next: File | null) => {
    if (!next) return;
    const name = next.name.toLowerCase();
    if (source === "xml" && !name.endsWith(".xml") && !next.type.includes("xml")) {
      toast.error("Selecione o arquivo XML da NF-e.");
      return;
    }
    if (source === "pdf" && !name.endsWith(".pdf") && next.type !== "application/pdf") {
      toast.error("Selecione o PDF da DANFE.");
      return;
    }
    if (source === "image" && !next.type.startsWith("image/") && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(name)) {
      toast.error("Selecione uma foto ou scan da nota.");
      return;
    }
    const ok =
      name.endsWith(".xml") ||
      name.endsWith(".pdf") ||
      /\.(jpe?g|png|webp|gif|bmp)$/i.test(name) ||
      next.type.startsWith("image/") ||
      next.type.includes("pdf") ||
      next.type.includes("xml");
    if (!ok) {
      toast.error("Envie XML, PDF ou imagem da nota.");
      return;
    }
    setFile(next);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (next.type.startsWith("image/")) setPreviewUrl(URL.createObjectURL(next));
    else setPreviewUrl(null);
  };

  const runParse = async () => {
    if (!file) {
      toast.error("Selecione o arquivo da nota.");
      return;
    }
    setStep(1);
    setParsing(true);
    try {
      const result = await parseInvoiceDocument(file);
      setParsed(result);
      const nextRows = buildRows(result);
      setStep(2);
      void lookupRowImages(nextRows);
    } catch (e) {
      setStep(0);
      toast.error(e instanceof Error ? e.message : "Falha ao ler a nota.");
    } finally {
      setParsing(false);
    }
  };

  const updateRow = (index: number, patch: Partial<ReviewRow>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const lookupOneImage = async (index: number, row: ReviewRow, runId: number) => {
    const code = productLookupCode(row.barcode, row.sku);
    if (!code) {
      if (lookupRunRef.current !== runId) return;
      updateRow(index, { imageStatus: row.imageUrl ? row.imageStatus : "missing" });
      return;
    }
    updateRow(index, { imageStatus: "searching" });
    try {
      const res = await api.lookupProductImage(code);
      if (lookupRunRef.current !== runId) return;
      const data = res.data;
      setRows((prev) =>
        prev.map((current, i) => {
          if (i !== index) return current;
          if (current.imageStatus === "manual" && current.imageUrl) return current;
          if (productLookupCode(current.barcode, current.sku) !== code) return current;
          if (res.success && data?.found && data.imageUrl) {
            return {
              ...current,
              imageUrl: data.imageUrl,
              imageStatus: "found",
              imageSource: data.source,
            };
          }
          return {
            ...current,
            imageUrl: current.imageUrl,
            imageStatus: current.imageUrl ? current.imageStatus : "missing",
            imageSource: current.imageUrl ? current.imageSource : null,
          };
        }),
      );
    } catch {
      if (lookupRunRef.current !== runId) return;
      setRows((prev) =>
        prev.map((current, i) =>
          i === index && current.imageStatus !== "manual"
            ? { ...current, imageStatus: current.imageUrl ? current.imageStatus : "missing" }
            : current,
        ),
      );
    }
  };

  const lookupRowImages = async (sourceRows: ReviewRow[], force = false) => {
    const runId = ++lookupRunRef.current;
    const queue = sourceRows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => force || (!row.imageUrl && Boolean(productLookupCode(row.barcode, row.sku))));

    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) {
        if (lookupRunRef.current !== runId) return;
        const next = queue.shift();
        if (!next) return;
        await lookupOneImage(next.index, next.row, runId);
      }
    });
    await Promise.all(workers);
  };

  const openProductImagePicker = (index: number, camera: boolean) => {
    imageTargetRef.current = index;
    if (camera) productCameraRef.current?.click();
    else productGalleryRef.current?.click();
  };

  const handleProductImageFile = async (file: File | null) => {
    const index = imageTargetRef.current;
    imageTargetRef.current = null;
    if (index == null || !file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione uma imagem do produto.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Imagem até 5MB.");
      return;
    }
    try {
      const res = await api.uploadImage(file, "products");
      if (res.success && res.data) {
        const data = res.data as { url?: string; fullUrl?: string };
        const url = data.fullUrl ?? data.url ?? null;
        if (!url) {
          toast.error("Servidor não retornou URL da imagem");
          return;
        }
        updateRow(index, { imageUrl: url, imageStatus: "manual", imageSource: "upload" });
        toast.success("Foto do produto atualizada");
      } else {
        toast.error(res.error?.message ?? "Falha no upload da foto");
      }
    } catch {
      toast.error("Erro ao enviar a foto do produto");
    }
  };

  const selectedCount = rows.filter((r) => r.include).length;
  const stockAddCount = rows.filter((r) => r.include && r.existingId).length;
  const createCount = rows.filter((r) => r.include && !r.existingId).length;

  const resolveInventoryItemId = async (opts: {
    productId: number;
    sku: string;
    barcode: string;
    name: string;
    unitLabel: string;
    propId: number;
    costPrice: number;
    salePrice: number;
    imageUrl: string | null;
  }): Promise<{ itemId: number | null; error?: string }> => {
    const search = opts.sku || opts.barcode || opts.name;
    const invList = await api.getInventoryItems({
      propertyId: opts.propId,
      search: search.slice(0, 80),
    });
    if (invList && invList.success === false) {
      return {
        itemId: null,
        error: invList.error?.message || "Falha ao buscar item de estoque",
      };
    }
    const items = (invList?.data as { items?: unknown[] })?.items ?? [];
    const match = (Array.isArray(items) ? items : []).find((it: Record<string, unknown>) => {
      return (
        Number(it.productId) === opts.productId ||
        (opts.sku && String(it.sku || "").toLowerCase() === opts.sku.toLowerCase()) ||
        (opts.barcode && String(it.barcode || "").toLowerCase() === opts.barcode.toLowerCase())
      );
    }) as Record<string, unknown> | undefined;
    if (match?.id) return { itemId: Number(match.id) || null };

    const createRes = await api.createInventoryItem({
      productId: opts.productId,
      propertyId: opts.propId,
      name: opts.name.trim(),
      sku: opts.sku.trim() || null,
      barcode: opts.barcode.trim() || null,
      unit: opts.unitLabel || "un",
      currentStock: 0,
      minStock: 0,
      costPrice: opts.costPrice,
      sellingPrice: opts.salePrice,
      imageUrl: opts.imageUrl,
    });
    if (!createRes.success) {
      return {
        itemId: null,
        error: createRes.error?.message || "Não foi possível criar o item de estoque",
      };
    }
    const created = createRes.data as Record<string, unknown> | undefined;
    const itemId = Number(created?.id) || null;
    if (!itemId) {
      return { itemId: null, error: "Item de estoque criado sem identificador" };
    }
    return { itemId };
  };

  const pushFailure = (
    list: ImportFailure[],
    row: ReviewRow,
    action: ImportFailure["action"],
    reason: string,
  ) => {
    list.push({
      lineNumber: row.lineNumber,
      name: row.name,
      sku: row.sku,
      barcode: row.barcode,
      action,
      reason: reason.trim() || "Erro desconhecido",
    });
  };

  const runImport = async () => {
    const chosen = rows.filter((r) => r.include);
    if (!chosen.length) {
      toast.error("Selecione ao menos um produto.");
      return;
    }
    if (chosen.some((r) => !r.existingId && !r.categoryId)) {
      toast.error("Defina a categoria dos produtos novos selecionados.");
      return;
    }
    const needsStock =
      trackStock && chosen.some((r) => r.existingId || (!r.existingId && r.quantity > 0));
    const propId = Number(propertyId) || properties[0]?.id || 0;
    if (needsStock && !propId) {
      toast.error("Selecione a propriedade do estoque.");
      return;
    }

    setImporting(true);
    setStep(3);
    let created = 0;
    let stockAdded = 0;
    let skipped = 0;
    let failed = 0;
    const failures: ImportFailure[] = [];
    const invoiceRef = [
      parsed?.number ? `NF ${parsed.number}` : null,
      parsed?.emitterName || null,
    ]
      .filter(Boolean)
      .join(" · ");

    for (const row of chosen) {
      try {
        if (row.existingId) {
          if (!trackStock || row.quantity <= 0) {
            skipped += 1;
            continue;
          }
          const unitLabel =
            units.find((u) => String(u.id) === row.unitId)?.abbreviation ||
            row.unit ||
            "un";
          const resolved = await resolveInventoryItemId({
            productId: row.existingId,
            sku: row.sku.trim(),
            barcode: row.barcode.trim(),
            name: row.name,
            unitLabel,
            propId,
            costPrice: row.costPrice,
            salePrice: row.salePrice,
            imageUrl: row.imageUrl,
          });
          if (!resolved.itemId) {
            failed += 1;
            pushFailure(
              failures,
              row,
              "stock",
              resolved.error || "Não encontrou/criou o item de estoque",
            );
            continue;
          }
          const moveRes = await api.createInventoryMovement({
            itemId: resolved.itemId,
            type: "in",
            quantity: row.quantity,
            unitCost: row.costPrice,
            reason: "Entrada via importação NF-e (produto já cadastrado)",
            reference: invoiceRef || null,
            notes: `${row.name}${row.barcode ? ` · EAN ${row.barcode}` : ""}`,
          });
          if (moveRes.success) stockAdded += 1;
          else {
            failed += 1;
            pushFailure(
              failures,
              row,
              "stock",
              moveRes.error?.message || "Falha ao lançar entrada de estoque",
            );
          }
          continue;
        }

        const res = await api.createProduct({
          code: row.sku.trim().slice(0, 50),
          name: row.name.trim(),
          barcode: row.barcode.trim() || null,
          categoryId: Number(row.categoryId),
          unitId: row.unitId ? Number(row.unitId) : null,
          description: [
            parsed?.emitterName ? `NF ${parsed.number || ""} — ${parsed.emitterName}` : null,
            row.ncm ? `NCM ${row.ncm}` : null,
          ]
            .filter(Boolean)
            .join(" · "),
          costPrice: row.costPrice,
          salePrice: row.salePrice,
          stockQuantity: trackStock ? row.quantity : 0,
          minStock: 0,
          trackStock,
          status: "active",
          propertyId: propId || null,
          images: row.imageUrl ? [row.imageUrl] : null,
        });
        if (res.success) created += 1;
        else {
          failed += 1;
          pushFailure(
            failures,
            row,
            "create",
            res.error?.message || "Falha ao cadastrar o produto",
          );
        }
      } catch (err) {
        failed += 1;
        pushFailure(
          failures,
          row,
          row.existingId ? "stock" : "create",
          err instanceof Error ? err.message : "Erro inesperado na importação",
        );
      }
    }

    setImportResult({ created, stockAdded, skipped, failed, failures });
    setImporting(false);
    if (created > 0 || stockAdded > 0) {
      const parts = [
        created > 0 ? `${created} cadastrado(s)` : null,
        stockAdded > 0 ? `${stockAdded} com estoque somado` : null,
        failed > 0 ? `${failed} falha(s)` : null,
      ].filter(Boolean);
      toast.success(parts.join(" · "));
      onSuccess?.();
    } else if (failed > 0) {
      toast.error("Nenhum item foi atualizado. Revise as falhas listadas.");
    } else if (skipped > 0) {
      toast.message("Itens já existentes ignorados", {
        description: "Ative “Lançar estoque” para somar a quantidade.",
      });
    }
  };

  const progress = Math.round(((step + 1) / STEPS.length) * 100);

  const sidebar = (
    <div className="flex h-full flex-col">
      <LateralSheetStepNav steps={STEPS} currentIndex={step} />
      <LateralSheetSummary
        title="Nota"
        rows={[
          { label: "Arquivo", value: file?.name || "—" },
          { label: "Itens", value: parsed ? String(parsed.items.length) : "—" },
          { label: "Selecionados", value: String(selectedCount), emphasis: selectedCount > 0 },
          {
            label: "Somar estoque",
            value: String(stockAddCount),
            emphasis: stockAddCount > 0,
          },
          { label: "Emitente", value: parsed?.emitterName || "—" },
        ]}
      />
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-2 sm:gap-3">
      <Button
        variant="outline"
        className="h-12 min-w-[96px] border-slate-200 sm:h-10"
        onClick={() => {
          if (step === 0 || step === 3) onOpenChange(false);
          else setStep((s) => Math.max(0, s - 1));
        }}
      >
        {step === 0 || step === 3 ? "Fechar" : "Voltar"}
      </Button>
      {step === 0 ? (
        <Button
          className="h-12 flex-1 bg-slate-900 text-white hover:bg-slate-800 sm:h-10 sm:flex-none"
          disabled={!file}
          onClick={() => void runParse()}
        >
          Ler nota
        </Button>
      ) : null}
      {step === 2 ? (
        <Button
          className="h-12 flex-1 bg-slate-900 text-white hover:bg-slate-800 sm:h-10 sm:flex-none"
          disabled={!selectedCount || importing}
          onClick={() => void runImport()}
        >
          {stockAddCount && !createCount
            ? `Somar estoque (${stockAddCount})`
            : stockAddCount
              ? `Importar ${selectedCount}`
              : `Cadastrar ${selectedCount}`}
        </Button>
      ) : null}
    </div>
  );

  const mobileNav = (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-2.5 scrollbar-none">
      {STEPS.map((s, i) => {
        const active = i === step;
        const done = i < step;
        const Icon = s.icon;
        return (
          <div
            key={s.id}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium",
              active
                ? "bg-slate-900 text-white"
                : done
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500",
            )}
          >
            {done && !active ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
            <span>{i + 1}. {s.title}</span>
          </div>
        );
      })}
    </div>
  );

  const sourceIcon = useMemo(() => {
    const name = file?.name.toLowerCase() || "";
    if (name.endsWith(".xml")) return FileCode2;
    if (name.endsWith(".pdf")) return FileText;
    return ImageIcon;
  }, [file]);

  const SourceIcon = sourceIcon;

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Cadastro via nota fiscal"
      subtitle="XML, DANFE em PDF ou foto dos produtos"
      badge="Produtos"
      badgeIcon={ScanLine}
      progress={progress}
      headerMeta={`Etapa ${step + 1} de ${STEPS.length}`}
      sidebar={sidebar}
      mobileNav={mobileNav}
      footer={footer}
      contentClassName="px-3 py-4 sm:px-8 sm:py-6"
      maxWidthClass="sm:max-w-5xl"
    >
      {step === 0 ? (
        <div className="mx-auto max-w-2xl space-y-5">
          <input
            ref={inputRef}
            type="file"
            accept={acceptBySource}
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {(
              [
                { id: "xml" as const, icon: FileCode2, title: "XML", desc: "NF-e oficial" },
                { id: "pdf" as const, icon: FileText, title: "PDF", desc: "DANFE" },
                { id: "image" as const, icon: ImageIcon, title: "Foto", desc: "Scan da nota" },
              ] as const
            ).map((card) => {
              const selected = source === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => pickSource(card.id)}
                  className={cn(
                    "min-h-[88px] rounded-xl border p-3 text-left transition sm:p-4",
                    selected
                      ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                      : "border-slate-200 bg-white hover:border-slate-300",
                  )}
                >
                  <card.icon className="mb-2 h-5 w-5 text-slate-600" />
                  <p className="text-sm font-semibold text-slate-900">{card.title}</p>
                  <p className="mt-1 hidden text-xs text-slate-500 sm:block">{card.desc}</p>
                </button>
              );
            })}
          </div>

          {source === "image" ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-semibold text-white"
              >
                <Camera className="h-4 w-4" />
                Tirar foto
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
              >
                <ImageIcon className="h-4 w-4" />
                Galeria
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex w-full flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center transition hover:border-slate-400 sm:px-6 sm:py-10"
            >
              <Upload className="mb-3 h-8 w-8 text-slate-400" />
              <p className="font-medium text-slate-800">
                {source === "xml"
                  ? "Escolher arquivo XML"
                  : source === "pdf"
                    ? "Escolher PDF da DANFE"
                    : "Ou solte o arquivo aqui"}
              </p>
              <p className="mt-1 text-sm text-slate-500">XML, PDF ou imagem da nota fiscal</p>
            </button>
          )}

          {file ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <SourceIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{file.name}</p>
                <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB</p>
              </div>
            </div>
          ) : null}

          {previewUrl ? (
            <img src={previewUrl} alt="Prévia da nota" className="max-h-56 w-full rounded-xl object-contain ring-1 ring-slate-200" />
          ) : null}
        </div>
      ) : null}

      {step === 1 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="font-medium text-slate-800">Lendo a nota…</p>
          <p className="text-sm">Extraindo itens, códigos, quantidades e preços.</p>
        </div>
      ) : null}

      {step === 2 && parsed ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Emitente</p>
                <p className="font-semibold text-slate-900">{parsed.emitterName}</p>
                <p className="text-xs text-slate-500">
                  NF {parsed.number || "—"} · {formatNFeDate(parsed.issueDate)} · {parsed.items.length} item(ns)
                </p>
              </div>
              <Badge variant="secondary" className="border-0 bg-slate-100 text-slate-700">
                {parsed.source.toUpperCase()}
              </Badge>
            </div>
            {parsed.warnings.length ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{parsed.warnings.join(" ")}</span>
              </div>
            ) : null}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Cada item mostra a foto do produto. A busca usa o código de barras e você pode trocar a imagem.
              </p>
              <Button
                type="button"
                variant="outline"
                className="h-10 border-slate-200"
                onClick={() => void lookupRowImages(rows, true)}
              >
                <Search className="mr-2 h-4 w-4" />
                Buscar imagens pelos códigos
              </Button>
            </div>
          </div>

          <input
            ref={productGalleryRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="hidden"
            onChange={(e) => {
              void handleProductImageFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <input
            ref={productCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void handleProductImageFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label className="text-slate-700">Propriedade (estoque)</Label>
              <Select value={propertyId} onValueChange={setPropertyId}>
                <SelectTrigger className="h-12 border-slate-200 sm:h-11">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {properties.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-700">Ajuste extra no markup (%)</Label>
              <Input
                type="number"
                value={markupBoost}
                onChange={(e) => setMarkupBoost(e.target.value)}
                inputMode="decimal"
                className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-slate-800">Lançar estoque</p>
                <p className="text-xs text-slate-500">
                  Novos produtos entram com a qtd. da NF; itens já cadastrados somam no estoque
                </p>
              </div>
              <Switch checked={trackStock} onCheckedChange={setTrackStock} />
            </div>
          </div>

          <div className="space-y-3">
            {rows.map((row, index) => (
              <article
                key={`${row.lineNumber}-${row.sku}`}
                className={cn(
                  "rounded-2xl border bg-white p-3 shadow-sm sm:p-4",
                  row.include ? "border-slate-200" : "border-slate-100 opacity-70",
                )}
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Item {row.lineNumber}
                    </p>
                    <p className="truncate text-sm text-slate-500">Nome na nota: {row.name}</p>
                    {row.existingLabel ? (
                      <p className="mt-1 text-xs font-medium text-amber-700">{row.existingLabel}</p>
                    ) : null}
                    {row.existingId ? (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Ative para somar {row.quantity} no estoque do produto já cadastrado.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {row.existingId ? "Somar estoque" : "Incluir"}
                    </span>
                    <Switch
                      checked={row.include}
                      onCheckedChange={(v) => updateRow(index, { include: v })}
                    />
                  </div>
                </div>

                <div className="mb-3 flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
                    {row.imageUrl ? (
                      <img
                        src={row.imageUrl}
                        alt={row.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-300">
                        <Package className="h-8 w-8" />
                      </div>
                    )}
                    {row.imageStatus === "searching" ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                        <Loader2 className="h-5 w-5 animate-spin text-slate-700" />
                      </div>
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800">Foto do produto</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {imageStatusLabel(row.imageStatus, row.imageSource)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 border-slate-200 px-2.5 text-xs"
                        disabled={!productLookupCode(row.barcode, row.sku) || row.imageStatus === "searching"}
                        onClick={() => void lookupOneImage(index, row, lookupRunRef.current)}
                      >
                        <Search className="mr-1.5 h-3.5 w-3.5" />
                        Buscar pelo código
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 border-slate-200 px-2.5 text-xs"
                        onClick={() => openProductImagePicker(index, true)}
                      >
                        <Camera className="mr-1.5 h-3.5 w-3.5" />
                        Câmera
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 border-slate-200 px-2.5 text-xs"
                        onClick={() => openProductImagePicker(index, false)}
                      >
                        <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
                        Galeria
                      </Button>
                      {row.imageUrl ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 border-slate-200 px-2.5 text-xs text-slate-600"
                          onClick={() =>
                            updateRow(index, { imageUrl: null, imageStatus: "idle", imageSource: null })
                          }
                        >
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                          Remover
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="col-span-2 space-y-1.5">
                    <Label className="text-slate-600">Nome do produto</Label>
                    <Input
                      value={row.name}
                      onChange={(e) => updateRow(index, { name: e.target.value })}
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-600">SKU / código</Label>
                    <Input
                      value={row.sku}
                      onChange={(e) => updateRow(index, { sku: e.target.value })}
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-600">EAN / barras</Label>
                    <Input
                      value={row.barcode}
                      onChange={(e) => updateRow(index, { barcode: e.target.value })}
                      inputMode="numeric"
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="col-span-2 space-y-1.5 sm:col-span-1">
                    <Label className="text-slate-600">Categoria sugerida</Label>
                    <Select
                      value={row.categoryId}
                      onValueChange={(v) => updateRow(index, { categoryId: v })}
                    >
                      <SelectTrigger className="h-12 border-slate-200 sm:h-11">
                        <SelectValue placeholder="Categoria" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-slate-400">{row.categoryReason}</p>
                  </div>
                  <div className="col-span-2 space-y-1.5 sm:col-span-1">
                    <Label className="text-slate-600">Unidade</Label>
                    <Select value={row.unitId} onValueChange={(v) => updateRow(index, { unitId: v })}>
                      <SelectTrigger className="h-12 border-slate-200 sm:h-11">
                        <SelectValue placeholder={row.unit} />
                      </SelectTrigger>
                      <SelectContent>
                        {units.map((u) => (
                          <SelectItem key={u.id} value={String(u.id)}>
                            {u.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-600">Qtd. NF</Label>
                    <Input
                      type="number"
                      value={row.quantity}
                      onChange={(e) => updateRow(index, { quantity: Number(e.target.value) || 0 })}
                      inputMode="decimal"
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-600">Custo (NF)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={row.costPrice}
                      onChange={(e) => updateRow(index, { costPrice: Number(e.target.value) || 0 })}
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                  </div>
                  <div className="col-span-2 space-y-1.5 sm:col-span-1">
                    <Label className="text-slate-600">Preço de venda</Label>
                    <Input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={row.salePrice}
                      onChange={(e) => updateRow(index, { salePrice: Number(e.target.value) || 0 })}
                      className="h-12 border-slate-200 text-base sm:h-11 sm:text-sm"
                    />
                    <p className="text-[11px] text-slate-400">
                      Sugestão {formatBRL(row.suggestedSalePrice)}
                      {row.ncm ? ` · NCM ${row.ncm}` : ""}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mx-auto max-w-2xl py-8">
          {importing ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin" />
              Cadastrando produtos…
            </div>
          ) : (
            <>
              <div className="text-center">
                <div
                  className={cn(
                    "mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-white",
                    (importResult?.failed ?? 0) > 0 ? "bg-amber-600" : "bg-slate-900",
                  )}
                >
                  {(importResult?.failed ?? 0) > 0 ? (
                    <AlertTriangle className="h-7 w-7" />
                  ) : (
                    <Check className="h-7 w-7" />
                  )}
                </div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {(importResult?.failed ?? 0) > 0
                    ? "Importação concluída com falhas"
                    : "Importação concluída"}
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  {importResult?.created ?? 0} criado(s) · {importResult?.stockAdded ?? 0} estoque
                  somado(s) · {importResult?.skipped ?? 0} ignorado(s) ·{" "}
                  {importResult?.failed ?? 0} falha(s)
                </p>
              </div>

              {(importResult?.failures?.length ?? 0) > 0 ? (
                <div className="mt-6 space-y-3 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      Itens para corrigir manualmente
                    </p>
                    <Badge variant="secondary" className="bg-amber-50 text-amber-800">
                      {importResult?.failures.length} item(ns)
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    Anote SKU/EAN abaixo, ajuste no cadastro ou estoque e tente de novo só esses
                    itens se precisar.
                  </p>
                  <div className="max-h-[min(52vh,420px)] space-y-2 overflow-y-auto pr-1">
                    {importResult?.failures.map((f) => (
                      <article
                        key={`${f.lineNumber}-${f.sku}-${f.action}`}
                        className="rounded-xl border border-amber-200 bg-amber-50/60 p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700/80">
                              Item {f.lineNumber} ·{" "}
                              {f.action === "stock" ? "Somar estoque" : "Cadastro"}
                            </p>
                            <p className="mt-0.5 text-sm font-medium text-slate-900">{f.name}</p>
                            <p className="mt-1 text-xs text-slate-600">
                              SKU {f.sku || "—"}
                              {f.barcode ? ` · EAN ${f.barcode}` : ""}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className="shrink-0 border-amber-300 bg-white text-amber-800"
                          >
                            Falhou
                          </Badge>
                        </div>
                        <p className="mt-2 text-sm text-amber-950/90">{f.reason}</p>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </LateralSheet>
  );
}
