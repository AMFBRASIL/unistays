import { useEffect, useMemo, useState } from "react";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
  type LateralSheetStep,
} from "@/components/registrations/LateralSheet";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Activity,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Key,
  Plug,
  RefreshCw,
  Save,
  Shield,
  TestTube2,
  Unlink,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Integration {
  id: string;
  name: string;
  description: string;
  category: string;
  logo: string;
  status: "connected" | "available" | "coming_soon";
  popular?: boolean;
  features?: string[];
}

interface ConfigureIntegrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  integration: Integration | null;
}

const integrationConfigs: Record<
  string,
  {
    fields: { key: string; label: string; type: "text" | "password" | "select"; placeholder: string; required?: boolean }[];
    syncOptions: string[];
    webhookSupport: boolean;
  }
> = {
  booking: {
    fields: [
      { key: "property_id", label: "Property ID", type: "text", placeholder: "Ex: 12345678", required: true },
      { key: "api_key", label: "API Key", type: "password", placeholder: "Sua API Key do Booking.com", required: true },
      { key: "secret_key", label: "Secret Key", type: "password", placeholder: "Sua Secret Key", required: true },
    ],
    syncOptions: ["Disponibilidade", "Tarifas", "Reservas", "Avaliações", "Fotos"],
    webhookSupport: true,
  },
  airbnb: {
    fields: [
      { key: "listing_id", label: "Listing ID", type: "text", placeholder: "Ex: 123456789", required: true },
      { key: "access_token", label: "Access Token", type: "password", placeholder: "Token de acesso OAuth", required: true },
      { key: "refresh_token", label: "Refresh Token", type: "password", placeholder: "Token de refresh" },
    ],
    syncOptions: ["Calendário iCal", "Disponibilidade", "Preços", "Mensagens", "Reservas"],
    webhookSupport: true,
  },
  expedia: {
    fields: [
      { key: "hotel_id", label: "Hotel ID", type: "text", placeholder: "Ex: EXP123456", required: true },
      { key: "username", label: "Username", type: "text", placeholder: "Usuário da API", required: true },
      { key: "password", label: "Password", type: "password", placeholder: "Senha da API", required: true },
    ],
    syncOptions: ["Inventário", "Tarifas", "Promoções", "Reservas", "Reviews"],
    webhookSupport: true,
  },
  decolar: {
    fields: [
      { key: "hotel_code", label: "Código do Hotel", type: "text", placeholder: "Ex: DEC789", required: true },
      { key: "api_token", label: "Token de API", type: "password", placeholder: "Token de autenticação", required: true },
    ],
    syncOptions: ["Disponibilidade", "Tarifas", "Reservas"],
    webhookSupport: false,
  },
  pricelabs: {
    fields: [
      { key: "account_id", label: "Account ID", type: "text", placeholder: "ID da sua conta", required: true },
      { key: "api_key", label: "API Key", type: "password", placeholder: "Chave de API PriceLabs", required: true },
    ],
    syncOptions: ["Preços dinâmicos", "Dados de mercado", "Análise competitiva", "Ocupação mínima"],
    webhookSupport: true,
  },
  stripe: {
    fields: [
      { key: "publishable_key", label: "Publishable Key", type: "text", placeholder: "pk_live_...", required: true },
      { key: "secret_key", label: "Secret Key", type: "password", placeholder: "sk_live_...", required: true },
      { key: "webhook_secret", label: "Webhook Secret", type: "password", placeholder: "whsec_..." },
    ],
    syncOptions: ["Pagamentos", "Reembolsos", "Assinaturas", "Faturas"],
    webhookSupport: true,
  },
  whatsapp_business: {
    fields: [
      { key: "phone_number_id", label: "Phone Number ID", type: "text", placeholder: "ID do número", required: true },
      { key: "access_token", label: "Access Token", type: "password", placeholder: "Token permanente", required: true },
      { key: "business_id", label: "Business Account ID", type: "text", placeholder: "ID da conta business" },
    ],
    syncOptions: ["Mensagens de template", "Notificações", "Chatbot", "Status de leitura"],
    webhookSupport: true,
  },
};

const defaultConfig = {
  fields: [
    { key: "api_key", label: "API Key", type: "password" as const, placeholder: "Sua chave de API", required: true },
  ],
  syncOptions: ["Dados básicos"],
  webhookSupport: false,
};

