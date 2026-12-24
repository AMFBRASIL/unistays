import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LateralSheet,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import {
  CheckCircle2,
  Loader2,
  PackagePlus,
  AlertCircle,
  ScanSearch,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  buildImportRows,
  countRowsByRegistration,
} from "@/lib/nfeItemMatcher";
import type {
  CatalogProductOption,
  ImportRowAction,
  InventoryItemOption,
  NFeImportRow,
  ParsedNFe,
  RegistrationStatus,
} from "@/types/nfeImport";

interface ImportNFeMappingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parsed: ParsedNFe;
  onSuccess?: () => void;
}

const registrationStyles: Record<RegistrationStatus, string> = {
  registered: "border-emerald-200 bg-emerald-50 text-emerald-700",
  divergent: "border-amber-200 bg-amber-50 text-amber-700",
  missing: "border-rose-200 bg-rose-50 text-rose-700",
};

const registrationLabels: Record<RegistrationStatus, string> = {
  registered: "Cadastrado",
  divergent: "Divergente",
  missing: "Não cadastrado",
};

type ConferenceFilter = "all" | RegistrationStatus | "ignored";

export function ImportNFeMappingModal({
  open,
  onOpenChange,
  parsed,
  onSuccess,
}: ImportNFeMappingModalProps) {
  const [rows, setRows] = useState<NFeImportRow[]>([]);
  const [inventory, setInventory] = useState<InventoryItemOption[]>([]);
  const [products, setProducts] = useState<CatalogProductOption[]>([]);
  const [properties, setProperties] = useState<Array<{ id: number; name: string }>>([]);
  const [propertyId, setPropertyId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState<ConferenceFilter>("all");
  const [search, setSearch] = useState("");
  const [confirmPending, setConfirmPending] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, propsRes, productsRes] = await Promise.all([
        api.getInventoryItems({}),
        api.getProperties(),
        api.getProducts(),
      ]);

      const itemsRaw =
        itemsRes.success && itemsRes.data
          ? ((itemsRes.data as { items?: Array<Record<string, unknown>> }).items ?? [])
          : [];

      const inventoryOptions: InventoryItemOption[] = itemsRaw.map((item) => ({
        id: Number(item.id),
        name: String(item.name ?? ""),
        sku: (item.sku as string | null | undefined) ?? null,
        barcode: (item.barcode as string | null | undefined) ?? null,
        unit: String(item.unit ?? "UN"),
        propertyId: Number(item.propertyId),
        propertyName: item.propertyName ? String(item.propertyName) : undefined,
        currentStock: Number(item.currentStock ?? 0),
        productId: item.productId != null ? Number(item.productId) : null,
      }));

      const propsRaw =
        propsRes.success && propsRes.data
          ? ((propsRes.data as { properties?: Array<{ id: number; name: string }> }).properties ?? [])
          : [];

      const productsRaw =
        (productsRes?.data as { products?: unknown[] })?.products ?? productsRes?.data ?? [];
      const productOptions: CatalogProductOption[] = (Array.isArray(productsRaw) ? productsRaw : []).map(
        (raw) => {
          const product = raw as Record<string, unknown>;
          return {
            id: Number(product.id),
            name: String(product.name ?? ""),
            code: (product.code as string | null | undefined) ?? (product.sku as string | null | undefined) ?? null,
            barcode: (product.barcode as string | null | undefined) ?? null,
            unit:
              typeof product.unit === "string"
                ? product.unit
                : ((product.unit as { abbreviation?: string; symbol?: string } | null)?.abbreviation
                  ?? (product.unit as { abbreviation?: string; symbol?: string } | null)?.symbol
                  ?? (product.unitAbbreviation as string | null | undefined)
                  ?? null),
          };
        },
      );

      setInventory(inventoryOptions);
      setProducts(productOptions);
      setProperties(propsRaw);
      const initialProperty = propsRaw[0] ? String(propsRaw[0].id) : "";
      setPropertyId(initialProperty);
      const scopedInventory = initialProperty
        ? inventoryOptions.filter((item) => item.propertyId === Number(initialProperty))
        : inventoryOptions;
      setRows(buildImportRows(parsed, scopedInventory, productOptions));
    } catch {
      toast.error("Não foi possível conferir os itens da nota com o cadastro.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [parsed]);

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  const rematchForProperty = (nextPropertyId: string) => {
    setPropertyId(nextPropertyId);
    const scoped = nextPropertyId
      ? inventory.filter((item) => item.propertyId === Number(nextPropertyId))
      : inventory;
    setRows(buildImportRows(parsed, scoped, products));
  };

  const registrationStats = useMemo(() => countRowsByRegistration(rows), [rows]);
  const ignoredCount = rows.filter((row) => row.action === "skip" || !row.include).length;
  const selectedCount = rows.filter((row) => row.include && row.action !== "skip").length;

  const inventoryForProperty = useMemo(() => {
    const pid = Number(propertyId);
    if (!pid) return inventory;
    return inventory.filter((item) => item.propertyId === pid);
  }, [inventory, propertyId]);

  const visibleRows = useMemo(() => {
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const query = search.trim().toLowerCase();
        const matchesSearch =
          !query ||
          row.nfeItem.description.toLowerCase().includes(query) ||
          row.nfeItem.code.toLowerCase().includes(query) ||
          (row.nfeItem.ean ?? "").toLowerCase().includes(query);
        if (!matchesSearch) return false;
        if (filter === "all") return true;
        if (filter === "ignored") return row.action === "skip" || !row.include;
        return row.registrationStatus === filter;
      });
  }, [rows, filter, search]);

  const updateRow = (index: number, patch: Partial<NFeImportRow>) => {
    setConfirmPending(false);
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  };

  const handleActionChange = (index: number, action: ImportRowAction) => {
    updateRow(index, {
      action,
      include: action !== "skip",
      inventoryItemId: action === "link" ? rows[index].inventoryItemId : action === "create" ? null : rows[index].inventoryItemId,
    });
  };

  const handleInventoryChange = (index: number, value: string) => {
    if (value === "create") {
      updateRow(index, { action: "create", inventoryItemId: null, matchConfidence: "none", matchLabel: "Será criado no estoque", include: true });
      return;
    }
    if (value === "skip") {
      updateRow(index, { action: "skip", inventoryItemId: null, include: false });
      return;
    }
    updateRow(index, {
      action: "link",
      inventoryItemId: Number(value),
      matchConfidence: "exact",
      matchLabel: "Vinculado manualmente",
      include: true,
    });
  };

  const applyBulk = (mode: "ignore-missing" | "import-registered" | "ignore-all" | "include-all") => {
    setConfirmPending(false);
    setRows((current) =>
      current.map((row) => {
        if (mode === "ignore-missing" && row.registrationStatus === "missing") {
          return { ...row, action: "skip", include: false };
        }
        if (mode === "import-registered" && row.registrationStatus !== "missing") {
          return { ...row, action: row.inventoryItemId ? "link" : "create", include: true };
        }
        if (mode === "ignore-all") return { ...row, action: "skip", include: false };
        if (mode === "include-all") {
          return { ...row, action: row.inventoryItemId ? "link" : "create", include: true };
        }
        return row;
      }),
    );
  };

  const handleImport = async () => {
    const pid = Number(propertyId);
    if (!pid) {
      toast.error("Selecione a propriedade de destino.");
      return;
    }

    const toImport = rows.filter((row) => row.include && row.action !== "skip");
    if (toImport.length === 0) {
      toast.error("Selecione ao menos um item para importar.");
      return;
    }

    const pendingReview = toImport.filter((row) => row.registrationStatus !== "registered");
    if (pendingReview.length > 0 && !confirmPending) {
      setConfirmPending(true);
      toast.message(`${pendingReview.length} item(ns) ainda estão divergentes ou sem cadastro. Confirme a importação para continuar.`);
      return;
    }

    setImporting(true);
    setConfirmPending(false);
    try {
      const reference = `NF-e ${parsed.number ?? parsed.accessKey?.slice(-8) ?? ""}`.trim();
      let created = 0;
      let linked = 0;

      for (const row of toImport) {
        let itemId = row.inventoryItemId;

        if (row.action === "create" || !itemId) {
          const createRes = await api.createInventoryItem({
            productId: row.productId ?? undefined,
            propertyId: pid,
            name: row.nfeItem.description,
            sku: row.nfeItem.code || null,
            barcode: row.nfeItem.ean && row.nfeItem.ean !== "SEM GTIN" ? row.nfeItem.ean : null,
            unit: row.nfeItem.unit || "UN",
            currentStock: 0,
            minStock: 0,
            costPrice: row.nfeItem.unitPrice,
            notes: `Importado via NF-e${parsed.number ? ` nº ${parsed.number}` : ""}`,
          });

          if (!createRes.success || !createRes.data) {
            throw new Error(`Falha ao criar item: ${row.nfeItem.description}`);
          }

          itemId = Number((createRes.data as { id?: string | number }).id);
          created += 1;
        } else {
          linked += 1;
        }

        if (!itemId) continue;

        const moveRes = await api.createInventoryMovement({
          itemId,
          type: "in",
          quantity: row.nfeItem.quantity,
          unitCost: row.nfeItem.unitPrice,
          reason: "Entrada via importação NF-e",
          reference,
          notes: `${row.nfeItem.description} (${row.nfeItem.code})`,
        });

        if (!moveRes.success) {
          throw new Error(`Falha ao dar entrada: ${row.nfeItem.description}`);
        }
      }

      toast.success(
        `Importação concluída: ${linked} vinculado(s), ${created} criado(s), ${ignoredCount} ignorado(s).`,
      );
      onSuccess?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao importar itens.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Conferência da nota fiscal"
      subtitle="Compare os itens da NF-e/XML com o cadastro e o estoque antes de dar entrada."
      badge="Estoque · conferência"
      badgeIcon={ScanSearch}
      maxWidthClass="sm:max-w-6xl"
      sidebar={
        <div className="flex h-full flex-col">
          <div className="space-y-2 p-4">
            {(
              [
                ["all", "Todos", rows.length],
                ["registered", "Cadastrados", registrationStats.registered],
                ["divergent", "Divergentes", registrationStats.divergent],
                ["missing", "Não cadastrados", registrationStats.missing],
                ["ignored", "Ignorados", ignoredCount],
              ] as Array<[ConferenceFilter, string, number]>
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm",
                  filter === id ? "bg-white shadow-sm ring-1 ring-slate-200" : "hover:bg-white/80",
                )}
              >
                <span>{label}</span>
                <span className="font-semibold text-slate-700">{count}</span>
              </button>
            ))}
          </div>
          <div className="mt-auto">
            <LateralSheetSummary
              rows={[
                { label: "Nota", value: parsed.number || "—" },
                { label: "Itens", value: parsed.items.length },
                { label: "Selecionados", value: selectedCount, emphasis: true },
                { label: "Ignorados", value: ignoredCount },
              ]}
            />
          </div>
        </div>
      }
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
            Itens ignorados não entram no estoque.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void handleImport()}
              disabled={importing || loading || selectedCount === 0}
              className="h-11 gap-2 rounded-xl bg-slate-900 hover:bg-slate-800"
            >
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />}
              {confirmPending ? `Confirmar ${selectedCount} item(ns)` : `Importar ${selectedCount} item(ns)`}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { label: "Cadastrados", value: registrationStats.registered, tone: "text-emerald-700" },
            { label: "Divergentes", value: registrationStats.divergent, tone: "text-amber-700" },
            { label: "Não cadastrados", value: registrationStats.missing, tone: "text-rose-700" },
            { label: "Ignorados", value: ignoredCount, tone: "text-slate-700" },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">{card.label}</p>
              <p className={cn("mt-1 text-2xl font-bold", card.tone)}>{card.value}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Propriedade de destino</p>
            <Select value={propertyId} onValueChange={rematchForProperty}>
              <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-white">
                <SelectValue placeholder="Selecione a propriedade" />
              </SelectTrigger>
              <SelectContent>
                {properties.map((property) => (
                  <SelectItem key={property.id} value={String(property.id)}>
                    {property.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10 rounded-xl" onClick={() => applyBulk("ignore-missing")}>
              Ignorar não cadastrados
            </Button>
            <Button variant="outline" className="h-10 rounded-xl" onClick={() => applyBulk("import-registered")}>
              Importar cadastrados
            </Button>
          </div>
        </div>

        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar item da nota por nome, código ou EAN"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none ring-offset-white focus:ring-2 focus:ring-slate-300"
        />

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
          </div>
        ) : (
          <div className="space-y-2">
            {visibleRows.map(({ row, index }) => (
              <article key={`${row.nfeItem.lineNumber}-${row.nfeItem.code}`} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start gap-3">
                  <Checkbox
                    checked={row.include && row.action !== "skip"}
                    onCheckedChange={(checked) =>
                      updateRow(index, {
                        include: checked === true,
                        action: checked === true ? (row.inventoryItemId ? "link" : "create") : "skip",
                      })
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{row.nfeItem.description}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Cód: {row.nfeItem.code || "—"}
                          {row.nfeItem.ean ? ` · EAN ${row.nfeItem.ean}` : ""}
                          {row.nfeItem.ncm ? ` · NCM ${row.nfeItem.ncm}` : ""}
                        </p>
                      </div>
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", registrationStyles[row.registrationStatus])}>
                        {registrationLabels[row.registrationStatus]}
                      </span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500">Na nota</p>
                        <p className="text-sm font-medium text-slate-800">
                          {row.nfeItem.quantity} {row.nfeItem.unit}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500">Cadastro</p>
                        <p className="text-sm font-medium text-slate-800">{row.catalogName || row.registrationLabel}</p>
                        {row.catalogName ? <p className="text-xs text-slate-500">{row.registrationLabel}</p> : null}
                      </div>
                      <div className="rounded-xl bg-slate-50 px-3 py-2">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500">Estoque</p>
                        <p className="text-sm font-medium text-slate-800">{row.matchLabel}</p>
                      </div>
                    </div>

                    {row.divergences.length > 0 ? (
                      <ul className="space-y-1 text-xs text-amber-700">
                        {row.divergences.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}

                    <div className="grid gap-2 sm:grid-cols-2">
                      <Select
                        value={
                          row.action === "create"
                            ? "create"
                            : row.action === "skip"
                              ? "skip"
                              : row.inventoryItemId
                                ? String(row.inventoryItemId)
                                : "create"
                        }
                        onValueChange={(value) => handleInventoryChange(index, value)}
                      >
                        <SelectTrigger className="h-10 rounded-xl">
                          <SelectValue placeholder="Selecionar item" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="create">
                            <span className="flex items-center gap-2">
                              <PackagePlus className="h-4 w-4" strokeWidth={1.5} />
                              Criar no estoque
                            </span>
                          </SelectItem>
                          <SelectItem value="skip">Ignorar item</SelectItem>
                          {inventoryForProperty.map((item) => (
                            <SelectItem key={item.id} value={String(item.id)}>
                              {item.name}
                              {item.sku ? ` (${item.sku})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={row.action}
                        onValueChange={(value) => handleActionChange(index, value as ImportRowAction)}
                      >
                        <SelectTrigger className="h-10 rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="link">Vincular existente</SelectItem>
                          <SelectItem value="create">Criar e dar entrada</SelectItem>
                          <SelectItem value="skip">Ignorar</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </LateralSheet>
  );
}
