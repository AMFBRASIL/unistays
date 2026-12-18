import { useState, useEffect, useCallback, useMemo } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CreditCard,
  Banknote,
  QrCode,
  Landmark,
  Receipt,
  Wallet,
  Search,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  ChevronRight,
  LayoutList,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PaymentMethodModal } from "./PaymentMethodModal";
import { api } from "@/lib/api";
import { toast } from "sonner";

interface PaymentMethodsListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ApiPaymentMethod {
  id: number;
  uuid?: string;
  name: string;
  code?: string | null;
  type: string;
  fee?: number;
  feeType?: string;
  maxInstallments?: number;
  daysToReceive?: number;
  minValue?: number | null;
  maxValue?: number | null;
  isActive?: boolean;
  source?: "gateway" | "manual";
  integrationProvider?: string | null;
  integrationName?: string | null;
  paymentIntegrationId?: number | null;
  [key: string]: unknown;
}

const typeConfig: Record<string, { icon: typeof CreditCard; label: string }> = {
  credit: { icon: CreditCard, label: "Cartão de Crédito" },
  credit_card: { icon: CreditCard, label: "Cartão de Crédito" },
  debit: { icon: CreditCard, label: "Cartão de Débito" },
  debit_card: { icon: CreditCard, label: "Cartão de Débito" },
  pix: { icon: QrCode, label: "PIX" },
  cash: { icon: Banknote, label: "Dinheiro" },
  transfer: { icon: Landmark, label: "Transferência" },
  bank_transfer: { icon: Landmark, label: "Transferência" },
  invoice: { icon: Receipt, label: "Faturado" },
  voucher: { icon: Wallet, label: "Voucher" },
  check: { icon: Receipt, label: "Cheque" },
};

const TYPE_FILTERS = [
  { id: "all", label: "Todos", icon: LayoutList },
  { id: "credit", label: "Crédito", icon: CreditCard },
  { id: "debit", label: "Débito", icon: CreditCard },
  { id: "pix", label: "PIX", icon: QrCode },
  { id: "cash", label: "Dinheiro", icon: Banknote },
  { id: "transfer", label: "Transferência", icon: Landmark },
  { id: "invoice", label: "Faturado", icon: Receipt },
  { id: "voucher", label: "Voucher", icon: Wallet },
];

const HEADER_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.06'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

