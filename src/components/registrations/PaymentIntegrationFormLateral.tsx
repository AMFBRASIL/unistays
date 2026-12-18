import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  X,
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  KeyRound,
  Shield,
  Settings2,
  Upload,
  Zap,
  Building2,
  FlaskConical,
  AlertTriangle,
  FileText,
  QrCode,
  CreditCard,
  Banknote,
  WalletCards,
  Wallet,
  Landmark,
  Receipt,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";

export type PaymentProviderCode = "efi" | "cielo" | "stripe" | "mercadopago" | "custom" | "other";

export interface PaymentIntegrationRow {
  id?: number;
  provider: string;
  name: string;
  isActive?: boolean;
  sandbox?: boolean;
  clientId?: string | null;
  clientSecret?: string | null;
  pixKey?: string | null;
  certificatePath?: string | null;
  certificatePassword?: string | null;
  chargeExpirationSeconds?: number;
  hasCertificate?: boolean;
  config?: Record<string, unknown> | null;
  enabledMethodTypes?: string[] | null;
  availableMethodTypes?: string[] | null;
}

type MethodDetailsMap = Record<string, Record<string, string>>;

interface PaymentIntegrationFormLateralProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider?: PaymentProviderCode;
  initialData?: PaymentIntegrationRow | null;
  onSuccess?: () => void;
}

const PROVIDER_META: Record<string, { label: string; desc: string }> = {
  efi: { label: "Efí Pay", desc: "PIX dinâmico via API Efí (Gerencianet)" },
  custom: { label: "Personalizada", desc: "Meios manuais com dados que você define" },
  cielo: { label: "Cielo", desc: "Cartões e PIX (em breve)" },
  stripe: { label: "Stripe", desc: "Em breve" },
  mercadopago: { label: "Mercado Pago", desc: "Em breve" },
  other: { label: "Outro", desc: "Provedor genérico" },
};

/** Capacidadades por provedor — fonte única das formas de gateway */
const PROVIDER_CAPS: Record<string, string[]> = {
  efi: ["pix", "boleto"],
  custom: ["pix", "credit", "debit", "boleto", "cash", "transfer", "check", "invoice", "voucher"],
  cielo: ["credit", "debit", "pix", "boleto"],
  mercadopago: ["pix", "credit", "debit"],
  stripe: ["credit", "debit"],
  other: ["pix", "credit", "debit", "boleto"],
};

const METHOD_TYPE_META: Record<
  string,
  { label: string; desc: string; detail: string; icon: typeof QrCode }
> = {
  pix: {
    label: "PIX",
    desc: "QR Code / copia e cola",
    detail: "Chave estática ou dinâmica conforme o provedor",
    icon: QrCode,
  },
  credit: {
    label: "Cartão de Crédito",
    desc: "Parcelamento e autorização",
    detail: "PDV, reservas e faturamento",
    icon: CreditCard,
  },
  debit: {
    label: "Cartão de Débito",
    desc: "Débito à vista",
    detail: "Disponível no PDV",
    icon: WalletCards,
  },
  boleto: {
    label: "Boleto",
    desc: "Cobrança bancária",
    detail: "API do provedor ou instrução manual",
    icon: Banknote,
  },
  cash: {
    label: "Dinheiro",
    desc: "Pagamento em espécie",
    detail: "Recebimento no balcão / PDV",
    icon: Banknote,
  },
  transfer: {
    label: "Transferência",
    desc: "TED / DOC / Pix conta",
    detail: "Dados bancários para o hóspede",
    icon: Landmark,
  },
  check: {
    label: "Cheque",
    desc: "Cheque à vista ou pré-datado",
    detail: "Controle manual no hotel",
    icon: Receipt,
  },
  invoice: {
    label: "Faturado",
    desc: "Cobrança a prazo",
    detail: "Empresas e contas a receber",
    icon: FileText,
  },
  voucher: {
    label: "Voucher",
    desc: "Vale / cortesia",
    detail: "Crédito promocional ou parceiro",
    icon: Wallet,
  },
};

const METHOD_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(METHOD_TYPE_META).map(([k, v]) => [k, v.label])
);

const GATEWAY_STEPS = [
  { id: 1, title: "Identificação", desc: "Provedor e nome da integração", icon: FileText },
  { id: 2, title: "Credenciais", desc: "Client ID, Secret e chave PIX", icon: KeyRound },
  { id: 3, title: "Certificado", desc: "Upload do arquivo .p12", icon: Shield },
  { id: 4, title: "Métodos", desc: "Formas disponíveis neste provedor", icon: CreditCard },
  { id: 5, title: "Publicação", desc: "Ambiente e ativação", icon: Settings2 },
  { id: 6, title: "Teste", desc: "Validar conexão com a Efí", icon: FlaskConical },
];

