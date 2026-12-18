import { useState, useEffect, useRef } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  CreditCard,
  Banknote,
  QrCode,
  Landmark,
  Receipt,
  Wallet,
  Check,
  Percent,
  Clock,
  Calendar,
  Settings2,
  Loader2,
  CheckCircle2,
  ListFilter,
  FileText,
  X,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";

function backendTypeToModal(backendType: string): string {
  const map: Record<string, string> = {
    credit: "credit_card",
    debit: "debit_card",
    transfer: "bank_transfer",
  };
  return map[backendType] ?? backendType;
}

function modalTypeToBackend(modalType: string): string {
  const map: Record<string, string> = {
    credit_card: "credit",
    debit_card: "debit",
    bank_transfer: "transfer",
  };
  return map[modalType] ?? modalType;
}

interface PaymentMethodModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: any;
  onSuccess?: () => void;
}

const paymentTypes = [
  { id: "credit_card", icon: CreditCard, label: "Cartão de Crédito", hint: "Crédito no PDV e reservas" },
  { id: "debit_card", icon: CreditCard, label: "Cartão de Débito", hint: "Débito à vista" },
  { id: "pix", icon: QrCode, label: "PIX", hint: "Chave estática / fallback" },
  { id: "cash", icon: Banknote, label: "Dinheiro", hint: "Pagamento em espécie" },
  { id: "bank_transfer", icon: Landmark, label: "Transferência", hint: "TED / DOC / conta" },
  { id: "check", icon: Receipt, label: "Cheque", hint: "Cheque pré / à vista" },
  { id: "invoice", icon: Receipt, label: "Faturado", hint: "Cobrança a prazo" },
  { id: "voucher", icon: Wallet, label: "Voucher", hint: "Vale / cortesia" },
];

const steps = [
  { id: 1, title: "Identidade", desc: "Tipo e dados básicos", icon: FileText },
  { id: 2, title: "Regras", desc: "Taxas e condições", icon: ListFilter },
  { id: 3, title: "Publicação", desc: "Configurações finais", icon: Settings2 },
];

const HEADER_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.06'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

const emptyForm = () => ({
  type: "",
  name: "",
  code: "",
  description: "",
  fee: "",
  feeType: "percent",
  installments: "1",
  daysToReceive: "1",
  minValue: "",
  maxValue: "",
  requiresAuthorization: false,
  generateReceipt: true,
  isActive: true,
  details: {} as Record<string, string>,
});