export function PaymentMethodsListModal({ open, onOpenChange }: PaymentMethodsListModalProps) {
  const [methods, setMethods] = useState<ApiPaymentMethod[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [methodToEdit, setMethodToEdit] = useState<ApiPaymentMethod | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchMethods = useCallback(async () => {
    setLoading(true);
    const res = await api.getPaymentMethods(true);
    setLoading(false);
    if (res.success && res.data?.paymentMethods) {
      setMethods(res.data.paymentMethods as ApiPaymentMethod[]);
    } else {
      setMethods([]);
    }
  }, []);

  useEffect(() => {
    if (open) fetchMethods();
  }, [open, fetchMethods]);

  const filtered = useMemo(() => {
    return methods.filter((method) => {
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (method.name || "").toLowerCase().includes(q) ||
        (method.code || "").toLowerCase().includes(q);
      const matchesType =
        typeFilter === "all" ||
        method.type === typeFilter ||
        (typeFilter === "credit" && method.type === "credit_card") ||
        (typeFilter === "debit" && method.type === "debit_card") ||
        (typeFilter === "transfer" && method.type === "bank_transfer");
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && method.isActive) ||
        (statusFilter === "inactive" && !method.isActive);
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [methods, searchTerm, typeFilter, statusFilter]);

  const stats = useMemo(
    () => ({
      total: methods.length,
      active: methods.filter((m) => m.isActive).length,
      inactive: methods.filter((m) => !m.isActive).length,
    }),
    [methods]
  );

  const countsByType = useMemo(() => {
    const map: Record<string, number> = { all: methods.length };
    for (const m of methods) {
      const key =
        m.type === "credit_card"
          ? "credit"
          : m.type === "debit_card"
            ? "debit"
            : m.type === "bank_transfer"
              ? "transfer"
              : m.type;
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [methods]);

  const openCreate = () => {
    setMethodToEdit(null);
    setFormOpen(true);
  };

  const openEdit = (method: ApiPaymentMethod) => {
    setMethodToEdit(method);
    setFormOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (deleteId == null) return;
    setDeleting(true);
    const res = await api.deletePaymentMethod(deleteId);
    setDeleting(false);
    setDeleteId(null);
    if (res.success) {
      toast.success("Forma de pagamento excluída.");
      fetchMethods();
    } else {
      toast.error(res.error?.message ?? "Erro ao excluir.");
    }
  };

  const getTypeInfo = (typeKey: string) => typeConfig[typeKey] ?? typeConfig.credit;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden border-l border-slate-200 bg-white [&>button]:hidden"
        >
          <SheetTitle className="sr-only">Formas de Pagamento</SheetTitle>
          <SheetDescription className="sr-only">Gerencie os métodos de pagamento aceitos</SheetDescription>

          <div
            className="relative shrink-0 px-6 py-5 text-white"
            style={{
              backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.97) 0%, rgba(30,41,59,.95) 50%, rgba(12,74,110,.92) 100%), ${HEADER_PATTERN}`,
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-sky-100 ring-1 ring-white/15">
                  <CreditCard className="h-3 w-3" />
                  Cadastros
                </span>
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Formas de Pagamento</h2>
                <p className="text-sm text-sky-200/90">
                  Métodos aceitos no PDV, reservas e faturamento
                </p>
              </div>
              <div className="flex shrink-0 items-start gap-3">
                <div className="hidden text-right text-xs text-slate-300 sm:block">
                  <p className="font-medium">
                    {stats.total} total · {stats.active} ativas
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-white/80 hover:bg-white/10 hover:text-white"
                  onClick={() => onOpenChange(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: stats.total ? `${Math.min(100, (stats.active / Math.max(1, stats.total)) * 100)}%` : "10%" }}
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-[260px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 md:flex">
              <div className="flex-1 space-y-1 p-4">
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Tipos
                </p>
                {TYPE_FILTERS.map((t) => {
                  const Icon = t.icon;
                  const cur = typeFilter === t.id;
                  const count = countsByType[t.id] ?? 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTypeFilter(t.id)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition",
                        cur ? "bg-sky-50 ring-1 ring-sky-200" : "hover:bg-slate-100"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                          cur ? "bg-sky-600 text-white" : "bg-slate-200 text-slate-500"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm font-medium", cur ? "text-sky-900" : "text-slate-700")}>
                          {t.label}
                        </span>
                      </span>
                      <span className={cn("text-xs tabular-nums", cur ? "text-sky-700" : "text-slate-400")}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="m-4 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
                <p className="mb-3 font-semibold uppercase tracking-wider text-slate-400">Resumo</p>
                <div className="space-y-2.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Total</span>
                    <span className="font-medium text-slate-800">{stats.total}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Ativas</span>
                    <span className="font-semibold text-sky-600">{stats.active}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-slate-500">Inativas</span>
                    <span className="font-medium text-slate-800">{stats.inactive}</span>
                  </div>
                </div>
              </div>
            </aside>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 space-y-3 border-b border-slate-200 px-6 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      placeholder="Buscar por nome ou código..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="h-10 border-slate-200 pl-10"
                    />
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-10 w-full border-slate-200 sm:w-[160px]">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="active">Ativos</SelectItem>
                      <SelectItem value="inactive">Inativos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {loading ? (
                  <div className="flex h-40 items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Carregando...
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
                    <CreditCard className="mx-auto mb-3 h-8 w-8 text-slate-300" />
                    <p className="text-sm font-medium text-slate-700">Nenhuma forma encontrada</p>
                    <p className="mt-1 text-xs text-slate-500">Cadastre a primeira ou ajuste os filtros.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filtered.map((method) => {
                      const config = getTypeInfo(method.type);
                      const TypeIcon = config.icon;
                      return (
                        <div
                          key={method.id}
                          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm transition hover:border-sky-200"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                            <TypeIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-semibold text-slate-900">{method.name}</p>
                              {method.isActive ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" /> Ativo
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                                  <XCircle className="h-3 w-3" /> Inativo
                                </span>
                              )}
                              {method.source === "gateway" || method.paymentIntegrationId ? (
                                <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                                  via {method.integrationName || method.integrationProvider || "integração"}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                                  manual
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                              <span>{config.label}</span>
                              <span className="font-mono">{method.code ?? "—"}</span>
                              <span>Taxa {method.fee ?? 0}%</span>
                              <span>{method.maxInstallments ?? 1}x</span>
                              <span>{method.daysToReceive ?? 0}d p/ receber</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-500"
                              onClick={() => openEdit(method)}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-500"
                              onClick={() => setDeleteId(method.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
                <Button
                  variant="outline"
                  className="border-slate-200 text-slate-700"
                  onClick={() => onOpenChange(false)}
                >
                  Fechar
                </Button>
                <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={openCreate}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  Nova Forma
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <PaymentMethodModal
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setMethodToEdit(null);
        }}
        initialData={methodToEdit ?? undefined}
        onSuccess={fetchMethods}
      />

      <AlertDialog open={deleteId != null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir forma de pagamento?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
