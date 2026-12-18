import { useCallback, useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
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
  Zap,
  X,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  Shield,
  Landmark,
  CreditCard,
  Wallet,
  Check,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  PaymentIntegrationFormLateral,
  type PaymentIntegrationRow,
  type PaymentProviderCode,
} from "./PaymentIntegrationFormLateral";

interface PaymentIntegrationsListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const METHOD_LABELS: Record<string, string> = {
  pix: "PIX",
  credit: "Crédito",
  debit: "Débito",
  boleto: "Boleto",
  cash: "Dinheiro",
  transfer: "Transferência",
  check: "Cheque",
  invoice: "Faturado",
  voucher: "Voucher",
};

const CATALOG: {
  code: PaymentProviderCode;
  label: string;
  desc: string;
  ready: boolean;
  methods: string[];
  icon: typeof Zap;
}[] = [
  {
    code: "efi",
    label: "Efí Pay",
    desc: "Ative e escolha PIX/Boleto — passam a valer no sistema inteiro.",
    ready: true,
    methods: ["pix", "boleto"],
    icon: Zap,
  },
  {
    code: "custom",
    label: "Personalizada",
    desc: "Escolha os meios e preencha dados manuais (PIX estático, conta, instruções).",
    ready: true,
    methods: ["pix", "credit", "debit", "boleto", "cash", "transfer"],
    icon: Wallet,
  },
  {
    code: "cielo",
    label: "Cielo",
    desc: "Cartões, PIX e boleto — cadastro disponível; motor em breve.",
    ready: false,
    methods: ["credit", "debit", "pix", "boleto"],
    icon: CreditCard,
  },
  {
    code: "mercadopago",
    label: "Mercado Pago",
    desc: "PIX e cartões — em breve.",
    ready: false,
    methods: ["pix", "credit", "debit"],
    icon: Wallet,
  },
  {
    code: "stripe",
    label: "Stripe",
    desc: "Cartões internacionais — em breve.",
    ready: false,
    methods: ["credit", "debit"],
    icon: Landmark,
  },
];

const HEADER_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.06'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

