import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LateralSheet, LateralSheetSummary } from "@/components/registrations/LateralSheet";
import { QRCode } from "@/components/ui/qr-code";
import { Edit, Loader2, Printer, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

export interface InventoryActionItem {
  itemId: string;
  itemName: string;
  sku: string;
  category: string;
  currentStock: number;
  minStock: number;
  maxStock: number;
  unit: string;
  unitCost: number;
  propertyName: string;
  barcode?: string | null;
  notes?: string | null;
}

interface InventoryItemActionSheetProps {
  open: boolean;
  mode: "edit" | "qr" | "remove";
  item: InventoryActionItem | null;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  onRequestRemove?: () => void;
}

export function InventoryItemActionSheet({
  open,
  mode,
  item,
  onOpenChange,
  onSuccess,
  onRequestRemove,
}: InventoryItemActionSheetProps) {
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    sku: "",
    minStock: "",
    maxStock: "",
    unitCost: "",
    notes: "",
  });

  useEffect(() => {
    if (!item) return;
    setForm({
      name: item.itemName,
      sku: item.sku,
      minStock: String(item.minStock ?? 0),
      maxStock: String(item.maxStock ?? 0),
      unitCost: String(item.unitCost ?? 0),
      notes: item.notes ?? "",
    });
  }, [item]);

  const predictedStatus = (() => {
    const current = item?.currentStock ?? 0;
    const min = Number(form.minStock) || 0;
    const max = Number(form.maxStock) || 0;
    if (max > 0 && current > max) return "Excesso";
    if (current <= 0 || (min > 0 && current < min * 0.5)) return "Crítico";
    if (min > 0 && current < min) return "Baixo";
    return "Normal";
  })();

  const handleRemove = async () => {
    if (!item) return;
    setRemoving(true);
    try {
      const res = await api.deleteInventoryItem(Number(item.itemId));
      if (!res.success) {
        toast.error(res.error?.message ?? "Não foi possível remover o item.");
        return;
      }
      toast.success("Item removido do estoque desta propriedade.");
      onSuccess?.();
      onOpenChange(false);
    } finally {
      setRemoving(false);
    }
  };

  const handleSave = async () => {
    if (!item) return;
    setSaving(true);
    try {
      const res = await api.updateInventoryItem(Number(item.itemId), {
        name: form.name.trim() || item.itemName,
        sku: form.sku.trim() || null,
        minStock: Number(form.minStock) || 0,
        maxStock: form.maxStock ? Number(form.maxStock) : null,
        costPrice: Number(form.unitCost) || 0,
        notes: form.notes.trim() || null,
      });
      if (!res.success) {
        toast.error(res.error?.message ?? "Não foi possível salvar o item.");
        return;
      }
      toast.success("Item atualizado.");
      onSuccess?.();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const qrValue = item
    ? JSON.stringify({
        type: "unistays-inventory",
        id: item.itemId,
        sku: item.sku,
        name: item.itemName,
        property: item.propertyName,
      })
    : "";

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "qr" ? "Etiqueta do item" : mode === "remove" ? "Remover item do estoque" : "Editar item de estoque"}
      subtitle={item ? `${item.itemName} · ${item.propertyName}` : "Selecione um item"}
      badge="Estoque"
      badgeIcon={mode === "qr" ? QrCode : mode === "remove" ? Trash2 : Edit}
      maxWidthClass="sm:max-w-3xl"
      sidebar={
        <LateralSheetSummary
          rows={[
            { label: "SKU", value: item?.sku || "—" },
            { label: "Estoque", value: item ? `${item.currentStock} ${item.unit}` : "—", emphasis: true },
            { label: "Status previsto", value: predictedStatus },
          ]}
        />
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          {mode === "edit" && onRequestRemove ? (
            <Button
              variant="outline"
              className="h-11 rounded-xl border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              disabled={!item || saving}
              onClick={onRequestRemove}
            >
              <Trash2 className="mr-2 h-4 w-4" strokeWidth={1.5} />
              Remover
            </Button>
          ) : (
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => onOpenChange(false)}>
              {mode === "remove" ? "Cancelar" : "Fechar"}
            </Button>
          )}
          <div className="flex gap-2">
            {mode === "edit" ? (
              <>
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => onOpenChange(false)}>
                  Fechar
                </Button>
                <Button className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800" disabled={saving || !item} onClick={() => void handleSave()}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Salvar
                </Button>
              </>
            ) : mode === "remove" ? (
              <Button
                className="h-11 rounded-xl bg-rose-600 text-white hover:bg-rose-700"
                disabled={removing || !item}
                onClick={() => void handleRemove()}
              >
                {removing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" strokeWidth={1.5} />}
                Remover do estoque
              </Button>
            ) : (
              <Button className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800" onClick={() => window.print()}>
                <Printer className="mr-2 h-4 w-4" strokeWidth={1.5} />
                Imprimir
              </Button>
            )}
          </div>
        </div>
      }
    >
      {!item ? null : mode === "remove" ? (
        <div className="space-y-4 p-5">
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <p className="text-sm font-semibold text-rose-900">Este cadastro sai do estoque da propriedade.</p>
            <p className="mt-1 text-sm text-rose-800">
              O produto continua no catálogo e pode ser vinculado de novo depois. O saldo atual deixa de aparecer nesta lista.
            </p>
          </div>
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Item</p>
              <p className="font-semibold text-slate-900">{item.itemName}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Propriedade</p>
              <p className="font-semibold text-slate-900">{item.propertyName}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Saldo atual</p>
              <p className="font-semibold text-slate-900">{item.currentStock} {item.unit}</p>
            </div>
          </div>
          {item.currentStock > 0 ? (
            <p className="text-sm text-slate-600">
              Há {item.currentStock} {item.unit} neste cadastro. Remova só se o item foi lançado por engano nesta propriedade.
            </p>
          ) : null}
        </div>
      ) : mode === "qr" ? (
        <div className="flex flex-col items-center gap-4 p-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <QRCode value={qrValue} size={196} />
          </div>
          <div className="text-center">
            <p className="text-lg font-semibold text-slate-900">{item.itemName}</p>
            <p className="text-sm text-slate-500">SKU {item.sku || "—"}</p>
            <p className="text-sm text-slate-500">{item.propertyName}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Estoque atual</p>
              <p className="text-xl font-bold text-slate-900">{item.currentStock} {item.unit}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Mínimo</p>
              <p className="text-xl font-bold text-slate-900">{form.minStock || 0}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Situação</p>
              <p className="text-xl font-bold text-slate-900">{predictedStatus}</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Nome</Label>
              <Input className="h-11 rounded-xl" value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>SKU</Label>
              <Input className="h-11 rounded-xl" value={form.sku} onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Estoque mínimo</Label>
              <Input className="h-11 rounded-xl" type="number" value={form.minStock} onChange={(e) => setForm((prev) => ({ ...prev, minStock: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Estoque máximo</Label>
              <Input className="h-11 rounded-xl" type="number" value={form.maxStock} onChange={(e) => setForm((prev) => ({ ...prev, maxStock: e.target.value }))} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Custo unitário</Label>
              <Input className="h-11 rounded-xl" type="number" value={form.unitCost} onChange={(e) => setForm((prev) => ({ ...prev, unitCost: e.target.value }))} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Observações</Label>
              <Textarea className="rounded-xl" value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} />
            </div>
          </div>
        </div>
      )}
    </LateralSheet>
  );
}