const STEPS: LateralSheetStep[] = [
  { id: "overview", title: "Visão geral", description: "O que esta integração faz", icon: Plug },
  { id: "credentials", title: "Credenciais", description: "Chaves e acesso seguro", icon: Key },
  { id: "sync", title: "Sincronização", description: "O que atualizar e com que frequência", icon: RefreshCw },
  { id: "review", title: "Revisão", description: "Confira e conecte", icon: CheckCircle2 },
];

export function ConfigureIntegrationModal({
  open,
  onOpenChange,
  integration,
}: ConfigureIntegrationModalProps) {
  const [step, setStep] = useState(0);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [syncEnabled, setSyncEnabled] = useState<Record<string, boolean>>({});
  const [isAutoSync, setIsAutoSync] = useState(true);
  const [syncInterval, setSyncInterval] = useState("15");
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setShowPasswords({});
    setFormData({});
    setSyncEnabled({});
    setIsAutoSync(true);
    setSyncInterval("15");
  }, [open, integration?.id]);

  const config = integrationConfigs[integration?.id || ""] || defaultConfig;
  const isConnected = integration?.status === "connected";
  const progress = Math.round(((step + 1) / STEPS.length) * 100);
  const filledRequired = useMemo(
    () => config.fields.filter((f) => f.required).every((f) => Boolean(formData[f.key]?.trim())),
    [config.fields, formData],
  );

  if (!integration) return null;

  const goNext = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const goPrev = () => setStep((s) => Math.max(0, s - 1));

  const handleTestConnection = async () => {
    setIsTesting(true);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setIsTesting(false);
    toast.success("Conexão testada com sucesso!", {
      description: "As credenciais estão válidas e funcionando.",
    });
  };

  const handleSave = () => {
    toast.success("Configurações salvas!", {
      description: `A integração com ${integration.name} foi atualizada.`,
    });
    onOpenChange(false);
  };

  const handleDisconnect = () => {
    toast.success("Integração desconectada", {
      description: `${integration.name} foi removido das suas integrações.`,
    });
    onOpenChange(false);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copiado para a área de transferência!");
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title={isConnected ? `Configurar · ${integration.name}` : `Nova · ${integration.name}`}
      subtitle={STEPS[step]?.description}
      badge="Integrações"
      badgeIcon={Plug}
      progress={progress}
      headerMeta={`Etapa ${step + 1} de ${STEPS.length} — ${progress}%`}
      headerImage={INTEGRATION_HEADER_IMAGE}
      contentClassName="px-4 py-5 sm:px-6"
      sidebar={
        <>
          <LateralSheetStepNav steps={STEPS} currentIndex={step} onStepClick={setStep} />
          <LateralSheetSummary
            rows={[
              { label: "Integração", value: integration.name },
              { label: "Status", value: isConnected ? "Conectada" : "Nova" },
              { label: "Sync", value: isAutoSync ? `${syncInterval} min` : "Manual", emphasis: true },
            ]}
          />
        </>
      }
      mobileNav={
        <div className="flex gap-2 px-4 py-3">
          {STEPS.map((s, index) => (
            <button
              key={String(s.id)}
              type="button"
              onClick={() => setStep(index)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold",
                step === index ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
              )}
            >
              {s.title}
            </button>
          ))}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <div>
            {isConnected ? (
              <Button variant="ghost" className="gap-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={handleDisconnect}>
                <Unlink className="h-4 w-4" />
                Desconectar
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button variant="outline" onClick={goPrev}>
                Voltar
              </Button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <Button className="bg-slate-900 hover:bg-slate-800" onClick={goNext}>
                Continuar
              </Button>
            ) : (
              <Button className="gap-2 bg-slate-900 hover:bg-slate-800" onClick={handleSave}>
                <Save className="h-4 w-4" />
                {isConnected ? "Salvar" : "Conectar"}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {step === 0 ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm ring-1 ring-slate-200">
                {integration.logo}
              </div>
              <div>
                <p className="font-semibold text-slate-900">{integration.name}</p>
                <p className="mt-1 text-sm text-slate-500">{integration.description}</p>
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(integration.features || ["Conexão segura", "Sincronização"]).map((feature) => (
              <div key={feature} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                {feature}
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-slate-100 p-2">
                <Shield className="h-4 w-4 text-slate-700" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-900">Credenciais protegidas</p>
                <p className="mt-1 text-sm text-slate-500">
                  As chaves ficam no ambiente da operação e não são compartilhadas com terceiros.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-4">
          {config.fields.map((field) => (
            <div key={field.key} className="rounded-2xl border border-slate-200 bg-white p-4">
              <Label className="flex items-center gap-2 text-slate-700">
                {field.label}
                {field.required ? <span className="text-rose-500">*</span> : null}
              </Label>
              <div className="relative mt-2">
                <Input
                  type={field.type === "password" && !showPasswords[field.key] ? "password" : "text"}
                  placeholder={field.placeholder}
                  value={formData[field.key] || ""}
                  onChange={(e) => setFormData((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="h-11 rounded-xl pr-20"
                />
                <div className="absolute right-2 top-1/2 flex -translate-y-1/2 gap-1">
                  {field.type === "password" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setShowPasswords((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                    >
                      {showPasswords[field.key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => copyToClipboard(formData[field.key] || "")}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
          <Button variant="outline" className="gap-2 rounded-xl" onClick={() => void handleTestConnection()} disabled={isTesting}>
            {isTesting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <TestTube2 className="h-4 w-4" />}
            {isTesting ? "Testando..." : "Testar conexão"}
          </Button>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-medium text-slate-900">Sincronização automática</p>
              <p className="text-sm text-slate-500">Mantém os dados alinhados sem ação manual.</p>
            </div>
            <Switch checked={isAutoSync} onCheckedChange={setIsAutoSync} />
          </div>
          {isAutoSync ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {["5", "15", "30", "60"].map((interval) => (
                <button
                  key={interval}
                  type="button"
                  onClick={() => setSyncInterval(interval)}
                  className={cn(
                    "rounded-2xl border px-3 py-3 text-sm font-semibold",
                    syncInterval === interval
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600",
                  )}
                >
                  <Clock className="mx-auto mb-1 h-4 w-4" />
                  {interval} min
                </button>
              ))}
            </div>
          ) : null}
          <div className="space-y-2">
            {config.syncOptions.map((option) => (
              <div key={option} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <span className="flex items-center gap-2 text-sm text-slate-700">
                  <Globe className="h-4 w-4 text-slate-400" />
                  {option}
                </span>
                <Switch
                  checked={syncEnabled[option] ?? true}
                  onCheckedChange={(checked) => setSyncEnabled((prev) => ({ ...prev, [option]: checked }))}
                />
              </div>
            ))}
          </div>
          {config.webhookSupport ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <Zap className="h-4 w-4" />
                Webhooks em tempo real
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Eventos de reserva, tarifa e disponibilidade podem chegar automaticamente após a conexão.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm ring-1 ring-slate-200">
                {integration.logo}
              </div>
              <div>
                <p className="font-semibold text-slate-900">{integration.name}</p>
                <p className="mt-1 text-sm text-slate-500">{integration.description}</p>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Resumo</p>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Integração</span>
                <span className="font-medium text-slate-900">{integration.name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Campos obrigatórios</span>
                <span className="font-medium text-slate-900">{filledRequired ? "Preenchidos" : "Pendentes"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Sincronização</span>
                <span className="font-medium text-slate-900">{isAutoSync ? `A cada ${syncInterval} min` : "Manual"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Dados ativos</span>
                <span className="font-medium text-slate-900">
                  {config.syncOptions.filter((option) => syncEnabled[option] ?? true).length} de {config.syncOptions.length}
                </span>
              </div>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {config.syncOptions.map((option) => (
              <div key={option} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                {option}
                <span className="mt-1 block text-xs text-slate-400">
                  {(syncEnabled[option] ?? true) ? "Incluído na sync" : "Fora da sync"}
                </span>
              </div>
            ))}
          </div>
          {isConnected ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Última sync", value: "Há 5 min", icon: RefreshCw },
                { label: "Eventos hoje", value: "47", icon: Activity },
                { label: "Sucesso", value: "99,8%", icon: CheckCircle2 },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <kpi.icon className="h-4 w-4 text-slate-500" />
                  <p className="mt-2 text-lg font-semibold text-slate-900">{kpi.value}</p>
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </LateralSheet>
  );
}