export function PaymentIntegrationsListModal({ open, onOpenChange }: PaymentIntegrationsListModalProps) {
  const [rows, setRows] = useState<PaymentIntegrationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formProvider, setFormProvider] = useState<PaymentProviderCode>("efi");
  const [editing, setEditing] = useState<PaymentIntegrationRow | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<PaymentProviderCode>("efi");

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const res = await api.getPaymentIntegrations(true);
    setLoading(false);
    if (res.success && res.data?.paymentIntegrations) {
      setRows(res.data.paymentIntegrations as PaymentIntegrationRow[]);
    } else {
      setRows([]);
    }
  }, []);

  useEffect(() => {
    if (open) fetchRows();
  }, [open, fetchRows]);

  const openCreate = (code: PaymentProviderCode) => {
    setEditing(null);
    setFormProvider(code);
    setFormOpen(true);
  };

  const openEdit = (row: PaymentIntegrationRow) => {
    setEditing(row);
    setFormProvider((row.provider as PaymentProviderCode) || "efi");
    setFormOpen(true);
  };

  const handleDelete = async () => {
    if (deleteId == null) return;
    setDeleting(true);
    const res = await api.deletePaymentIntegration(deleteId);
    setDeleting(false);
    setDeleteId(null);
    if (res.success) {
      toast.success("Integração removida");
      fetchRows();
    } else {
      toast.error(res.error?.message || "Erro ao excluir");
    }
  };

  const byProvider = (code: string) => rows.filter((r) => r.provider === code);
  const activeCount = rows.filter((r) => r.isActive).length;
  const selectedMeta = CATALOG.find((c) => c.code === selected)!;
  const SelectedIcon = selectedMeta.icon;
  const selectedRows = byProvider(selected);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden border-l border-slate-200 bg-white [&>button]:hidden"
        >
          <SheetTitle className="sr-only">Integração de Pagamentos</SheetTitle>
          <SheetDescription className="sr-only">Gateways Efí, Cielo e outros</SheetDescription>

          <div
            className="relative shrink-0 px-6 py-5 text-white"
            style={{
              backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.97) 0%, rgba(30,41,59,.95) 50%, rgba(12,74,110,.92) 100%), ${HEADER_PATTERN}`,
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-sky-100 ring-1 ring-white/15">
                  <Zap className="h-3 w-3" />
                  Gateways
                </span>
                <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Integração de Pagamentos</h2>
                <p className="text-sm text-sky-200/90">
                  Fonte única: o provedor ativo define PIX, cartão e boleto em todo o sistema
                </p>
              </div>
              <div className="flex shrink-0 items-start gap-3">
                <div className="hidden text-right text-xs text-slate-300 sm:block">
                  <p className="font-medium">
                    {rows.length} cadastrada(s) · {activeCount} ativa(s)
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
                style={{ width: rows.length ? "100%" : "15%" }}
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-1">
            <aside className="hidden w-[260px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 md:flex">
              <div className="flex-1 space-y-1 p-4">
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Provedores
                </p>
                {CATALOG.map((p) => {
                  const Icon = p.icon;
                  const cur = selected === p.code;
                  const count = byProvider(p.code).length;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => setSelected(p.code)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition",
                        cur ? "bg-sky-50 ring-1 ring-sky-200" : "hover:bg-slate-100"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                          cur ? "bg-sky-600 text-white" : "bg-slate-200 text-slate-500"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block text-sm font-medium", cur ? "text-sky-900" : "text-slate-700")}>
                          {p.label}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {count > 0 ? `${count} config.` : p.ready ? "Disponível" : "Em breve"}
                        </span>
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
                    <span className="font-medium text-slate-800">{rows.length}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Ativas</span>
                    <span className="font-semibold text-sky-600">{activeCount}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-slate-500">Selecionado</span>
                    <span className="font-medium text-slate-800">{selectedMeta.label}</span>
                  </div>
                </div>
              </div>
            </aside>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
                <div className="mx-auto max-w-2xl space-y-6">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">{selectedMeta.label}</h3>
                    <p className="mt-0.5 text-sm text-slate-500">{selectedMeta.desc}</p>
                  </div>

                  {/* Mobile provider picker */}
                  <div className="grid grid-cols-2 gap-3 md:hidden">
                    {CATALOG.map((p) => {
                      const Icon = p.icon;
                      const cur = selected === p.code;
                      return (
                        <button
                          key={p.code}
                          type="button"
                          onClick={() => setSelected(p.code)}
                          className={cn(
                            "relative rounded-xl border bg-white p-3 text-left",
                            cur ? "border-sky-500 ring-1 ring-sky-500" : "border-slate-200"
                          )}
                        >
                          {cur && (
                            <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-white">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <Icon className={cn("mb-1.5 h-4 w-4", cur ? "text-sky-600" : "text-slate-400")} />
                          <p className="text-sm font-medium text-slate-800">{p.label}</p>
                        </button>
                      );
                    })}
                  </div>

                  {loading ? (
                    <div className="flex h-40 items-center justify-center gap-2 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Carregando...
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedRows.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
                          <SelectedIcon className="mx-auto mb-3 h-8 w-8 text-slate-300" />
                          <p className="text-sm font-medium text-slate-700">Nenhuma configuração ainda</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {selectedMeta.code === "custom"
                              ? "Escolha os meios e preencha os dados manuais para começar."
                              : selectedMeta.ready
                                ? "Configure as credenciais para começar a usar este gateway."
                                : "Cadastro liberado; o motor deste provedor chega em breve."}
                          </p>
                        </div>
                      ) : (
                        selectedRows.map((row) => (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{row.name}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                {row.isActive ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-600">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Ativa no sistema
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-slate-400">
                                    <XCircle className="h-3.5 w-3.5" /> Inativa
                                  </span>
                                )}
                                {(row.hasCertificate || row.certificatePath) && (
                                  <span className="inline-flex items-center gap-1">
                                    <Shield className="h-3.5 w-3.5" /> .p12
                                  </span>
                                )}
                                <span>{row.sandbox ? "Sandbox" : "Produção"}</span>
                              </div>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {(row.enabledMethodTypes?.length
                                  ? row.enabledMethodTypes
                                  : selectedMeta.methods
                                ).map((t) => (
                                  <span
                                    key={t}
                                    className={cn(
                                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                                      row.isActive
                                        ? "bg-sky-50 text-sky-700"
                                        : "bg-slate-100 text-slate-500"
                                    )}
                                  >
                                    {METHOD_LABELS[t] || t}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-500"
                                onClick={() => openEdit(row)}
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-red-500"
                                onClick={() => setDeleteId(row.id!)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
                <Button
                  variant="outline"
                  className="border-slate-200 text-slate-700"
                  onClick={() => onOpenChange(false)}
                >
                  Fechar
                </Button>
                <Button
                  className="bg-sky-600 text-white hover:bg-sky-700"
                  onClick={() => openCreate(selected)}
                >
                  <Plus className="mr-1.5 h-4 w-4" />
                  {selectedRows.length ? "Nova configuração" : `Configurar ${selectedMeta.label}`}
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <PaymentIntegrationFormLateral
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
        provider={formProvider}
        initialData={editing}
        onSuccess={fetchRows}
      />

      <AlertDialog open={deleteId != null} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir integração?</AlertDialogTitle>
            <AlertDialogDescription>
              O certificado no disco não é removido automaticamente. O gateway deixará de usar esta configuração.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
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