export function PaymentMethodModal({ open, onOpenChange, initialData, onSuccess }: PaymentMethodModalProps) {
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [maxReach, setMaxReach] = useState(1);
  const [formData, setFormData] = useState(emptyForm());
  const contentRef = useRef<HTMLDivElement>(null);

  const isEdit = !!initialData?.id;

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setMaxReach(isEdit ? 3 : 1);
    if (initialData) {
      setFormData({
        type: backendTypeToModal(initialData.type) || "",
        name: initialData.name || "",
        code: initialData.code || "",
        description: initialData.description || "",
        fee: initialData.fee?.toString() || "0",
        feeType: initialData.feeType || "percent",
        installments: initialData.maxInstallments?.toString() || "1",
        daysToReceive: (initialData.daysToReceive ?? 1).toString(),
        minValue: initialData.minValue?.toString() || "",
        maxValue: initialData.maxValue?.toString() || "",
        requiresAuthorization: !!initialData.requiresAuthorization,
        generateReceipt: initialData.generateReceipt !== false,
        isActive: initialData.isActive !== false,
        details: initialData.details || {},
      });
    } else {
      setFormData(emptyForm());
    }
  }, [open, initialData, isEdit]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  const progress = Math.round((step / steps.length) * 100);
  const currentStep = steps[step - 1];
  const typeLabel = paymentTypes.find((t) => t.id === formData.type)?.label ?? "—";

  const close = (v: boolean) => {
    if (!v) {
      onOpenChange(false);
      setTimeout(() => {
        setFormData(emptyForm());
        setStep(1);
        setMaxReach(1);
      }, 300);
    } else {
      onOpenChange(true);
    }
  };

  const canNext = () => {
    if (step === 1) return !!formData.type && !!formData.name.trim();
    return true;
  };

  const goNext = () => {
    if (!canNext()) {
      toast.error("Preencha tipo e nome para continuar");
      return;
    }
    const next = Math.min(3, step + 1);
    setStep(next);
    setMaxReach((m) => Math.max(m, next));
  };

  const handleSubmit = async () => {
    if (!formData.name || !formData.type) {
      toast.error("Preencha os campos obrigatórios");
      setStep(1);
      return;
    }
    setLoading(true);
    try {
      const payload = {
        ...formData,
        type: modalTypeToBackend(formData.type),
        fee: parseFloat(formData.fee) || 0,
        maxInstallments: parseInt(formData.installments) || 1,
        daysToReceive: parseInt(formData.daysToReceive) || 0,
        minValue: formData.minValue ? parseFloat(formData.minValue) : null,
        maxValue: formData.maxValue ? parseFloat(formData.maxValue) : null,
      };
      const response = isEdit
        ? await api.updatePaymentMethod(initialData.id, payload)
        : await api.createPaymentMethod(payload);
      if (response.success) {
        toast.success(isEdit ? "Forma de pagamento atualizada" : "Forma de pagamento criada");
        onSuccess?.();
        close(false);
      } else {
        toast.error(response.error?.message || "Erro ao salvar");
      }
    } catch {
      toast.error("Erro ao processar solicitação");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-5xl p-0 gap-0 flex flex-col overflow-hidden border-l border-slate-200 bg-white [&>button]:hidden"
      >
        <SheetTitle className="sr-only">
          {isEdit ? "Editar Forma de Pagamento" : "Nova Forma de Pagamento"}
        </SheetTitle>
        <SheetDescription className="sr-only">Configure a forma de pagamento em etapas</SheetDescription>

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
                Forma de Pagamento
              </span>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {isEdit ? "Editar forma de pagamento" : "Nova forma de pagamento"}
              </h2>
              <p className="text-sm text-sky-200/90">
                {currentStep.title} — {currentStep.desc}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-slate-300">
                  Etapa {step} de {steps.length} — {progress}%
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-white/80 hover:bg-white/10 hover:text-white"
                onClick={() => close(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-[260px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 md:flex">
            <nav className="flex-1 space-y-1 p-4">
              {steps.map((s) => {
                const done = s.id < step;
                const cur = s.id === step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={s.id > maxReach}
                    onClick={() => setStep(s.id)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition",
                      cur && "bg-sky-50 ring-1 ring-sky-200",
                      !cur && "hover:bg-slate-100 disabled:opacity-40"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                        cur && "bg-sky-600 text-white",
                        done && !cur && "bg-emerald-500 text-white",
                        !cur && !done && "bg-slate-200 text-slate-500"
                      )}
                    >
                      {done && !cur ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block text-sm font-medium", cur ? "text-sky-900" : "text-slate-700")}>
                        {s.id}. {s.title}
                      </span>
                      <span className="block text-xs text-slate-500">{s.desc}</span>
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="m-4 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
              <p className="mb-3 font-semibold uppercase tracking-wider text-slate-400">Resumo</p>
              <div className="space-y-2.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nome</span>
                  <span className="truncate pl-2 font-medium text-slate-800">{formData.name || "—"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Tipo</span>
                  <span className="truncate pl-2 font-medium text-slate-800">{typeLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Taxa</span>
                  <span className="font-medium text-slate-800">{formData.fee || "0"}%</span>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="text-slate-500">Status</span>
                  <span className={cn("font-semibold", formData.isActive ? "text-sky-600" : "text-slate-500")}>
                    {formData.isActive ? "Ativo" : "Inativo"}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          <div className="flex min-h-0 flex-1 flex-col bg-white">
            <div ref={contentRef} className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
              <div className="mx-auto max-w-2xl space-y-6">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{currentStep.title}</h3>
                  <p className="mt-0.5 text-sm text-slate-500">{currentStep.desc}</p>
                </div>

                {step === 1 && (
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <Label className="text-slate-700">Tipo de pagamento</Label>
                      <div className="grid grid-cols-2 gap-3">
                        {paymentTypes.map((t) => {
                          const selected = formData.type === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  type: t.id,
                                  name: p.name || t.label,
                                }))
                              }
                              className={cn(
                                "relative rounded-xl border bg-white p-3.5 text-left transition",
                                selected
                                  ? "border-sky-500 ring-1 ring-sky-500 shadow-sm"
                                  : "border-slate-200 hover:border-slate-300"
                              )}
                            >
                              {selected && (
                                <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-white">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                              <t.icon className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")} />
                              <p className={cn("text-sm font-semibold", selected ? "text-sky-900" : "text-slate-800")}>
                                {t.label}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">{t.hint}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label className="text-slate-700">Nome</Label>
                        <Input
                          placeholder="Ex: Cartão Visa"
                          value={formData.name}
                          onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                          className="h-11 border-slate-200"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-slate-700">Código</Label>
                        <Input
                          placeholder="Ex: CC-VISA"
                          value={formData.code}
                          onChange={(e) => setFormData((p) => ({ ...p, code: e.target.value }))}
                          className="h-11 border-slate-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-slate-700">Descrição</Label>
                      <Textarea
                        placeholder="Observações internas..."
                        value={formData.description}
                        onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                        className="min-h-[80px] border-slate-200"
                      />
                    </div>

                    {formData.type === "pix" && (
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <Label className="flex items-center gap-2 text-slate-800">
                          <QrCode className="h-4 w-4 text-sky-600" /> Detalhes do PIX
                        </Label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label className="text-slate-700">Tipo de chave</Label>
                            <select
                              className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                              value={formData.details.pixKeyType || ""}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, details: { ...p.details, pixKeyType: e.target.value } }))
                              }
                            >
                              <option value="">Selecione...</option>
                              <option value="cpf_cnpj">CPF/CNPJ</option>
                              <option value="email">E-mail</option>
                              <option value="phone">Telefone</option>
                              <option value="random">Chave Aleatória</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-slate-700">Chave PIX</Label>
                            <Input
                              placeholder="Sua chave aqui"
                              value={formData.details.pixKey || ""}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, details: { ...p.details, pixKey: e.target.value } }))
                              }
                              className="h-11 border-slate-200 bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {formData.type === "bank_transfer" && (
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <Label className="flex items-center gap-2 text-slate-800">
                          <Landmark className="h-4 w-4 text-sky-600" /> Dados bancários
                        </Label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {[
                            ["bankName", "Banco", "Nome do banco"],
                            ["bankAgency", "Agência", "0001"],
                            ["bankAccount", "Conta", "12345-6"],
                            ["bankHolder", "Titular", "Nome completo"],
                            ["bankDoc", "CPF/CNPJ", "000.000.000-00"],
                          ].map(([key, label, ph]) => (
                            <div key={key} className="space-y-2">
                              <Label className="text-slate-700">{label}</Label>
                              <Input
                                placeholder={ph}
                                value={formData.details[key] || ""}
                                onChange={(e) =>
                                  setFormData((p) => ({ ...p, details: { ...p.details, [key]: e.target.value } }))
                                }
                                className="h-11 border-slate-200 bg-white"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(formData.type === "credit_card" || formData.type === "debit_card") && (
                      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <Label className="flex items-center gap-2 text-slate-800">
                          <CreditCard className="h-4 w-4 text-sky-600" /> Maquininha / gateway
                        </Label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label className="text-slate-700">Nome</Label>
                            <Input
                              placeholder="Stone, PagSeguro, Cielo..."
                              value={formData.details.providerName || ""}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, details: { ...p.details, providerName: e.target.value } }))
                              }
                              className="h-11 border-slate-200 bg-white"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-slate-700">ID do terminal</Label>
                            <Input
                              placeholder="Opcional"
                              value={formData.details.terminalId || ""}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, details: { ...p.details, terminalId: e.target.value } }))
                              }
                              className="h-11 border-slate-200 bg-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {formData.type &&
                      !["pix", "bank_transfer", "credit_card", "debit_card"].includes(formData.type) && (
                        <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                          <Label className="flex items-center gap-2 text-slate-800">
                            <Sparkles className="h-4 w-4 text-sky-600" /> Informações adicionais
                          </Label>
                          <Textarea
                            placeholder="Instruções internas..."
                            value={formData.details.additionalInfo || ""}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                details: { ...p.details, additionalInfo: e.target.value },
                              }))
                            }
                            className="border-slate-200"
                          />
                        </div>
                      )}
                  </div>
                )}

                {step === 2 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700">
                        <Percent className="h-3.5 w-3.5" /> Taxa (%)
                      </Label>
                      <Input
                        value={formData.fee}
                        onChange={(e) => setFormData((p) => ({ ...p, fee: e.target.value }))}
                        placeholder="2.5"
                        className="h-11 border-slate-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700">
                        <Calendar className="h-3.5 w-3.5" /> Máx. parcelas
                      </Label>
                      <Input
                        type="number"
                        min={1}
                        max={24}
                        value={formData.installments}
                        onChange={(e) => setFormData((p) => ({ ...p, installments: e.target.value }))}
                        className="h-11 border-slate-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2 text-slate-700">
                        <Clock className="h-3.5 w-3.5" /> Dias p/ receber
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        value={formData.daysToReceive}
                        onChange={(e) => setFormData((p) => ({ ...p, daysToReceive: e.target.value }))}
                        className="h-11 border-slate-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-slate-700">Valor mínimo (R$)</Label>
                      <Input
                        value={formData.minValue}
                        onChange={(e) => setFormData((p) => ({ ...p, minValue: e.target.value }))}
                        placeholder="0,00"
                        className="h-11 border-slate-200"
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-slate-700">Valor máximo (R$)</Label>
                      <Input
                        value={formData.maxValue}
                        onChange={(e) => setFormData((p) => ({ ...p, maxValue: e.target.value }))}
                        placeholder="Opcional"
                        className="h-11 border-slate-200"
                      />
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    {[
                      {
                        key: "requiresAuthorization" as const,
                        title: "Requer autorização",
                        hint: "Aprovação do gerente",
                      },
                      {
                        key: "generateReceipt" as const,
                        title: "Gerar recibo",
                        hint: "Emitir comprovante",
                      },
                      {
                        key: "isActive" as const,
                        title: "Ativo",
                        hint: "Disponível para uso",
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3.5"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-800">{item.title}</p>
                          <p className="text-xs text-slate-500">{item.hint}</p>
                        </div>
                        <Switch
                          checked={formData[item.key]}
                          onCheckedChange={(v) => setFormData((p) => ({ ...p, [item.key]: v }))}
                        />
                      </div>
                    ))}

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                      <p className="font-medium text-slate-800">Pronto para salvar</p>
                      <p className="mt-1 text-slate-500">
                        {formData.name || "—"} · {typeLabel} · Taxa {formData.fee || "0"}% ·{" "}
                        {formData.isActive ? "Ativo" : "Inativo"}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
              <Button
                variant="outline"
                className="border-slate-200 text-slate-700"
                onClick={() => (step > 1 ? setStep(step - 1) : close(false))}
              >
                {step > 1 ? "Voltar" : "Cancelar"}
              </Button>
              {step < 3 ? (
                <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={goNext}>
                  Próxima etapa
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
                <Button
                  className="bg-sky-600 text-white hover:bg-sky-700"
                  onClick={handleSubmit}
                  disabled={loading}
                >
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  {loading ? "Salvando..." : isEdit ? "Salvar alterações" : "Criar forma"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
