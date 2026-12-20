import { useState, useEffect, useCallback, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Warehouse,
  Settings,
  Bell,
  Barcode,
  Calculator,
  Package,
  AlertTriangle,
  RefreshCw,
  Clock,
  TrendingUp,
  Mail,
  Smartphone,
  FileText,
  QrCode,
  Hash,
  Percent,
  Save,
  ChevronRight,
  ChevronLeft,
  Building2,
} from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface StockConfigModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type StockConfigResponse = {
  id?: string;
  allowNegativeStock?: boolean;
  autoGenerateSKU?: boolean;
  trackExpirationDate?: boolean;
  trackBatchNumber?: boolean;
  defaultUnit?: string;
  defaultUnitId?: string | null;
  stockMethod?: string;
  defaultMinStock?: number;
  defaultMaxStock?: number;
  defaultReorderPoint?: number;
  autoReorder?: boolean;
  reorderLeadTime?: number;
  safetyStockPercent?: number;
  enableLowStockAlert?: boolean;
  enableExpirationAlert?: boolean;
  expirationAlertDays?: number;
  enableReorderAlert?: boolean;
  alertEmail?: boolean;
  alertPush?: boolean;
  alertSMS?: boolean;
  skuPrefix?: string;
  skuDigits?: number;
  enableEAN?: boolean;
  eanPrefix?: string;
  enableQRCode?: boolean;
  qrCodeContent?: string;
  defaultNCM?: string | null;
  defaultCFOP?: string;
  defaultICMS?: number;
  defaultPIS?: number;
  defaultCOFINS?: number;
  defaultIPI?: number;
};

const ALLOWED_UNITS = new Set(["un", "kg", "lt", "mt", "cx", "pc"]);

const WIZARD_STEPS = [
  { id: "general", title: "Geral", description: "Configurações básicas", icon: Settings },
  { id: "levels", title: "Níveis", description: "Estoque e reposição", icon: TrendingUp },
  { id: "alerts", title: "Alertas", description: "Notificações", icon: Bell },
  { id: "coding", title: "Codificação", description: "SKU e códigos", icon: Barcode },
  { id: "fiscal", title: "Fiscal", description: "Tributação", icon: Calculator },
];

const HEADER_IMAGE =
  "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&q=80";

function isConfigPayload(data: unknown): data is StockConfigResponse {
  if (!data || typeof data !== "object") return false;
  const o = data as Record<string, unknown>;
  // Evita tratar o envelope { success, data } como config
  if ("success" in o && "data" in o) return false;
  return "allowNegativeStock" in o || "id" in o || "skuPrefix" in o || "stockMethod" in o;
}

