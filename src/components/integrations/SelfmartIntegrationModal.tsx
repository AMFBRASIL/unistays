import { useEffect, useState } from "react";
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
  CheckCircle2,
  Key,
  Loader2,
  ShieldAlert,
  ShoppingBag,
  Store,
  Wifi,
} from "lucide-react";
import { saveSelfmartConfig, loadSelfmartConfig, type SelfmartConfig } from "@/lib/selfmart";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface SelfmartIntegrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (config: SelfmartConfig) => void;
}

interface SelfmartTestResult {
  reachable: boolean;
  authenticated: boolean;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  message: string;
}

const STEPS: LateralSheetStep[] = [
  { id: "access", title: "Acesso", description: "Teste a API e a chave primeiro", icon: Key },
  { id: "status", title: "Ativação", description: "Liga o painel Selfmart", icon: Store },
  { id: "review", title: "Revisão", description: "Confira e salve", icon: CheckCircle2 },
];

export function SelfmartIntegrationModal({
  open,
  onOpenChange,
  onSaved,
}: SelfmartIntegrationModalProps) {
  const [config, setConfig] = useState<SelfmartConfig>(loadSelfmartConfig());
  const [step, setStep] = useState(0);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<SelfmartTestResult | null>(null);

  useEffect(() => {
    if (open) {
      setConfig(loadSelfmartConfig());
      setStep(0);
      setTesting(false);
      setTestResult(null);
    }
  }, [open]);

  const updateField = (field: keyof SelfmartConfig, value: string | boolean) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
    if (field === "baseUrl" || field === "apiToken") {
      setTestResult(null);
    }
  };

  const handleTest = async () => {
    if (!config.baseUrl.trim() || !config.apiToken.trim()) {
      toast.error("Informe a URL e o token antes de testar");
      return;
    }
    setTesting(true);
    try {
      const res = await api.testSelfmartConnection({
        baseUrl: config.baseUrl,
        apiToken: config.apiToken,
      });
      if (!res.success || !res.data) {
        const message = res.error?.message || "Não foi possível testar a API Selfmart";
        setTestResult({
          reachable: false,
          authenticated: false,
          ok: false,
          status: null,
          latencyMs: 0,
          message,
        });
        toast.error(message);
        return;
      }
      setTestResult(res.data);
      if (res.data.ok) toast.success(res.data.message);
      else toast.error(res.data.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao testar a API Selfmart";
      setTestResult({
        reachable: false,
        authenticated: false,
        ok: false,
        status: null,
        latencyMs: 0,
        message,
      });
      toast.error(message);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    saveSelfmartConfig(config);
    toast.success("Integração Selfmart salva com sucesso");
    onSaved?.(config);
    onOpenChange(false);
  };

  const progress = Math.round(((step + 1) / STEPS.length) * 100);
  const testLabel = !testResult
    ? "Pendente"
    : testResult.ok
      ? "OK"
      : !testResult.reachable
        ? "Inacessível"
        : !testResult.authenticated
          ? "Chave recusada"
          : "Falhou";

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Selfmart"
      subtitle={STEPS[step]?.description}
      badge="Integrações"
      badgeIcon={ShoppingBag}
      progress={progress}
      headerMeta={`Etapa ${step + 1} de ${STEPS.length} — ${progress}%`}
      headerImage={INTEGRATION_HEADER_IMAGE}
      contentClassName="px-4 py-5 sm:px-6"
      sidebar={
        <>
          <LateralSheetStepNav steps={STEPS} currentIndex={step} onStepClick={setStep} />
          <LateralSheetSummary
            rows={[
              { label: "Status", value: config.enabled ? "Ativa" : "Desligada" },
              { label: "Token", value: config.apiToken ? "Informado" : "Pendente" },
              { label: "Teste", value: testLabel, emphasis: true },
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
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button variant="outline" onClick={() => setStep((s) => s - 1)}>
                Voltar
              </Button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <Button className="bg-slate-900 hover:bg-slate-800" onClick={() => setStep((s) => s + 1)}>
                Continuar
              </Button>
            ) : (
              <Button className="bg-slate-900 hover:bg-slate-800" onClick={handleSave}>
                Salvar
              </Button>
            )}
          </div>
        </div>
      }
    >
      {step === 0 ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="font-medium text-slate-900">Teste antes de ativar</p>
            <p className="mt-1 text-sm text-slate-500">
              Confira se a API responde em JSON e se o token Bearer é aceito. O teste sai pelo servidor do Unistays.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <Label htmlFor="selfmart-base-url">Base URL</Label>
            <Input
              id="selfmart-base-url"
              className="mt-2 h-11 rounded-xl"
              value={config.baseUrl}
              onChange={(e) => updateField("baseUrl", e.target.value)}
              placeholder="https://app.selfmart.com.br/api"
            />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <Label htmlFor="selfmart-api-token">Token Bearer</Label>
            <Input
              id="selfmart-api-token"
              type="password"
              className="mt-2 h-11 rounded-xl"
              value={config.apiToken}
              onChange={(e) => updateField("apiToken", e.target.value)}
              placeholder="MASTER_KEY_..."
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-11 gap-2 rounded-xl"
            onClick={() => void handleTest()}
            disabled={testing}
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
            {testing ? "Testando API..." : "Testar API e chave"}
          </Button>
          {testResult ? (
            <div
              className={cn(
                "rounded-2xl border p-4",
                testResult.ok
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-amber-200 bg-amber-50",
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "rounded-xl p-2",
                    testResult.ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700",
                  )}
                >
                  {testResult.ok ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{testResult.message}</p>
                  <div className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-3">
                    <span>API: {testResult.reachable ? "acessível" : "inacessível"}</span>
                    <span>Chave: {testResult.authenticated ? "válida" : "não validada"}</span>
                    <span>
                      {testResult.status != null ? `HTTP ${testResult.status}` : "sem resposta"}
                      {testResult.latencyMs ? ` · ${testResult.latencyMs} ms` : ""}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 1 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-slate-900">Habilitar Selfmart</p>
              <p className="mt-1 text-sm text-slate-500">
                Ativa somente a página de relatório em <code>/selfmart</code>. O motor de reservas permanece igual.
              </p>
            </div>
            <Switch checked={config.enabled} onCheckedChange={(value) => updateField("enabled", value)} />
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Integração</span>
            <span className="font-medium">{config.enabled ? "Ativa" : "Desligada"}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Base URL</span>
            <span className="max-w-[60%] truncate font-medium">{config.baseUrl || "—"}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Token</span>
            <span className="font-medium">{config.apiToken ? "Informado" : "Não informado"}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Último teste</span>
            <span className="font-medium">{testResult?.message || "Ainda não testado"}</span>
          </div>
        </div>
      ) : null}
    </LateralSheet>
  );
}
