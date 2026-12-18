import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";

export type PaymentProviderCode = "efi" | "cielo" | "stripe" | "mercadopago" | "other";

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
}

interface PaymentIntegrationFormLateralProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider?: PaymentProviderCode;
  initialData?: PaymentIntegrationRow | null;
  onSuccess?: () => void;
}

const PROVIDER_META: Record<string, { label: string; desc: string }> = {
  efi: { label: "Efí Pay", desc: "PIX dinâmico via API Efí (Gerencianet)" },
  cielo: { label: "Cielo", desc: "Cartões e PIX (em breve)" },
  stripe: { label: "Stripe", desc: "Em breve" },
  mercadopago: { label: "Mercado Pago", desc: "Em breve" },
  other: { label: "Outro", desc: "Provedor genérico" },
};

const steps = [
  { id: 1, title: "Identificação", desc: "Provedor e nome da integração", icon: FileText },
  { id: 2, title: "Credenciais", desc: "Client ID, Secret e chave PIX", icon: KeyRound },
  { id: 3, title: "Certificado", desc: "Upload do arquivo .p12", icon: Shield },
  { id: 4, title: "Publicação", desc: "Ambiente e ativação", icon: Settings2 },
  { id: 5, title: "Teste", desc: "Validar conexão com a Efí", icon: FlaskConical },
];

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
  });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setMaxReach(isEdit ? 4 : 1);
    setCertFileName(null);
    setSavedId(initialData?.id ?? null);
    setTestResult(null);
    setTesting(false);
    if (initialData) {
      const hasSecret = !!(initialData.clientSecret && String(initialData.clientSecret).trim());
      const hasCertPass = !!(initialData.certificatePassword && String(initialData.certificatePassword).trim());
      setForm({
        provider: (initialData.provider as PaymentProviderCode) || provider,
        name: initialData.name || PROVIDER_META[initialData.provider]?.label || "Integração",
        clientId: initialData.clientId || "",
        // Máscara visual: secret já cadastrado (API devolve "***")
        clientSecret: hasSecret ? SECRET_PLACEHOLDER : "",
        pixKey: initialData.pixKey || "",
        certificatePath: initialData.certificatePath || "",
        certificatePassword: hasCertPass ? SECRET_PLACEHOLDER : "",
        sandbox: initialData.sandbox !== false,
        isActive: initialData.isActive !== false,
        chargeExpirationSeconds: String(initialData.chargeExpirationSeconds || 3600),
      });
      if (initialData.certificatePath || initialData.hasCertificate) {
        setCertFileName(initialData.certificatePath?.split("/").pop() || "Certificado carregado");
      }
    } else {
      const meta = PROVIDER_META[provider];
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
      });
    }
  }, [open, initialData, provider, isEdit]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  const meta = PROVIDER_META[form.provider] || PROVIDER_META.other;
  const wizardSteps = steps.slice(0, 4);
  const progress = step >= 5 ? 100 : Math.round((step / wizardSteps.length) * 100);
  const isEfi = form.provider === "efi";
  const currentStep = steps[Math.min(step, 5) - 1];

  const close = (v: boolean) => {
    if (!v) onOpenChange(false);
    else onOpenChange(true);
  };

  const canNext = () => {
    if (step === 1) return !!form.name.trim() && !!form.provider;
    if (step === 2) {
      if (!isEfi) return true;
      return !!form.clientId.trim() && (!!form.clientSecret.trim() || isEdit) && !!form.pixKey.trim();
    }
    if (step === 3) {
      if (!isEfi) return true;
      return !!form.certificatePath || isEdit;
    }
    return true;
  };

  const goNext = () => {
    if (!canNext()) {
      toast.error("Preencha os campos obrigatórios desta etapa");
      return;
    }
    const next = Math.min(4, step + 1);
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

    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        provider: form.provider,
        name: form.name.trim(),
        isActive: form.isActive,
        sandbox: form.sandbox,
        clientId: form.clientId.trim(),
        pixKey: form.pixKey.trim() || null,
        certificatePath: form.certificatePath || null,
        chargeExpirationSeconds: parseInt(form.chargeExpirationSeconds, 10) || 3600,
      };
      const secretVal = form.clientSecret.trim();
      if (secretVal && secretVal !== SECRET_PLACEHOLDER && secretVal !== "***") {
        payload.clientSecret = secretVal;
      }
      const certPass = form.certificatePassword.trim();
      if (certPass && certPass !== SECRET_PLACEHOLDER && certPass !== "***") {
        payload.certificatePassword = certPass;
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
          setMaxReach(5);
          setStep(5);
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
                {step >= 5
                  ? "Teste — Validar conexão com a Efí"
                  : `${currentStep.title} — ${currentStep.desc}`}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-slate-300">
                  {step >= 5 ? "Etapa final" : `Etapa ${step} de ${wizardSteps.length}`} — {progress}%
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
              {(step >= 5 ? steps : wizardSteps).map((s) => {
                const done = s.id < step || (step >= 5 && s.id <= 4);
                const cur = s.id === step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={s.id > maxReach || (step >= 5 && s.id < 5)}
                    onClick={() => step < 5 && setStep(s.id)}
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
                  <span className="font-medium text-slate-800">{form.sandbox ? "Sandbox" : "Produção"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Certificado</span>
                  <span className="font-medium text-slate-800">{form.certificatePath ? "OK" : "—"}</span>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="text-slate-500">Status</span>
                  <span className={cn("font-semibold", form.isActive ? "text-sky-600" : "text-slate-500")}>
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
                {step < 5 && (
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
                        placeholder="Ex: Efí Produção"
                        className="h-11 border-slate-200 bg-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-slate-700">Provedor</Label>
                      <div className="grid grid-cols-2 gap-3">
                        {(["efi", "cielo", "mercadopago", "stripe"] as PaymentProviderCode[]).map((code) => {
                          const selected = form.provider === code;
                          const info = PROVIDER_META[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  provider: code,
                                  name: p.name === PROVIDER_META[p.provider]?.label ? info.label : p.name,
                                }))
                              }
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
                              <Building2 className={cn("mb-2 h-5 w-5", selected ? "text-sky-600" : "text-slate-400")} />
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

                {step === 2 && (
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

                {step === 3 && (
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

                {step === 4 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-slate-800">Sandbox / Homologação</p>
                        <p className="text-xs text-slate-500">Desative para ambiente de produção</p>
                      </div>
                      <Switch checked={form.sandbox} onCheckedChange={(v) => setForm((p) => ({ ...p, sandbox: v }))} />
                    </div>
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-slate-800">Ativar integração</p>
                        <p className="text-xs text-slate-500">Usar este gateway no PIX dinâmico</p>
                      </div>
                      <Switch checked={form.isActive} onCheckedChange={(v) => setForm((p) => ({ ...p, isActive: v }))} />
                    </div>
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
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                      <p className="font-medium text-slate-800">Pronto para salvar</p>
                      <p className="mt-1 text-slate-500">
                        {meta.label} · {form.sandbox ? "Sandbox" : "Produção"} · Certificado{" "}
                        {form.certificatePath || certFileName ? "OK" : "pendente"}
                      </p>
                      {isEfi && (
                        <p className="mt-2 text-xs text-slate-500">
                          Após salvar, testamos a API Efí com uma cobrança de R$ 0,01.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {step === 5 && (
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
              {step === 5 ? (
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
                    {step < 4 ? (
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
                        {loading ? "Salvando..." : "Salvar e testar"}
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