export function StockConfigModal({ open, onOpenChange }: StockConfigModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [properties, setProperties] = useState<{ id: number; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasSavedConfig, setHasSavedConfig] = useState(false);

  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [autoGenerateSKU, setAutoGenerateSKU] = useState(true);
  const [trackExpirationDate, setTrackExpirationDate] = useState(true);
  const [trackBatchNumber, setTrackBatchNumber] = useState(false);
  const [defaultUnitId, setDefaultUnitId] = useState<string | null>(null);
  const [measurementUnits, setMeasurementUnits] = useState<
    Array<{ id: string; code: string; name: string; abbreviation: string }>
  >([]);
  const [stockMethod, setStockMethod] = useState("fifo");

  const [defaultMinStock, setDefaultMinStock] = useState("10");
  const [defaultMaxStock, setDefaultMaxStock] = useState("100");
  const [defaultReorderPoint, setDefaultReorderPoint] = useState("20");
  const [autoReorder, setAutoReorder] = useState(false);
  const [reorderLeadTime, setReorderLeadTime] = useState("7");
  const [safetyStockPercent, setSafetyStockPercent] = useState("15");

  const [enableLowStockAlert, setEnableLowStockAlert] = useState(true);
  const [enableExpirationAlert, setEnableExpirationAlert] = useState(true);
  const [expirationAlertDays, setExpirationAlertDays] = useState("30");
  const [enableReorderAlert, setEnableReorderAlert] = useState(true);
  const [alertEmail, setAlertEmail] = useState(true);
  const [alertPush, setAlertPush] = useState(true);
  const [alertSMS, setAlertSMS] = useState(false);

  const [skuPrefix, setSkuPrefix] = useState("PRD");
  const [skuDigits, setSkuDigits] = useState("6");
  const [enableEAN, setEnableEAN] = useState(true);
  const [eanPrefix, setEanPrefix] = useState("789");
  const [enableQRCode, setEnableQRCode] = useState(true);
  const [qrCodeContent, setQrCodeContent] = useState("sku");

  const [defaultNCM, setDefaultNCM] = useState("");
  const [defaultCFOP, setDefaultCFOP] = useState("5102");
  const [defaultICMS, setDefaultICMS] = useState("18");
  const [defaultPIS, setDefaultPIS] = useState("1.65");
  const [defaultCOFINS, setDefaultCOFINS] = useState("7.6");
  const [defaultIPI, setDefaultIPI] = useState("0");

  const progress = Math.round(((currentStep + 1) / WIZARD_STEPS.length) * 100);

  const resetDefaults = useCallback(() => {
    setHasSavedConfig(false);
    setAllowNegativeStock(false);
    setAutoGenerateSKU(true);
    setTrackExpirationDate(true);
    setTrackBatchNumber(false);
    setDefaultUnitId(null);
    setStockMethod("fifo");
    setDefaultMinStock("10");
    setDefaultMaxStock("100");
    setDefaultReorderPoint("20");
    setAutoReorder(false);
    setReorderLeadTime("7");
    setSafetyStockPercent("15");
    setEnableLowStockAlert(true);
    setEnableExpirationAlert(true);
    setExpirationAlertDays("30");
    setEnableReorderAlert(true);
    setAlertEmail(true);
    setAlertPush(true);
    setAlertSMS(false);
    setSkuPrefix("PRD");
    setSkuDigits("6");
    setEnableEAN(true);
    setEanPrefix("789");
    setEnableQRCode(true);
    setQrCodeContent("sku");
    setDefaultNCM("");
    setDefaultCFOP("5102");
    setDefaultICMS("18");
    setDefaultPIS("1.65");
    setDefaultCOFINS("7.6");
    setDefaultIPI("0");
  }, []);

  const applyConfig = useCallback((data: StockConfigResponse) => {
    setHasSavedConfig(true);
    setAllowNegativeStock(Boolean(data.allowNegativeStock));
    setAutoGenerateSKU(data.autoGenerateSKU !== false);
    setTrackExpirationDate(data.trackExpirationDate !== false);
    setTrackBatchNumber(Boolean(data.trackBatchNumber));
    setDefaultUnitId(data.defaultUnitId != null ? String(data.defaultUnitId) : null);
    setStockMethod(data.stockMethod ?? "fifo");
    setDefaultMinStock(String(data.defaultMinStock ?? 10));
    setDefaultMaxStock(String(data.defaultMaxStock ?? 100));
    setDefaultReorderPoint(String(data.defaultReorderPoint ?? 20));
    setAutoReorder(Boolean(data.autoReorder));
    setReorderLeadTime(String(data.reorderLeadTime ?? 7));
    setSafetyStockPercent(String(data.safetyStockPercent ?? 15));
    setEnableLowStockAlert(data.enableLowStockAlert !== false);
    setEnableExpirationAlert(data.enableExpirationAlert !== false);
    setExpirationAlertDays(String(data.expirationAlertDays ?? 30));
    setEnableReorderAlert(data.enableReorderAlert !== false);
    setAlertEmail(data.alertEmail !== false);
    setAlertPush(data.alertPush !== false);
    setAlertSMS(Boolean(data.alertSMS));
    setSkuPrefix(data.skuPrefix ?? "PRD");
    setSkuDigits(String(data.skuDigits ?? 6));
    setEnableEAN(data.enableEAN !== false);
    setEanPrefix(data.eanPrefix ?? "789");
    setEnableQRCode(data.enableQRCode !== false);
    setQrCodeContent((data.qrCodeContent as string) ?? "sku");
    setDefaultNCM(data.defaultNCM ?? "");
    setDefaultCFOP(data.defaultCFOP ?? "5102");
    setDefaultICMS(String(data.defaultICMS ?? 18));
    setDefaultPIS(String(data.defaultPIS ?? 1.65));
    setDefaultCOFINS(String(data.defaultCOFINS ?? 7.6));
    setDefaultIPI(String(data.defaultIPI ?? 0));
  }, []);

  useEffect(() => {
    if (!open) return;
    setCurrentStep(0);
    api
      .getProperties()
      .then((res) => {
        const data = res.data as { properties?: { id: number; name: string }[] };
        const list = Array.isArray(data?.properties) ? data.properties : [];
        setProperties(list);
        if (list.length > 0) {
          setPropertyId((prev) => prev ?? list[0].id);
        } else {
          setPropertyId(null);
          toast.message("Nenhuma propriedade encontrada", {
            description: "Cadastre uma propriedade antes de configurar o estoque.",
          });
        }
      })
      .catch(() => {
        setProperties([]);
        toast.error("Erro ao carregar propriedades.");
      });

    api
      .getUnitsOfMeasure()
      .then((res) => {
        const data = res.data as {
          unitsOfMeasure?: Array<{
            id: string | number;
            code: string;
            name: string;
            abbreviation?: string;
            symbol?: string;
          }>;
        };
        const list = Array.isArray(data?.unitsOfMeasure) ? data.unitsOfMeasure : [];
        setMeasurementUnits(
          list.map((u) => ({
            id: String(u.id),
            code: u.code,
            name: u.name,
            abbreviation: u.abbreviation || u.symbol || u.code,
          })),
        );
      })
      .catch(() => setMeasurementUnits([]));
  }, [open]);

  useEffect(() => {
    if (!open || !propertyId) return;
    setLoading(true);
    api
      .getStockConfig(propertyId)
      .then((res) => {
        if (!res.success) {
          toast.error(res.error?.message ?? "Erro ao carregar configuração.");
          resetDefaults();
          return;
        }
        if (res.data == null) {
          resetDefaults();
          return;
        }
        if (isConfigPayload(res.data)) {
          applyConfig(res.data);
        } else {
          resetDefaults();
        }
      })
      .catch(() => {
        toast.error("Erro ao carregar configuração.");
        resetDefaults();
      })
      .finally(() => setLoading(false));
  }, [open, propertyId, applyConfig, resetDefaults]);

  const handleSave = async () => {
    if (!propertyId) {
      toast.error("Selecione uma propriedade.");
      return;
    }
    setSaving(true);
    try {
      const selectedUnit = measurementUnits.find((u) => String(u.id) === String(defaultUnitId));
      const unitCode = (selectedUnit?.code || "un").toLowerCase();
      const defaultUnit = (ALLOWED_UNITS.has(unitCode) ? unitCode : "un") as
        | "un"
        | "kg"
        | "lt"
        | "mt"
        | "cx"
        | "pc";

      const res = await api.createOrUpdateStockConfig({
        propertyId,
        allowNegativeStock,
        autoGenerateSKU,
        trackExpirationDate,
        trackBatchNumber,
        defaultUnit,
        defaultUnitId: defaultUnitId ?? undefined,
        stockMethod: stockMethod as "fifo" | "lifo" | "average" | "specific",
        defaultMinStock: parseFloat(defaultMinStock) || 10,
        defaultMaxStock: parseFloat(defaultMaxStock) || 100,
        defaultReorderPoint: parseFloat(defaultReorderPoint) || 20,
        autoReorder,
        reorderLeadTime: parseInt(reorderLeadTime, 10) || 7,
        safetyStockPercent: parseFloat(safetyStockPercent) || 15,
        enableLowStockAlert,
        enableExpirationAlert,
        expirationAlertDays: parseInt(expirationAlertDays, 10) || 30,
        enableReorderAlert,
        enableOverstockAlert: false,
        alertEmail,
        alertPush,
        alertSMS,
        skuPrefix: skuPrefix || "PRD",
        skuDigits: parseInt(skuDigits, 10) || 6,
        enableEAN,
        eanPrefix: eanPrefix || "789",
        enableQRCode,
        qrCodeContent: qrCodeContent as "sku" | "ean" | "url" | "json",
        defaultNCM: defaultNCM || null,
        defaultCFOP: defaultCFOP || "5102",
        defaultICMS: parseFloat(defaultICMS) || 18,
        defaultPIS: parseFloat(defaultPIS) || 1.65,
        defaultCOFINS: parseFloat(defaultCOFINS) || 7.6,
        defaultIPI: parseFloat(defaultIPI) || 0,
      });

      if (!res.success) {
        toast.error(res.error?.message ?? "Erro ao salvar configurações.");
        return;
      }

      setHasSavedConfig(true);
      toast.success("Configurações de estoque salvas.");
      onOpenChange(false);
      setCurrentStep(0);
    } catch {
      toast.error("Erro ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = (next: boolean) => {
    if (!next) {
      onOpenChange(false);
      setTimeout(() => setCurrentStep(0), 200);
    }
  };

  const selectedProperty = properties.find((p) => p.id === propertyId);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 p-4">
        <Label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Propriedade
        </Label>
        <Select
          value={propertyId?.toString() ?? ""}
          onValueChange={(v) => setPropertyId(parseInt(v, 10))}
        >
          <SelectTrigger className="h-10 border-slate-200 bg-white">
            <Building2 className="mr-2 h-4 w-4 text-slate-400" />
            <SelectValue placeholder="Selecione…" />
          </SelectTrigger>
          <SelectContent>
            {properties.map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <LateralSheetStepNav
        steps={WIZARD_STEPS}
        currentIndex={currentStep}
        onStepClick={(i) => setCurrentStep(i)}
      />
      <LateralSheetSummary
        title="Resumo"
        rows={[
          { label: "Propriedade", value: selectedProperty?.name || "—" },
          { label: "Status", value: hasSavedConfig ? "Salva" : "Padrão", emphasis: hasSavedConfig },
          { label: "Etapa", value: `${currentStep + 1}/${WIZARD_STEPS.length}` },
          { label: "SKU", value: `${skuPrefix}-…` },
        ]}
      />
    </div>
  );

  const mobileNav = (
    <div className="flex gap-1 overflow-x-auto px-3 py-2">
      {WIZARD_STEPS.map((s, i) => (
        <button
          key={s.id}
          type="button"
          onClick={() => setCurrentStep(i)}
          className={cn(
            "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium",
            i === currentStep ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
          )}
        >
          {i + 1}. {s.title}
        </button>
      ))}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <Button
        variant="outline"
        className="gap-2 border-slate-200"
        onClick={() => (currentStep === 0 ? handleClose(false) : setCurrentStep((s) => s - 1))}
      >
        <ChevronLeft className="h-4 w-4" />
        {currentStep === 0 ? "Fechar" : "Voltar"}
      </Button>
      {currentStep === WIZARD_STEPS.length - 1 ? (
        <Button
          onClick={() => void handleSave()}
          disabled={saving || !propertyId || loading}
          className="min-w-[160px] gap-2 bg-slate-900 text-white hover:bg-slate-800"
        >
          {saving ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              Salvando…
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Salvar
            </>
          )}
        </Button>
      ) : (
        <Button
          onClick={() => setCurrentStep((s) => s + 1)}
          className="gap-2 bg-slate-900 text-white hover:bg-slate-800"
        >
          Continuar
          <ChevronRight className="h-4 w-4" />
        </Button>
      )}
    </div>
  );

  const toggleRow = (
    title: string,
    desc: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    icon?: ReactNode,
  ) => (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5">
      <div className="flex items-center gap-3">
        {icon ? (
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            {icon}
          </div>
        ) : null}
        <div>
          <p className="text-sm font-medium text-slate-800">{title}</p>
          <p className="text-xs text-slate-500">{desc}</p>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );

  const renderStep = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-20 text-slate-500">
          <RefreshCw className="h-5 w-5 animate-spin" />
          Carregando configuração…
        </div>
      );
    }

    switch (currentStep) {
      case 0:
        return (
          <div className="mx-auto max-w-xl space-y-4">
            {toggleRow(
              "Permitir estoque negativo",
              "Permite vendas mesmo sem saldo",
              allowNegativeStock,
              setAllowNegativeStock,
              <AlertTriangle className="h-4 w-4" />,
            )}
            {toggleRow(
              "Gerar SKU automaticamente",
              "Cria código único ao cadastrar produto",
              autoGenerateSKU,
              setAutoGenerateSKU,
              <Hash className="h-4 w-4" />,
            )}
            {toggleRow(
              "Rastrear validade",
              "Controle de data de vencimento",
              trackExpirationDate,
              setTrackExpirationDate,
              <Clock className="h-4 w-4" />,
            )}
            {toggleRow(
              "Rastrear lote",
              "Controle por número de lote",
              trackBatchNumber,
              setTrackBatchNumber,
              <Package className="h-4 w-4" />,
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-slate-700">Unidade padrão</Label>
                <Select
                  value={defaultUnitId ?? ""}
                  onValueChange={(v) => setDefaultUnitId(v || null)}
                >
                  <SelectTrigger className="h-11 border-slate-200">
                    <SelectValue placeholder="Selecione…" />
                  </SelectTrigger>
                  <SelectContent>
                    {measurementUnits.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} ({u.abbreviation || u.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Método de custeio</Label>
                <Select value={stockMethod} onValueChange={setStockMethod}>
                  <SelectTrigger className="h-11 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fifo">FIFO</SelectItem>
                    <SelectItem value="lifo">LIFO</SelectItem>
                    <SelectItem value="average">Custo médio</SelectItem>
                    <SelectItem value="specific">Custo específico</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        );

      case 1:
        return (
          <div className="mx-auto max-w-xl space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "Estoque mínimo", value: defaultMinStock, set: setDefaultMinStock, hint: "Alerta crítico" },
                { label: "Ponto reposição", value: defaultReorderPoint, set: setDefaultReorderPoint, hint: "Dispara pedido" },
                { label: "Estoque máximo", value: defaultMaxStock, set: setDefaultMaxStock, hint: "Limite" },
              ].map((f) => (
                <div key={f.label} className="rounded-xl border border-slate-200 bg-white p-4">
                  <Label className="text-slate-700">{f.label}</Label>
                  <Input
                    type="number"
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                    className="mt-2 h-11 border-slate-200"
                  />
                  <p className="mt-2 text-xs text-slate-400">{f.hint}</p>
                </div>
              ))}
            </div>
            {toggleRow(
              "Reposição automática",
              "Gera pedido de compra ao atingir o ponto",
              autoReorder,
              setAutoReorder,
              <RefreshCw className="h-4 w-4" />,
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-slate-700">Lead time (dias)</Label>
                <Input
                  type="number"
                  value={reorderLeadTime}
                  onChange={(e) => setReorderLeadTime(e.target.value)}
                  className="h-11 border-slate-200"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Estoque de segurança (%)</Label>
                <div className="relative">
                  <Input
                    type="number"
                    value={safetyStockPercent}
                    onChange={(e) => setSafetyStockPercent(e.target.value)}
                    className="h-11 border-slate-200 pr-10"
                  />
                  <Percent className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="mx-auto max-w-xl space-y-5">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tipos de alerta
              </p>
              <div className="space-y-3">
                {toggleRow("Estoque baixo", "Quando atingir o mínimo", enableLowStockAlert, setEnableLowStockAlert)}
                {toggleRow(
                  "Produtos vencendo",
                  "Antes da data de validade",
                  enableExpirationAlert,
                  setEnableExpirationAlert,
                )}
                {enableExpirationAlert ? (
                  <div className="space-y-2 pl-1">
                    <Label className="text-slate-700">Dias antes do vencimento</Label>
                    <Input
                      type="number"
                      value={expirationAlertDays}
                      onChange={(e) => setExpirationAlertDays(e.target.value)}
                      className="h-11 border-slate-200"
                    />
                  </div>
                ) : null}
                {toggleRow(
                  "Ponto de reposição",
                  "Quando atingir o nível de reposição",
                  enableReorderAlert,
                  setEnableReorderAlert,
                )}
              </div>
            </div>
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Canais
              </p>
              <div className="space-y-3">
                {toggleRow("E-mail", "Alertas por e-mail", alertEmail, setAlertEmail, <Mail className="h-4 w-4" />)}
                {toggleRow(
                  "Push",
                  "Notificação no navegador",
                  alertPush,
                  setAlertPush,
                  <Bell className="h-4 w-4" />,
                )}
                {toggleRow(
                  "SMS",
                  "Alertas críticos",
                  alertSMS,
                  setAlertSMS,
                  <Smartphone className="h-4 w-4" />,
                )}
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="mx-auto max-w-xl space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <Hash className="h-4 w-4 text-slate-500" />
                SKU
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-slate-700">Prefixo</Label>
                  <Input
                    value={skuPrefix}
                    onChange={(e) => setSkuPrefix(e.target.value.toUpperCase())}
                    className="h-11 border-slate-200 uppercase"
                    maxLength={5}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-700">Dígitos</Label>
                  <Select value={skuDigits} onValueChange={setSkuDigits}>
                    <SelectTrigger className="h-11 border-slate-200">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="4">4 dígitos</SelectItem>
                      <SelectItem value="5">5 dígitos</SelectItem>
                      <SelectItem value="6">6 dígitos</SelectItem>
                      <SelectItem value="8">8 dígitos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-sm text-slate-700">
                Ex.: {skuPrefix}-{"0".repeat(Math.max(0, parseInt(skuDigits, 10) - 1))}1
              </div>
            </div>

            <div className="space-y-3">
              {toggleRow("EAN-13", "Código de barras padrão", enableEAN, setEnableEAN, <Barcode className="h-4 w-4" />)}
              {enableEAN ? (
                <div className="space-y-2">
                  <Label className="text-slate-700">Prefixo EAN (país)</Label>
                  <Input
                    value={eanPrefix}
                    onChange={(e) => setEanPrefix(e.target.value)}
                    className="h-11 border-slate-200"
                    maxLength={3}
                  />
                  <p className="text-xs text-slate-400">789 = Brasil</p>
                </div>
              ) : null}
              {toggleRow(
                "QR Code",
                "Gerar QR para produtos",
                enableQRCode,
                setEnableQRCode,
                <QrCode className="h-4 w-4" />,
              )}
              {enableQRCode ? (
                <div className="space-y-2">
                  <Label className="text-slate-700">Conteúdo do QR</Label>
                  <Select value={qrCodeContent} onValueChange={setQrCodeContent}>
                    <SelectTrigger className="h-11 border-slate-200">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sku">SKU</SelectItem>
                      <SelectItem value="ean">EAN</SelectItem>
                      <SelectItem value="url">URL</SelectItem>
                      <SelectItem value="json">JSON</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>
        );

      case 4:
        return (
          <div className="mx-auto max-w-xl space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <FileText className="h-4 w-4 text-slate-500" />
                Classificação
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">NCM padrão</Label>
                <Input
                  value={defaultNCM}
                  onChange={(e) => setDefaultNCM(e.target.value)}
                  className="h-11 border-slate-200"
                  placeholder="0000.00.00"
                  maxLength={10}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">CFOP padrão</Label>
                <Select value={defaultCFOP} onValueChange={setDefaultCFOP}>
                  <SelectTrigger className="h-11 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5102">5102 — Venda (dentro UF)</SelectItem>
                    <SelectItem value="5405">5405 — Venda ST</SelectItem>
                    <SelectItem value="6102">6102 — Venda (fora UF)</SelectItem>
                    <SelectItem value="6108">6108 — Não contribuinte</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <Percent className="h-4 w-4 text-slate-500" />
                Alíquotas (%)
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "ICMS", value: defaultICMS, set: setDefaultICMS },
                  { label: "IPI", value: defaultIPI, set: setDefaultIPI },
                  { label: "PIS", value: defaultPIS, set: setDefaultPIS },
                  { label: "COFINS", value: defaultCOFINS, set: setDefaultCOFINS },
                ].map((f) => (
                  <div key={f.label} className="space-y-2">
                    <Label className="text-slate-700">{f.label}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      className="h-11 border-slate-200"
                    />
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-400">Carga tributária estimada</p>
                <p className="text-2xl font-semibold text-slate-900">
                  {(
                    parseFloat(defaultICMS || "0") +
                    parseFloat(defaultIPI || "0") +
                    parseFloat(defaultPIS || "0") +
                    parseFloat(defaultCOFINS || "0")
                  ).toFixed(2)}
                  %
                </p>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={handleClose}
      title="Configuração de Estoque"
      subtitle={`${WIZARD_STEPS[currentStep].title} — ${WIZARD_STEPS[currentStep].description}`}
      badge="Cadastros"
      badgeIcon={Warehouse}
      headerImage={HEADER_IMAGE}
      progress={progress}
      headerMeta={`Etapa ${currentStep + 1} de ${WIZARD_STEPS.length} — ${progress}%`}
      sidebar={sidebar}
      mobileNav={mobileNav}
      footer={footer}
      contentClassName="px-4 py-5 sm:px-8 sm:py-6"
      maxWidthClass="sm:max-w-5xl"
    >
      {renderStep()}
    </LateralSheet>
  );
}
