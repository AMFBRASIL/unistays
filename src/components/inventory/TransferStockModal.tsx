import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import {
  ArrowRightLeft,
  Building,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Package,
  Plus,
  Search,
  Truck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { api } from "@/lib/api";

interface TransferStockModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

interface PropertyOption {
  id: string;
  name: string;
  type?: string;
}

interface StockItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  availableStock: number;
  unit: string;
  productId: number | null;
}

interface TransferItem {
  itemId: string;
  quantity: number;
}

const steps = [
  { id: 1, title: "Origem", description: "De onde sai" },
  { id: 2, title: "Itens", description: "O que transferir" },
  { id: 3, title: "Destino", description: "Para onde vai" },
  { id: 4, title: "Confirmação", description: "Saldos previstos" },
];

function sameItem(a: StockItem, b: StockItem) {
  if (a.productId && b.productId && a.productId === b.productId) return true;
  if (a.sku && b.sku && a.sku.trim().toLowerCase() === b.sku.trim().toLowerCase()) return true;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

export function TransferStockModal({ open, onOpenChange, onSuccess }: TransferStockModalProps) {
  const [currentStep, setCurrentStep] = useState(1);
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [items, setItems] = useState<Array<StockItem & { propertyId: string }>>([]);
  const [originProperty, setOriginProperty] = useState("");
  const [destinationProperty, setDestinationProperty] = useState("");
  const [transferItems, setTransferItems] = useState<TransferItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [responsibleUser, setResponsibleUser] = useState("");
  const [protocolNumber, setProtocolNumber] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [propsRes, itemsRes] = await Promise.all([
        api.getProperties(),
        api.getInventoryItems({}),
      ]);
      const props = (propsRes?.data as { properties?: Array<{ id: number; name: string; type?: string }> })?.properties ?? [];
      setProperties(props.map((property) => ({ id: String(property.id), name: property.name, type: property.type })));
      const rawItems = ((itemsRes?.data as { items?: Array<Record<string, unknown>> })?.items ?? []);
      setItems(
        rawItems.map((item) => ({
          id: String(item.id),
          propertyId: String(item.propertyId),
          name: String(item.name ?? ""),
          sku: String(item.sku ?? ""),
          category: String(item.category ?? ""),
          availableStock: Number(item.currentStock ?? 0),
          unit: String(item.unit ?? "un"),
          productId: item.productId != null ? Number(item.productId) : null,
        })),
      );
    } catch {
      toast.error("Erro ao carregar estoque para transferência.");
      setProperties([]);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadData();
  }, [open, loadData]);

  const originPropertyData = properties.find((property) => property.id === originProperty);
  const destinationPropertyData = properties.find((property) => property.id === destinationProperty);
  const originItems = items.filter((item) => item.propertyId === originProperty && item.availableStock > 0);
  const destinationItems = items.filter((item) => item.propertyId === destinationProperty);

  const filteredItems = originItems.filter((item) => {
    const query = searchQuery.trim().toLowerCase();
    return !query || item.name.toLowerCase().includes(query) || item.sku.toLowerCase().includes(query);
  });

  const addItemToTransfer = (itemId: string) => {
    const existing = transferItems.find((item) => item.itemId === itemId);
    if (existing) {
      updateItemQuantity(itemId, existing.quantity + 1);
      return;
    }
    setTransferItems((current) => [...current, { itemId, quantity: 1 }]);
  };

  const updateItemQuantity = (itemId: string, quantity: number) => {
    const item = originItems.find((entry) => entry.id === itemId);
    if (!item) return;
    if (quantity <= 0) {
      setTransferItems((current) => current.filter((entry) => entry.itemId !== itemId));
      return;
    }
    setTransferItems((current) =>
      current.map((entry) =>
        entry.itemId === itemId ? { ...entry, quantity: Math.min(quantity, item.availableStock) } : entry,
      ),
    );
  };

  const getOriginItem = (itemId: string) => originItems.find((item) => item.id === itemId);
  const getDestinationMatch = (item: StockItem) => destinationItems.find((entry) => sameItem(item, entry));

  const totalUnits = transferItems.reduce((acc, item) => acc + item.quantity, 0);
  const progress = (currentStep / steps.length) * 100;

  const canProceed = () => {
    if (currentStep === 1) return originProperty !== "";
    if (currentStep === 2) return transferItems.length > 0 && transferItems.every((item) => {
      const origin = getOriginItem(item.itemId);
      return !!origin?.productId && item.quantity > 0 && item.quantity <= (origin?.availableStock ?? 0);
    });
    if (currentStep === 3) return destinationProperty !== "" && destinationProperty !== originProperty;
    return true;
  };

  const reset = () => {
    setCurrentStep(1);
    setIsSuccess(false);
    setOriginProperty("");
    setDestinationProperty("");
    setTransferItems([]);
    setSearchQuery("");
    setNotes("");
    setResponsibleUser("");
    setProtocolNumber("");
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const handleSubmit = async () => {
    if (!canProceed() || submitting) return;
    const missingProduct = transferItems.find((item) => !getOriginItem(item.itemId)?.productId);
    if (missingProduct) {
      toast.error("Há item sem produto do catálogo. Vincule o item antes de transferir.");
      return;
    }

    setSubmitting(true);
    const protocol = `TRF-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    try {
      for (const transfer of transferItems) {
        const origin = getOriginItem(transfer.itemId);
        if (!origin) throw new Error("Item de origem não encontrado.");

        const outRes = await api.createInventoryMovement({
          itemId: Number(origin.id),
          type: "transfer",
          quantity: transfer.quantity,
          reason: `Transferência ${protocol} para ${destinationPropertyData?.name ?? "destino"}`,
          notes: notes || null,
        });
        if (!outRes.success) {
          throw new Error((outRes.error as { message?: string })?.message || `Falha ao baixar ${origin.name} na origem.`);
        }

        let destination = getDestinationMatch(origin);
        if (!destination) {
          const created = await api.createInventoryItem({
            productId: origin.productId ?? undefined,
            propertyId: Number(destinationProperty),
            name: origin.name,
            sku: origin.sku || null,
            unit: origin.unit,
            currentStock: 0,
            minStock: 0,
            notes: `Criado automaticamente na transferência ${protocol}`,
          });
          if (!created.success || !created.data) {
            throw new Error(`Falha ao criar ${origin.name} no destino. A origem já foi baixada.`);
          }
          destination = {
            id: String((created.data as { id?: string | number }).id),
            name: origin.name,
            sku: origin.sku,
            category: origin.category,
            availableStock: 0,
            unit: origin.unit,
            productId: origin.productId,
          };
        }

        const inRes = await api.createInventoryMovement({
          itemId: Number(destination.id),
          type: "in",
          quantity: transfer.quantity,
          reason: `Recebimento ${protocol} de ${originPropertyData?.name ?? "origem"}`,
          notes: notes || null,
        });
        if (!inRes.success) {
          throw new Error((inRes.error as { message?: string })?.message || `Falha ao dar entrada de ${origin.name} no destino.`);
        }
      }

      setProtocolNumber(protocol);
      setIsSuccess(true);
      onSuccess?.();
      toast.success("Transferência concluída com sucesso.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao transferir estoque.");
      void loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const blockedItems = useMemo(
    () => transferItems.filter((item) => !getOriginItem(item.itemId)?.productId),
    [transferItems, originItems],
  );

  return (
    <LateralSheet
      open={open}
      onOpenChange={handleClose}
      title="Transferência entre propriedades"
      subtitle="Mova itens reais entre estoques e confira o saldo de origem e destino."
      badge="Estoque · transferência"
      badgeIcon={ArrowRightLeft}
      progress={isSuccess ? 100 : progress}
      headerMeta={isSuccess ? "Concluída" : `Etapa ${currentStep} de ${steps.length}`}
      maxWidthClass="sm:max-w-6xl"
      sidebar={
        <div className="flex h-full flex-col">
          <LateralSheetStepNav
            steps={steps}
            currentIndex={isSuccess ? steps.length : currentStep - 1}
            onStepClick={(index) => {
              if (index + 1 < currentStep) setCurrentStep(index + 1);
            }}
          />
          <div className="mt-auto">
            <LateralSheetSummary
              rows={[
                { label: "Origem", value: originPropertyData?.name || "—" },
                { label: "Destino", value: destinationPropertyData?.name || "—" },
                { label: "Itens", value: transferItems.length },
                { label: "Unidades", value: totalUnits, emphasis: true },
              ]}
            />
          </div>
        </div>
      }
      mobileNav={
        <div className="flex gap-2 px-3 py-2">
          {steps.map((step) => (
            <span
              key={step.id}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                currentStep === step.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500",
              )}
            >
              {step.title}
            </span>
          ))}
        </div>
      }
      footer={
        isSuccess ? (
          <div className="flex justify-end">
            <Button className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800" onClick={() => handleClose(false)}>
              Concluir
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => handleClose(false)}>
              Cancelar
            </Button>
            <div className="flex gap-2">
              {currentStep > 1 && (
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => setCurrentStep((step) => step - 1)}>
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Voltar
                </Button>
              )}
              <Button
                className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800"
                disabled={!canProceed() || submitting || loading}
                onClick={() => {
                  if (currentStep < steps.length) setCurrentStep((step) => step + 1);
                  else void handleSubmit();
                }}
              >
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {currentStep === steps.length ? "Confirmar transferência" : "Continuar"}
                {currentStep < steps.length ? <ChevronRight className="ml-1 h-4 w-4" /> : null}
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className="space-y-4 p-4 sm:p-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            Carregando estoque...
          </div>
        ) : isSuccess ? (
          <div className="space-y-5 py-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-xl font-semibold text-slate-900">Transferência concluída</h3>
              <p className="mt-1 text-sm text-slate-500">Origem baixada e destino atualizado com o mesmo protocolo.</p>
            </div>
            <p className="font-mono text-lg font-semibold text-slate-800">{protocolNumber}</p>
          </div>
        ) : (
          <>
            {currentStep === 1 && (
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Propriedade de origem</h3>
                  <p className="text-sm text-slate-500">Escolha de onde o estoque vai sair.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {properties.map((property) => {
                    const stockCount = items.filter((item) => item.propertyId === property.id && item.availableStock > 0).length;
                    const selected = originProperty === property.id;
                    return (
                      <button
                        key={property.id}
                        type="button"
                        onClick={() => {
                          setOriginProperty(property.id);
                          setTransferItems([]);
                          if (destinationProperty === property.id) setDestinationProperty("");
                        }}
                        className={cn(
                          "rounded-2xl border p-4 text-left",
                          selected ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white",
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                            <Building className="h-4 w-4" strokeWidth={1.5} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-900">{property.name}</p>
                            <p className="text-xs text-slate-500">{stockCount} itens com saldo</p>
                          </div>
                          {selected ? <Check className="h-4 w-4 text-slate-900" /> : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Itens de {originPropertyData?.name}</h3>
                  <p className="text-sm text-slate-500">A quantidade fica limitada ao saldo disponível.</p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={1.5} />
                  <Input
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Buscar por nome ou SKU"
                    className="h-11 rounded-xl pl-9"
                  />
                </div>
                {filteredItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-slate-500">
                    Nenhum item com saldo nesta propriedade.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredItems.map((item) => {
                      const selected = transferItems.find((entry) => entry.itemId === item.id);
                      const quantity = selected?.quantity ?? 0;
                      return (
                        <div key={item.id} className={cn("rounded-2xl border p-4", quantity > 0 ? "border-slate-900 bg-slate-50" : "border-slate-200")}>
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
                              <Package className="h-4 w-4" strokeWidth={1.5} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-slate-900">{item.name}</p>
                              <p className="text-xs text-slate-500">SKU {item.sku || "—"} · Saldo {item.availableStock} {item.unit}</p>
                              {!item.productId ? (
                                <p className="mt-1 text-xs text-rose-600">Sem vínculo com o catálogo. Este item não pode ser transferido.</p>
                              ) : null}
                            </div>
                            {quantity === 0 ? (
                              <Button variant="outline" className="rounded-xl" disabled={!item.productId} onClick={() => addItemToTransfer(item.id)}>
                                Adicionar
                              </Button>
                            ) : (
                              <div className="flex items-center gap-2">
                                <Button variant="outline" size="icon" className="h-9 w-9 rounded-xl" onClick={() => updateItemQuantity(item.id, quantity - 1)}>
                                  <Minus className="h-4 w-4" />
                                </Button>
                                <Input
                                  type="number"
                                  min={1}
                                  max={item.availableStock}
                                  value={quantity}
                                  onChange={(event) => updateItemQuantity(item.id, Number(event.target.value) || 0)}
                                  className="h-9 w-16 rounded-xl text-center"
                                />
                                <Button variant="outline" size="icon" className="h-9 w-9 rounded-xl" onClick={() => updateItemQuantity(item.id, quantity + 1)}>
                                  <Plus className="h-4 w-4" />
                                </Button>
                              </div>
                            )}
                          </div>
                          {quantity > 0 ? (
                            <p className="mt-2 text-xs text-slate-500">
                              Origem ficará com {item.availableStock - quantity} {item.unit}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
                {blockedItems.length > 0 ? (
                  <p className="text-sm text-rose-600">Remova os itens sem produto do catálogo para continuar.</p>
                ) : null}
              </div>
            )}

            {currentStep === 3 && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-slate-900">Propriedade de destino</h3>
                  <p className="text-sm text-slate-500">Se o item não existir no destino, ele será criado automaticamente.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {properties.filter((property) => property.id !== originProperty).map((property) => {
                    const selected = destinationProperty === property.id;
                    return (
                      <button
                        key={property.id}
                        type="button"
                        onClick={() => setDestinationProperty(property.id)}
                        className={cn(
                          "rounded-2xl border p-4 text-left",
                          selected ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white",
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
                            <Truck className="h-4 w-4" strokeWidth={1.5} />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{property.name}</p>
                            <p className="text-xs text-slate-500">{items.filter((item) => item.propertyId === property.id).length} itens cadastrados</p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-2">
                  <Label>Observações</Label>
                  <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Motivo da transferência" rows={3} />
                </div>
                <div className="space-y-2">
                  <Label>Responsável</Label>
                  <Input value={responsibleUser} onChange={(event) => setResponsibleUser(event.target.value)} placeholder="Nome do responsável" className="h-11 rounded-xl" />
                </div>
              </div>
            )}

            {currentStep === 4 && (
              <div className="space-y-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Conferir saldos previstos</h3>
                  <p className="text-sm text-slate-500">
                    {originPropertyData?.name} → {destinationPropertyData?.name}
                  </p>
                </div>
                {transferItems.map((transfer) => {
                  const origin = getOriginItem(transfer.itemId);
                  if (!origin) return null;
                  const destination = getDestinationMatch(origin);
                  const destCurrent = destination?.availableStock ?? 0;
                  return (
                    <div key={transfer.itemId} className="rounded-2xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{origin.name}</p>
                          <p className="text-xs text-slate-500">{transfer.quantity} {origin.unit}</p>
                        </div>
                        {!destination ? <Badge variant="outline" className="rounded-full">Será criado no destino</Badge> : null}
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                          Origem: {origin.availableStock} → <span className="font-semibold">{origin.availableStock - transfer.quantity}</span>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                          Destino: {destCurrent} → <span className="font-semibold">{destCurrent + transfer.quantity}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </LateralSheet>
  );
}