const CUSTOM_STEPS = [
  { id: 1, title: "Identificação", desc: "Nome da integração personalizada", icon: FileText },
  { id: 2, title: "Métodos", desc: "Escolha os meios e preencha os dados", icon: CreditCard },
  { id: 3, title: "Publicação", desc: "Ativação no sistema", icon: Settings2 },
];

function readMethodDetails(config: Record<string, unknown> | null | undefined): MethodDetailsMap {
  const raw = config && typeof config === "object" ? (config as { methodDetails?: unknown }).methodDetails : null;
  if (!raw || typeof raw !== "object") return {};
  const out: MethodDetailsMap = {};
  for (const [type, details] of Object.entries(raw as Record<string, unknown>)) {
    if (!details || typeof details !== "object") continue;
    out[type] = Object.fromEntries(
      Object.entries(details as Record<string, unknown>).map(([k, v]) => [k, v == null ? "" : String(v)])
    );
  }
  return out;
}

/** Máscara visual — não é o secret real (API mascara como "***") */
const SECRET_PLACEHOLDER = "••••••••••••••••••••••••";

const HEADER_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.06'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

export function PaymentIntegrationFormLateral({
  open,
  onOpenChange,
  provider = "efi",
  initialData,
  onSuccess,
}: PaymentIntegrationFormLateralProps) {
  const isEdit = !!initialData?.id;
  const [step, setStep] = useState(1);
  const [maxReach, setMaxReach] = useState(1);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    txid?: string;
    sandbox?: boolean;
  } | null>(null);
  const [certFileName, setCertFileName] = useState<string | null>(null);
  const [methodDetails, setMethodDetails] = useState<MethodDetailsMap>({});
  const contentRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState({
    provider: provider,
    name: PROVIDER_META[provider]?.label || "Integração",
    clientId: "",
    clientSecret: "",
    pixKey: "",
    certificatePath: "",
    certificatePassword: "",
    sandbox: true,
    isActive: true,
    chargeExpirationSeconds: "3600",
    enabledMethodTypes: PROVIDER_CAPS[provider] || ["pix"],
  });

  useEffect(() => {
    if (!open) return;
    const prov = ((initialData?.provider as PaymentProviderCode) || provider) as PaymentProviderCode;
    const isCustomProv = prov === "custom";
    setStep(1);
    setMaxReach(isEdit ? (isCustomProv ? 3 : 5) : 1);
    setCertFileName(null);
    setSavedId(initialData?.id ?? null);
    setTestResult(null);
    setTesting(false);
    if (initialData) {
      const hasSecret = !!(initialData.clientSecret && String(initialData.clientSecret).trim());
      const hasCertPass = !!(initialData.certificatePassword && String(initialData.certificatePassword).trim());
      const caps = PROVIDER_CAPS[prov] || ["pix"];
      const enabled =
        Array.isArray(initialData.enabledMethodTypes) && initialData.enabledMethodTypes.length
          ? initialData.enabledMethodTypes.filter((t) => caps.includes(t))
          : isCustomProv
            ? []
            : caps.slice();
      setForm({
        provider: prov,
        name: initialData.name || PROVIDER_META[initialData.provider]?.label || "Integração",
        clientId: initialData.clientId || "",
        clientSecret: hasSecret ? SECRET_PLACEHOLDER : "",
        pixKey: initialData.pixKey || "",
        certificatePath: initialData.certificatePath || "",
        certificatePassword: hasCertPass ? SECRET_PLACEHOLDER : "",
        sandbox: initialData.sandbox !== false,
        isActive: initialData.isActive !== false,
        chargeExpirationSeconds: String(initialData.chargeExpirationSeconds || 3600),
        enabledMethodTypes: enabled.length ? enabled : isCustomProv ? [] : caps.slice(0, 1),
      });
      setMethodDetails(readMethodDetails(initialData.config));
      if (initialData.certificatePath || initialData.hasCertificate) {
        setCertFileName(initialData.certificatePath?.split("/").pop() || "Certificado carregado");
      }
    } else {
      const meta = PROVIDER_META[provider];
      const caps = PROVIDER_CAPS[provider] || ["pix"];
      setForm({
        provider,
        name: meta?.label || "Integração",
        clientId: "",
        clientSecret: "",
        pixKey: "",
        certificatePath: "",
        certificatePassword: "",
        sandbox: true,
        isActive: true,
        chargeExpirationSeconds: "3600",
        enabledMethodTypes: provider === "custom" ? [] : caps.slice(),
      });
      setMethodDetails({});
    }
  }, [open, initialData, provider, isEdit]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  const isCustom = form.provider === "custom";
  const isEfi = form.provider === "efi";
  const steps = useMemo(() => (isCustom ? CUSTOM_STEPS : GATEWAY_STEPS), [isCustom]);
  const lastWizardStep = isCustom ? 3 : 5;
  const testStep = isCustom ? -1 : 6;
  const meta = PROVIDER_META[form.provider] || PROVIDER_META.other;
  const wizardSteps = steps.filter((s) => s.id <= lastWizardStep);
  const progress =
    step >= testStep && testStep > 0 ? 100 : Math.round((step / wizardSteps.length) * 100);
  const currentStep = steps.find((s) => s.id === step) || steps[0];
  const availableMethods = PROVIDER_CAPS[form.provider] || ["pix"];
  const methodsStepId = isCustom ? 2 : 4;
  const publicationStepId = isCustom ? 3 : 5;

  const close = (v: boolean) => {
    if (!v) onOpenChange(false);
    else onOpenChange(true);
  };

  const setMethodDetail = (type: string, key: string, value: string) => {
    setMethodDetails((prev) => ({
      ...prev,
      [type]: { ...(prev[type] || {}), [key]: value },
    }));
  };

  const toggleMethod = (type: string) => {
    setForm((p) => {
      const checked = p.enabledMethodTypes.includes(type);
      const next = checked
        ? p.enabledMethodTypes.filter((t) => t !== type)
        : [...new Set([...p.enabledMethodTypes, type])];
      // Personalizada: permite zerar para forçar escolha; gateway: mantém ao menos 1
      if (!next.length && p.provider !== "custom") return { ...p, enabledMethodTypes: [type] };
      return { ...p, enabledMethodTypes: next };
    });
  };

  const canNext = () => {
    if (step === 1) return !!form.name.trim() && !!form.provider;
    if (isCustom) {
      if (step === 2) return form.enabledMethodTypes.length > 0;
      return true;
    }
    if (step === 2) {
      if (!isEfi) return true;
      return !!form.clientId.trim() && (!!form.clientSecret.trim() || isEdit) && !!form.pixKey.trim();
    }
    if (step === 3) {
      if (!isEfi) return true;
      return !!form.certificatePath || isEdit;
    }
    if (step === 4) return form.enabledMethodTypes.length > 0;
    return true;
  };

  const goNext = () => {
    if (!canNext()) {
      toast.error(
        step === methodsStepId
          ? "Selecione ao menos um método de pagamento"
          : "Preencha os campos obrigatórios desta etapa"
      );
      return;
    }
    const next = Math.min(lastWizardStep, step + 1);
    setStep(next);
    setMaxReach((m) => Math.max(m, next));
  };

  const handleCertificateUpload = async (file: File) => {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith(".p12") && !ext.endsWith(".pfx")) {
      toast.error("Envie um certificado .p12 ou .pfx");
      return;
    }
    setUploading(true);
    try {
      const res = await api.uploadCertificate(file);
      if (res.success && res.data?.path) {
        setForm((p) => ({ ...p, certificatePath: res.data!.path }));
        setCertFileName(file.name);
        toast.success("Certificado enviado e armazenado");
      } else {
        toast.error(res.error?.message || "Falha no upload do certificado");
      }
    } catch {
      toast.error("Erro ao enviar certificado");
    } finally {
      setUploading(false);
    }
  };

  const friendlyTestMessage = (raw?: string, sandbox?: boolean) => {
    const text = (raw || "").trim();
    if (!text) return "Não foi possível validar a Efí.";
    if (/<!DOCTYPE|<html|Cloudflare|cf-error|Attention Required|you have been blocked/i.test(text)) {
      return sandbox === false
        ? "Não foi possível conectar à API Efí (produção). Rede ou Cloudflare bloqueou o acesso. Confira credenciais, certificado e firewall."
        : "Não foi possível conectar à API Efí (sandbox). Rede ou Cloudflare bloqueou o acesso. Confira Client ID/Secret de homologação, .p12 de sandbox e liberação de rede.";
    }
    if (/não encontrada|not found|404/i.test(text)) {
      return "Rota de teste não encontrada no backend. Reinicie a API (pasta backend → npm run dev) e clique em Retestar.";
    }
    if (/<[a-z][\s\S]*>/i.test(text)) {
      return "Erro na comunicação com a Efí (resposta inválida). Verifique credenciais e certificado.";
    }
    return text.length > 280 ? `${text.slice(0, 280)}…` : text;
  };

  const runEfiTest = async (id: number) => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testPaymentIntegration(id);
      if (res.success && res.data) {
        const message = friendlyTestMessage(res.data.message, res.data.sandbox ?? form.sandbox);
        const result = { ...res.data, message };
        setTestResult(result);
        if (result.ok) toast.success("Teste Efí OK", { description: message });
        else toast.error("Teste Efí falhou", { description: message });
      } else {
        setTestResult({
          ok: false,
          message: friendlyTestMessage(res.error?.message, form.sandbox),
        });
      }
    } catch {
      setTestResult({
        ok: false,
        message: "Erro de rede ao testar a Efí. Confira se o backend está rodando.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async () => {
    if (isEfi && (!form.clientId.trim() || (!form.clientSecret.trim() && !isEdit) || !form.pixKey.trim())) {
      toast.error("Credenciais Efí incompletas");
      setStep(2);
      return;
    }
    if (isEfi && !form.certificatePath && !isEdit) {
      toast.error("Faça upload do certificado .p12");
      setStep(3);
      return;
    }
    if (!form.enabledMethodTypes.length) {
      toast.error("Selecione ao menos um método de pagamento");
      setStep(methodsStepId);
      return;
    }

    setLoading(true);
    try {
      const selectedDetails: MethodDetailsMap = {};
      for (const type of form.enabledMethodTypes) {
        if (methodDetails[type] && Object.keys(methodDetails[type]).length) {
          selectedDetails[type] = methodDetails[type];
        }
      }
      const pixFromCustom = selectedDetails.pix?.pixKey?.trim() || "";

      const payload: Record<string, unknown> = {
        provider: form.provider,
        name: form.name.trim(),
        isActive: form.isActive,
        sandbox: isCustom ? false : form.sandbox,
        clientId: isCustom ? null : form.clientId.trim(),
        pixKey: isCustom ? pixFromCustom || null : form.pixKey.trim() || null,
        certificatePath: isCustom ? null : form.certificatePath || null,
        chargeExpirationSeconds: parseInt(form.chargeExpirationSeconds, 10) || 3600,
        enabledMethodTypes: form.enabledMethodTypes,
        config: {
          ...(initialData?.config && typeof initialData.config === "object" ? initialData.config : {}),
          methodDetails: selectedDetails,
          mode: isCustom ? "manual" : "gateway",
        },
      };
      if (!isCustom) {
        const secretVal = form.clientSecret.trim();
        if (secretVal && secretVal !== SECRET_PLACEHOLDER && secretVal !== "***") {
          payload.clientSecret = secretVal;
        }
        const certPass = form.certificatePassword.trim();
        if (certPass && certPass !== SECRET_PLACEHOLDER && certPass !== "***") {
          payload.certificatePassword = certPass;
        }
      }

      const res = isEdit
        ? await api.updatePaymentIntegration(initialData!.id!, payload)
        : await api.createPaymentIntegration(payload);

      if (res.success) {
        const saved = res.data as PaymentIntegrationRow | undefined;
        const id = saved?.id ?? initialData?.id ?? null;
        toast.success(isEdit ? "Integração atualizada" : "Integração cadastrada");
        onSuccess?.();

        if (isEfi && id) {
          setSavedId(id);
          setMaxReach(6);
          setStep(6);
          setLoading(false);
          await runEfiTest(id);
          return;
        }
        close(false);
      } else {
        toast.error(res.error?.message || "Erro ao salvar");
      }
    } catch (e: unknown) {
      const msg =
        e && typeof e === "object" && "message" in e
          ? String((e as { message: unknown }).message)
          : "Erro ao salvar integração";
      toast.error(
        msg.includes("payment_integrations")
          ? "Tabela ainda não criada no banco. Reinicie o backend e tente de novo."
          : msg
      );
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
          {isEdit ? "Editar Integração" : "Nova Integração de Pagamento"}
        </SheetTitle>
        <SheetDescription className="sr-only">Configure o gateway de pagamento</SheetDescription>

        {/* Header navy */}
        <div
          className="relative shrink-0 px-6 py-5 text-white"
          style={{
            background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0c4a6e 100%)",
            backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.97) 0%, rgba(30,41,59,.95) 50%, rgba(12,74,110,.92) 100%), ${HEADER_PATTERN}`,
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-sky-100 ring-1 ring-white/15">
                <Zap className="h-3 w-3" />
                Integração de Pagamentos
              </span>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {isEdit ? `Editar · ${meta.label}` : `Configurar · ${meta.label}`}
              </h2>
              <p className="text-sm text-sky-200/90">
                {step === testStep
                  ? "Teste — Validar conexão com a Efí"
                  : `${currentStep.title} — ${currentStep.desc}`}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-slate-300">
                  {step === testStep ? "Etapa final" : `Etapa ${step} de ${wizardSteps.length}`} — {progress}%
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
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Sidebar clara */}
          <aside className="hidden w-[260px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 md:flex">
            <nav className="flex-1 space-y-1 p-4">
              {(step === testStep ? steps : wizardSteps).map((s) => {
                const done = s.id < step || (step === testStep && s.id <= lastWizardStep);
                const cur = s.id === step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={s.id > maxReach || (step === testStep && s.id < testStep)}
                    onClick={() => step !== testStep && setStep(s.id)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition",
                      cur && "bg-sky-50 ring-1 ring-sky-200",
                      !cur && "hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent"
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
                  <span className="text-slate-500">Provedor</span>
                  <span className="font-medium text-slate-800">{meta.label}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Ambiente</span>
                  <span className="font-medium text-slate-800">
                    {isCustom ? "Manual" : form.sandbox ? "Sandbox" : "Produção"}
                  </span>
                </div>
                {!isCustom && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Certificado</span>
                    <span className="font-medium text-slate-800">{form.certificatePath ? "OK" : "—"}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Métodos</span>
                  <span className="max-w-[140px] text-right font-medium text-slate-800">
                    {form.enabledMethodTypes.map((t) => METHOD_TYPE_LABELS[t] || t).join(", ") || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="text-slate-500">Status</span>
                  <span className={cn("font-semibold", form.isActive ? "text-emerald-600" : "text-slate-500")}>
                    {form.isActive ? "Ativo" : "Inativo"}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          {/* Conteúdo */}
          <div className="flex min-h-0 flex-1 flex-col bg-white">
            <div ref={contentRef} className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
              <div className="mx-auto max-w-2xl space-y-6">
                {step !== testStep && (
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">{currentStep.title}</h3>
                    <p className="mt-0.5 text-sm text-slate-500">{currentStep.desc}</p>
                  </div>
                )}

                {step === 1 && (
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <Label className="text-slate-700">Nome da integração</Label>
                      <Input
                        value={form.name}
                        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder={isCustom ? "Ex: Meios do hotel" : "Ex: Efí Produção"}
                        className="h-11 border-slate-200 bg-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-slate-700">Provedor</Label>
                      <div className="grid grid-cols-2 gap-3">
                        {(["efi", "custom", "cielo", "mercadopago", "stripe"] as PaymentProviderCode[]).map((code) => {
                          const selected = form.provider === code;
                          const info = PROVIDER_META[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => {
                                const caps = PROVIDER_CAPS[code] || ["pix"];
                                setForm((p) => ({
                                  ...p,
                                  provider: code,
                                  name: p.name === PROVIDER_META[p.provider]?.label ? info.label : p.name,
                                  enabledMethodTypes: code === "custom" ? [] : caps.slice(),
                                }));
                                if (code === "custom") setMethodDetails({});
                                setStep(1);
                                setMaxReach(1);
                              }}
                              className={cn(
                                "relative rounded-xl border bg-white p-4 text-left transition",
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
                              {code === "custom" ? (
                                <Sparkles className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")} />
                              ) : (
                                <Building2 className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")} />
                              )}
                              <p className={cn("text-sm font-semibold", selected ? "text-sky-900" : "text-slate-800")}>
                                {info.label}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">{info.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {!isCustom && step === 2 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-slate-700">Client ID</Label>
                      <Input
                        value={form.clientId}
                        onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                        placeholder="Client_Id_..."
                        autoComplete="off"
                        className="h-11 border-slate-200"
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-slate-700">Client Secret</Label>
                      <Input
                        type="password"
                        value={form.clientSecret}
                        onFocus={() => {
                          if (form.clientSecret === SECRET_PLACEHOLDER) {
                            setForm((p) => ({ ...p, clientSecret: "" }));
                          }
                        }}
                        onChange={(e) => setForm((p) => ({ ...p, clientSecret: e.target.value }))}
                        placeholder={isEdit ? "Digite para alterar o secret salvo" : "Client_Secret_..."}
                        autoComplete="new-password"
                        className="h-11 border-slate-200 font-mono tracking-wider"
                      />
                      {isEdit && form.clientSecret === SECRET_PLACEHOLDER && (
                        <p className="text-xs text-slate-500">
                          Secret já cadastrado (oculto). Clique no campo e digite um novo só se quiser trocar.
                        </p>
                      )}
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <Label className="text-slate-700">Chave PIX (recebedor)</Label>
                      <Input
                        value={form.pixKey}
                        onChange={(e) => setForm((p) => ({ ...p, pixKey: e.target.value }))}
                        placeholder="Chave cadastrada na conta Efí"
                        className="h-11 border-slate-200"
                      />
                    </div>
                  </div>
                )}

                {!isCustom && step === 3 && (
                  <div className="space-y-4">
                    <div
                      className={cn(
                        "rounded-xl border-2 border-dashed p-8 text-center transition",
                        uploading || form.certificatePath
                          ? "border-sky-300 bg-sky-50/50"
                          : "border-slate-200 hover:border-sky-300 hover:bg-slate-50"
                      )}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f) handleCertificateUpload(f);
                      }}
                    >
                      <input
                        type="file"
                        accept=".p12,.pfx"
                        className="hidden"
                        id="efi-cert-upload"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCertificateUpload(f);
                        }}
                      />
                      {uploading ? (
                        <div className="flex flex-col items-center gap-2">
                          <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
                          <p className="text-sm text-slate-500">Enviando certificado...</p>
                        </div>
                      ) : form.certificatePath || certFileName ? (
                        <div className="flex flex-col items-center gap-2">
                          <Shield className="h-8 w-8 text-sky-600" />
                          <p className="text-sm font-medium text-slate-800">
                            {certFileName || form.certificatePath.split("/").pop()}
                          </p>
                          <p className="text-xs text-slate-500">{form.certificatePath}</p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-2 border-slate-200"
                            onClick={() => document.getElementById("efi-cert-upload")?.click()}
                          >
                            Substituir arquivo
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="flex w-full flex-col items-center gap-2"
                          onClick={() => document.getElementById("efi-cert-upload")?.click()}
                        >
                          <Upload className="h-8 w-8 text-sky-600" />
                          <p className="text-sm font-medium text-slate-800">Clique ou arraste o .p12 aqui</p>
                          <p className="text-xs text-slate-500">Armazenado em uploads/certificates/</p>
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label className="text-slate-700">Senha do certificado (opcional)</Label>
                      <Input
                        type="password"
                        value={form.certificatePassword}
                        onFocus={() => {
                          if (form.certificatePassword === SECRET_PLACEHOLDER) {
                            setForm((p) => ({ ...p, certificatePassword: "" }));
                          }
                        }}
                        onChange={(e) => setForm((p) => ({ ...p, certificatePassword: e.target.value }))}
                        placeholder={isEdit ? "Digite para alterar a senha salva" : "Se o .p12 exigir senha"}
                        autoComplete="new-password"
                        className="h-11 border-slate-200"
                      />
                    </div>
                  </div>
                )}

                {step === methodsStepId && (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-500">
                      {isCustom
                        ? "Marque os meios que o hotel aceita e preencha os dados de cada um (chave PIX, conta, instruções)."
                        : `Selecione os métodos que esta integração (${meta.label}) disponibiliza no sistema (PDV, reservas, /pedir).`}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {availableMethods.map((type) => {
                        const info = METHOD_TYPE_META[type] || {
                          label: type,
                          desc: "Método do provedor",
                          detail: "",
                          icon: CreditCard,
                        };
                        const Icon = info.icon;
                        const selected = form.enabledMethodTypes.includes(type);
                        const details = methodDetails[type] || {};
                        return (
                          <div
                            key={type}
                            className={cn(
                              "relative flex flex-col gap-3 rounded-xl border p-4 text-left transition",
                              selected
                                ? "border-sky-400 bg-sky-50/80 ring-1 ring-sky-200 sm:col-span-2"
                                : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                            )}
                          >
                            <button type="button" onClick={() => toggleMethod(type)} className="flex w-full flex-col gap-3 text-left">
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className={cn(
                                    "flex h-10 w-10 items-center justify-center rounded-lg",
                                    selected ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600"
                                  )}
                                >
                                  <Icon className="h-5 w-5" />
                                </span>
                                <span
                                  className={cn(
                                    "flex h-6 w-6 items-center justify-center rounded-full border",
                                    selected
                                      ? "border-sky-600 bg-sky-600 text-white"
                                      : "border-slate-300 bg-white text-transparent"
                                  )}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </span>
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-slate-900">{info.label}</p>
                                <p className="mt-0.5 text-xs text-slate-500">{info.desc}</p>
                                {info.detail ? (
                                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{info.detail}</p>
                                ) : null}
                              </div>
                            </button>

                            {!isCustom && type === "pix" && form.pixKey ? (
                              <div className="rounded-lg border border-slate-200 bg-white/80 px-2.5 py-2 text-[11px]">
                                <p className="text-slate-400">Chave PIX</p>
                                <p className="mt-0.5 truncate font-mono text-slate-700">{form.pixKey}</p>
                              </div>
                            ) : null}
                            {!isCustom && type === "boleto" ? (
                              <div className="rounded-lg border border-slate-200 bg-white/80 px-2.5 py-2 text-[11px] text-slate-500">
                                Registro via API {meta.label}
                                {form.sandbox ? " · Sandbox" : " · Produção"}
                              </div>
                            ) : null}

                            {isCustom && selected && (
                              <div
                                className="space-y-3 border-t border-sky-100 pt-3"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="space-y-2">
                                  <Label className="text-slate-700">Nome exibido</Label>
                                  <Input
                                    value={details.label || ""}
                                    onChange={(e) => setMethodDetail(type, "label", e.target.value)}
                                    placeholder={`Ex: ${info.label}`}
                                    className="h-10 border-slate-200 bg-white"
                                  />
                                </div>

                                {type === "pix" && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-2">
                                      <Label className="text-slate-700">Tipo de chave</Label>
                                      <select
                                        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                                        value={details.pixKeyType || ""}
                                        onChange={(e) => setMethodDetail(type, "pixKeyType", e.target.value)}
                                      >
                                        <option value="">Selecione...</option>
                                        <option value="cpf_cnpj">CPF/CNPJ</option>
                                        <option value="email">E-mail</option>
                                        <option value="phone">Telefone</option>
                                        <option value="random">Chave aleatória</option>
                                      </select>
                                    </div>
                                    <div className="space-y-2">
                                      <Label className="text-slate-700">Chave PIX</Label>
                                      <Input
                                        value={details.pixKey || ""}
                                        onChange={(e) => setMethodDetail(type, "pixKey", e.target.value)}
                                        placeholder="Sua chave aqui"
                                        className="h-10 border-slate-200 bg-white"
                                      />
                                    </div>
                                  </div>
                                )}

                                {type === "transfer" && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    {(
                                      [
                                        ["bankName", "Banco", "Nome do banco"],
                                        ["bankAgency", "Agência", "0001"],
                                        ["bankAccount", "Conta", "12345-6"],
                                        ["bankHolder", "Titular", "Nome completo"],
                                        ["bankDoc", "CPF/CNPJ", "000.000.000-00"],
                                      ] as const
                                    ).map(([key, label, ph]) => (
                                      <div key={key} className="space-y-2">
                                        <Label className="text-slate-700">{label}</Label>
                                        <Input
                                          value={details[key] || ""}
                                          onChange={(e) => setMethodDetail(type, key, e.target.value)}
                                          placeholder={ph}
                                          className="h-10 border-slate-200 bg-white"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {(type === "credit" || type === "debit") && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-2">
                                      <Label className="text-slate-700">Maquininha / adquirente</Label>
                                      <Input
                                        value={details.providerName || ""}
                                        onChange={(e) => setMethodDetail(type, "providerName", e.target.value)}
                                        placeholder="Stone, PagSeguro, Cielo..."
                                        className="h-10 border-slate-200 bg-white"
                                      />
                                    </div>
                                    <div className="space-y-2">
                                      <Label className="text-slate-700">ID do terminal</Label>
                                      <Input
                                        value={details.terminalId || ""}
                                        onChange={(e) => setMethodDetail(type, "terminalId", e.target.value)}
                                        placeholder="Opcional"
                                        className="h-10 border-slate-200 bg-white"
                                      />
                                    </div>
                                  </div>
                                )}

                                <div className="space-y-2">
                                  <Label className="text-slate-700">Instruções / observações</Label>
                                  <Textarea
                                    value={details.instructions || ""}
                                    onChange={(e) => setMethodDetail(type, "instructions", e.target.value)}
                                    placeholder="Texto exibido no PDV ou para a equipe..."
                                    className="min-h-[72px] border-slate-200 bg-white"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {form.enabledMethodTypes.length === 0 && (
                      <p className="text-sm text-amber-600">Selecione ao menos um método para continuar.</p>
                    )}
                  </div>
                )}

                {step === publicationStepId && (
                  <div className="space-y-4">
                    {!isCustom && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                        <div>
                          <p className="text-sm font-medium text-slate-800">Sandbox / Homologação</p>
                          <p className="text-xs text-slate-500">Desative para ambiente de produção</p>
                        </div>
                        <Switch checked={form.sandbox} onCheckedChange={(v) => setForm((p) => ({ ...p, sandbox: v }))} />
                      </div>
                    )}
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-slate-800">Ativar integração</p>
                        <p className="text-xs text-slate-500">
                          {isCustom
                            ? "Torna estes meios personalizados a fonte ativa no sistema"
                            : "Torna este gateway a fonte única de PIX/cartões no sistema"}
                        </p>
                      </div>
                      <Switch checked={form.isActive} onCheckedChange={(v) => setForm((p) => ({ ...p, isActive: v }))} />
                    </div>
                    {!isCustom && (
                      <div className="space-y-2">
                        <Label className="text-slate-700">Expiração da cobrança PIX (segundos)</Label>
                        <Input
                          type="number"
                          min={60}
                          max={86400}
                          value={form.chargeExpirationSeconds}
                          onChange={(e) => setForm((p) => ({ ...p, chargeExpirationSeconds: e.target.value }))}
                          className="h-11 border-slate-200"
                        />
                      </div>
                    )}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                      <p className="font-medium text-slate-800">Pronto para salvar</p>
                      <p className="mt-1 text-slate-500">
                        {meta.label}
                        {!isCustom ? ` · ${form.sandbox ? "Sandbox" : "Produção"}` : ""} · Métodos:{" "}
                        {form.enabledMethodTypes.map((t) => METHOD_TYPE_LABELS[t] || t).join(", ") || "—"}
                      </p>
                      {isEfi && (
                        <p className="mt-2 text-xs text-slate-500">
                          Após salvar, testamos a API Efí com uma cobrança de R$ 0,01. O /pedir usará esta integração.
                        </p>
                      )}
                      {isCustom && (
                        <p className="mt-2 text-xs text-slate-500">
                          Os meios escolhidos serão sincronizados como formas de pagamento ativas no hotel.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {step === testStep && (
                  <div className="mx-auto max-w-md space-y-5 py-8 text-center">
                    {testing ? (
                      <>
                        <Loader2 className="mx-auto h-10 w-10 animate-spin text-sky-600" />
                        <div>
                          <h3 className="text-lg font-semibold text-slate-900">Testando conexão Efí…</h3>
                          <p className="mt-1 text-sm text-slate-500">
                            Autenticando e criando cobrança de teste (R$ 0,01)
                          </p>
                        </div>
                      </>
                    ) : testResult?.ok ? (
                      <>
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
                          <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                        </div>
                        <div>
                          <h3 className="text-lg font-semibold text-slate-900">Integração em ordem</h3>
                          <p className="mt-1 text-sm text-slate-500">{testResult.message}</p>
                        </div>
                        {testResult.txid && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs">
                            <p className="text-slate-500">txid de teste</p>
                            <p className="mt-1 break-all font-mono text-slate-800">{testResult.txid}</p>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
                          <AlertTriangle className="h-8 w-8 text-amber-500" />
                        </div>
                        <div>
                          <h3 className="text-lg font-semibold text-slate-900">Dados salvos, mas o teste falhou</h3>
                          <p className="mt-1 whitespace-pre-line text-sm text-slate-500">
                            {testResult?.message || "Não foi possível validar a Efí."}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
              {step === testStep ? (
                <>
                  <Button
                    variant="outline"
                    disabled={testing || !savedId}
                    className="border-slate-200"
                    onClick={() => savedId && runEfiTest(savedId)}
                  >
                    {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FlaskConical className="mr-2 h-4 w-4" />}
                    Retestar
                  </Button>
                  <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => close(false)}>
                    Concluir
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    className="border-slate-200 text-slate-700"
                    onClick={() => (step > 1 ? setStep(step - 1) : close(false))}
                  >
                    {step > 1 ? "Voltar" : "Cancelar"}
                  </Button>
                  <div className="flex items-center gap-2">
                    {step < lastWizardStep ? (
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
                        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {loading ? "Salvando..." : isCustom ? "Salvar integração" : "Salvar e testar"}
                        {!loading && <ChevronRight className="ml-1 h-4 w-4" />}
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
