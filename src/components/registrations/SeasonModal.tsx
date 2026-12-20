import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Calendar,
  Sun,
  Snowflake,
  Leaf,
  Flower2,
  PartyPopper,
  Check,
  ArrowRight,
  ArrowLeft,
  Percent,
  Moon,
  Settings,
  Image,
  Sparkles,
  TrendingUp,
  TrendingDown,
  CheckCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";

/** Tipo da API (backend usa medium, UI usa regular) */
const apiTypeToForm = (t: string) => (t === "medium" ? "regular" : t);
const formTypeToApi = (t: string) => (t === "regular" ? "medium" : t);

/** Normaliza data da API (ISO string ou Date) para YYYY-MM-DD para input type="date" */
function toDateInputValue(value: string | Date | null | undefined): string {
  if (value == null || value === "") return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Dados de temporada para edição (lista ou getById) */
export interface SeasonFormData {
  id: number;
  propertyId: number;
  code: string;
  name: string;
  type: string;
  startDate: string;
  endDate: string;
  priceMultiplier: number;
  description?: string | null;
  status: string;
}

interface SeasonModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Dados para edição; se não informado, modo criação */
  initialData?: SeasonFormData | null;
  /** Chamado após criar/atualizar com sucesso */
  onSuccess?: () => void;
  /** Compatibilidade: objeto season antigo (id string etc.) */
  season?: {
    id: string;
    name: string;
    type: string;
    startDate: string;
    endDate: string;
    priceAdjustment: number;
    minNights: number;
    status: string;
    description: string;
    image: string;
  } | null;
}

const steps = [
  { id: 1, title: "Tipo", description: "Categoria da temporada", icon: Sun },
  { id: 2, title: "Período", description: "Datas e duração", icon: Calendar },
  { id: 3, title: "Preços", description: "Ajustes tarifários", icon: Percent },
  { id: 4, title: "Detalhes", description: "Informações adicionais", icon: Settings },
];

const seasonTypes = [
  {
    id: "high",
    name: "Alta Temporada",
    description: "Períodos de alta demanda como férias e verão",
    icon: Sun,
    image: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400",
  },
  {
    id: "low",
    name: "Baixa Temporada",
    description: "Períodos de menor demanda com preços reduzidos",
    icon: Snowflake,
    image: "https://images.unsplash.com/photo-1483728642387-6c3bdd6c93e5?w=400",
  },
  {
    id: "holiday",
    name: "Feriado",
    description: "Datas comemorativas e feriados nacionais",
    icon: PartyPopper,
    image: "https://images.unsplash.com/photo-1518310952931-b1de897abd40?w=400",
  },
  {
    id: "regular",
    name: "Regular",
    description: "Período padrão sem ajustes especiais",
    icon: Leaf,
    image: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400",
  },
  {
    id: "special",
    name: "Especial",
    description: "Eventos especiais como Dia dos Namorados",
    icon: Flower2,
    image: "https://images.unsplash.com/photo-1529634806980-85c3dd6d34ac?w=400",
  },
];

const defaultFormState = {
  name: "",
  code: "",
  type: "",
  startDate: "",
  endDate: "",
  priceAdjustment: 0,
  minNights: 1,
  maxNights: 30,
  description: "",
  image: "",
  status: true,
  applyToAllRooms: true,
  excludePromotions: false,
  stackWithRatePlans: true,
};

export function SeasonModal({ open, onOpenChange, initialData, onSuccess, season: legacySeason }: SeasonModalProps) {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(defaultFormState);
  const [selectedPropertyId, setSelectedPropertyId] = useState<number | null>(null);
  const [properties, setProperties] = useState<{ id: number; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  const editingSeason = initialData ?? null;
  const isEditing = !!editingSeason;

  useEffect(() => {
    if (!open) return;
    api.getProperties().then((res) => {
      const data = res.data as { properties?: { id: number; name: string }[] };
      const list = Array.isArray(data?.properties) ? data.properties : [];
      setProperties(list);
      if (list.length > 0 && selectedPropertyId == null && !editingSeason) {
        setSelectedPropertyId(list[0].id);
      }
    }).catch(() => setProperties([]));
  }, [open, editingSeason, selectedPropertyId]);

  useEffect(() => {
    if (!open) return;
    if (editingSeason) {
      const mult = editingSeason.priceMultiplier ?? 1;
      const adjustment = Math.round((mult - 1) * 100);
      setFormData({
        name: editingSeason.name ?? "",
        code: editingSeason.code ?? "",
        type: apiTypeToForm(editingSeason.type ?? ""),
        startDate: toDateInputValue((editingSeason as { startDate?: string | Date }).startDate),
        endDate: toDateInputValue((editingSeason as { endDate?: string | Date }).endDate),
        priceAdjustment: adjustment,
        minNights: 1,
        maxNights: 30,
        description: editingSeason.description ?? "",
        image: "",
        status: (editingSeason.status ?? "active") === "active",
        applyToAllRooms: true,
        excludePromotions: false,
        stackWithRatePlans: true,
      });
      setSelectedPropertyId(editingSeason.propertyId ?? null);
    } else if (legacySeason) {
      setFormData({
        name: legacySeason.name ?? "",
        code: "",
        type: apiTypeToForm(legacySeason.type ?? ""),
        startDate: toDateInputValue(legacySeason.startDate),
        endDate: toDateInputValue(legacySeason.endDate),
        priceAdjustment: legacySeason.priceAdjustment ?? 0,
        minNights: legacySeason.minNights ?? 1,
        maxNights: 30,
        description: legacySeason.description ?? "",
        image: legacySeason.image ?? "",
        status: (legacySeason.status ?? "active") === "active",
        applyToAllRooms: true,
        excludePromotions: false,
        stackWithRatePlans: true,
      });
    } else {
      setFormData(defaultFormState);
    }
    setCurrentStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sync when open or which season we edit
  }, [open, editingSeason?.id, legacySeason?.id]);

  const progress = Math.round((currentStep / steps.length) * 100);

  const handleNext = () => {
    if (currentStep < steps.length) setCurrentStep(currentStep + 1);
  };

  const handleBack = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1);
  };

  const handleSave = async () => {
    const propertyId = editingSeason ? editingSeason.propertyId : selectedPropertyId;
    if (propertyId == null) {
      toast.error("Selecione uma propriedade.");
      return;
    }
    if (!formData.code?.trim()) {
      toast.error("Informe o código da temporada.");
      return;
    }
    if (!formData.name?.trim()) {
      toast.error("Informe o nome da temporada.");
      return;
    }
    if (!formData.startDate || !formData.endDate) {
      toast.error("Informe o período da temporada.");
      return;
    }
    const start = new Date(formData.startDate);
    const end = new Date(formData.endDate);
    if (end < start) {
      toast.error("Data de término deve ser maior ou igual à data de início.");
      return;
    }
    const priceMultiplier = 1 + formData.priceAdjustment / 100;
    const payload = {
      propertyId,
      code: formData.code.trim(),
      name: formData.name.trim(),
      type: formTypeToApi(formData.type || "medium") as "high" | "medium" | "low" | "special" | "holiday",
      startDate: formData.startDate,
      endDate: formData.endDate,
      priceMultiplier,
      description: formData.description?.trim() || null,
      status: formData.status ? "active" as const : "inactive" as const,
    };
    setSaving(true);
    try {
      if (editingSeason) {
        await api.updateSeason(editingSeason.id, payload);
        toast.success("Temporada atualizada.");
      } else {
        await api.createSeason(payload);
        toast.success("Temporada criada.");
      }
      onSuccess?.();
      onOpenChange(false);
      setCurrentStep(1);
    } catch (e) {
      toast.error(editingSeason ? "Erro ao atualizar temporada." : "Erro ao criar temporada.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    setCurrentStep(1);
  };

  const selectedType = seasonTypes.find((t) => t.id === formData.type);

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return !!formData.type;
      case 2:
        return !!formData.startDate && !!formData.endDate;
      case 3:
        return formData.minNights >= 1;
      case 4:
        return !!formData.name?.trim() && !!formData.code?.trim() && (isEditing || selectedPropertyId != null);
      default:
        return true;
    }
  };

  const stepNavSteps = steps.map((s) => ({ id: s.id, title: s.title, description: s.description, icon: s.icon }));
  const goToStep = (index: number) => {
    if (index + 1 < currentStep) setCurrentStep(index + 1);
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <LateralSheetStepNav steps={stepNavSteps} currentIndex={currentStep - 1} onStepClick={goToStep} />
      <div className="mt-auto">
        {selectedType && (
          <div className="mx-4 mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="relative h-24">
              <img src={selectedType.image} alt={selectedType.name} className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 to-transparent" />
              <div className="absolute left-2 top-2 rounded-lg bg-slate-900/80 p-1.5">
                <selectedType.icon className="h-4 w-4 text-white" />
              </div>
            </div>
          </div>
        )}
        <LateralSheetSummary
          rows={[
            { label: "Temporada", value: formData.name || "—" },
            { label: "Tipo", value: selectedType?.name || "—" },
            {
              label: "Período",
              value:
                formData.startDate && formData.endDate
                  ? `${new Date(formData.startDate + "T00:00:00").toLocaleDateString("pt-BR")} – ${new Date(formData.endDate + "T00:00:00").toLocaleDateString("pt-BR")}`
                  : "—",
            },
            {
              label: "Ajuste",
              value: `${formData.priceAdjustment > 0 ? "+" : ""}${formData.priceAdjustment}%`,
              emphasis: formData.priceAdjustment !== 0,
            },
          ]}
        />
      </div>
    </div>
  );

  const mobileNav = (
    <div className="flex gap-1.5 overflow-x-auto px-3 py-3">
      {steps.map((s) => {
        const active = currentStep === s.id;
        const done = currentStep > s.id;
        const Icon = s.icon;
        return (
          <button
            key={s.id}
            type="button"
            disabled={!done && !active}
            onClick={() => done && setCurrentStep(s.id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-xs font-medium transition",
              active
                ? "bg-slate-900 text-white"
                : done
                  ? "bg-slate-100 text-slate-700"
                  : "bg-slate-100 text-slate-500 disabled:opacity-40"
            )}
          >
            {done && !active ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
            {s.title}
          </button>
        );
      })}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-2 sm:gap-3">
      <Button
        variant="outline"
        onClick={currentStep === 1 ? handleClose : handleBack}
        className="h-12 min-w-[96px] gap-2 border-slate-200 sm:h-10"
      >
        <ArrowLeft className="h-4 w-4" />
        {currentStep === 1 ? "Cancelar" : "Voltar"}
      </Button>

      {currentStep < steps.length ? (
        <Button
          onClick={handleNext}
          disabled={!canProceed()}
          className="h-12 flex-1 gap-2 bg-slate-900 text-white hover:bg-slate-800 sm:h-10 sm:flex-none"
        >
          Próximo
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : (
        <Button
          onClick={handleSave}
          disabled={!canProceed() || saving}
          className="h-12 flex-1 gap-2 bg-slate-900 text-white hover:bg-slate-800 sm:h-10 sm:flex-none"
        >
          {saving ? (
            <>Salvando...</>
          ) : (
            <>
              <Check className="h-4 w-4" />
              {isEditing ? "Salvar Alterações" : "Criar Temporada"}
            </>
          )}
        </Button>
      )}
    </div>
  );

  const sectionCard = "rounded-xl border border-slate-200 bg-white p-5 sm:p-6";
  const sectionTitle = "mb-4 flex items-center gap-2 text-base font-semibold text-slate-900";
  const sectionIcon = "h-4 w-4 text-slate-600";
  const fieldLabel = "text-sm text-slate-600";
  const toggleRow = "flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-3";

  return (
    <LateralSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
        else onOpenChange(next);
      }}
      title={`${isEditing ? "Editar" : "Nova"} Temporada`}
      subtitle={`${steps[currentStep - 1].title} — ${steps[currentStep - 1].description}`}
      badge="Cadastros"
      badgeIcon={Calendar}
      progress={progress}
      headerMeta={`Etapa ${currentStep} de ${steps.length} — ${progress}%`}
      sidebar={sidebar}
      mobileNav={mobileNav}
      footer={footer}
      contentClassName="px-4 py-5 sm:px-8"
    >
      <div className="mx-auto max-w-3xl space-y-6 pb-6">
        {/* Step 1: Type Selection */}
        {currentStep === 1 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {seasonTypes.map((type) => {
              const TypeIcon = type.icon;
              const isSelected = formData.type === type.id;

              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setFormData({ ...formData, type: type.id })}
                  className={cn(
                    "group relative overflow-hidden rounded-xl border text-left transition-all",
                    isSelected
                      ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                      : "border-slate-200 bg-white hover:border-slate-400"
                  )}
                >
                  <div className="relative h-28 overflow-hidden">
                    <img
                      src={type.image}
                      alt={type.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-slate-900/25 to-transparent" />
                    <div className="absolute left-3 top-3 rounded-lg bg-slate-900/80 p-2">
                      <TypeIcon className="h-4 w-4 text-white" />
                    </div>
                    {isSelected && (
                      <div className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow">
                        <Check className="h-4 w-4 text-slate-900" />
                      </div>
                    )}
                    <div className="absolute bottom-3 left-3 right-3">
                      <h4 className="text-base font-semibold text-white">{type.name}</h4>
                    </div>
                  </div>
                  <div className="p-4">
                    <p className="text-sm text-slate-600">{type.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Step 2: Period */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Calendar className={sectionIcon} />
                Período da Temporada
              </Label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className={fieldLabel}>Data de Início</Label>
                  <Input
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    className="border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-2">
                  <Label className={fieldLabel}>Data de Término</Label>
                  <Input
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                    className="border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Moon className={sectionIcon} />
                Restrições de Estadia
              </Label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className={fieldLabel}>Mínimo de Noites</Label>
                  <Input
                    type="number"
                    min="1"
                    value={formData.minNights}
                    onChange={(e) => setFormData({ ...formData, minNights: parseInt(e.target.value) || 1 })}
                    className="border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-2">
                  <Label className={fieldLabel}>Máximo de Noites</Label>
                  <Input
                    type="number"
                    min="1"
                    value={formData.maxNights}
                    onChange={(e) => setFormData({ ...formData, maxNights: parseInt(e.target.value) || 30 })}
                    className="border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            {selectedType && (
              <div className="relative h-44 overflow-hidden rounded-xl border border-slate-200">
                <img src={selectedType.image} alt={selectedType.name} className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-900/80 to-slate-900/10" />
                <div className="absolute inset-0 flex flex-col justify-end p-5">
                  <div className="mb-2 inline-flex w-fit items-center gap-2 rounded-full bg-slate-900/80 px-3 py-1.5">
                    <selectedType.icon className="h-4 w-4 text-white" />
                    <span className="text-sm font-medium text-white">{selectedType.name}</span>
                  </div>
                  <p className="text-sm text-white/80">
                    {formData.startDate && formData.endDate
                      ? `${new Date(formData.startDate).toLocaleDateString("pt-BR")} até ${new Date(formData.endDate).toLocaleDateString("pt-BR")}`
                      : "Selecione as datas do período"}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Pricing */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Percent className={sectionIcon} />
                Ajuste de Preço
              </Label>
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <Input
                      type="number"
                      value={formData.priceAdjustment}
                      onChange={(e) => setFormData({ ...formData, priceAdjustment: parseInt(e.target.value) || 0 })}
                      className="h-14 border-slate-200 bg-white text-center text-2xl font-semibold"
                    />
                  </div>
                  <span className="text-2xl font-semibold text-slate-500">%</span>
                </div>
                <div className="flex items-center justify-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  {formData.priceAdjustment > 0 ? (
                    <>
                      <TrendingUp className="h-5 w-5 text-slate-700" />
                      <span className="text-base font-semibold text-slate-800">
                        Aumento de {formData.priceAdjustment}%
                      </span>
                    </>
                  ) : formData.priceAdjustment < 0 ? (
                    <>
                      <TrendingDown className="h-5 w-5 text-slate-700" />
                      <span className="text-base font-semibold text-slate-800">
                        Desconto de {Math.abs(formData.priceAdjustment)}%
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-5 w-5 text-slate-400" />
                      <span className="text-base font-semibold text-slate-500">Sem ajuste de preço</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Settings className={sectionIcon} />
                Regras de Aplicação
              </Label>
              <div className="space-y-3">
                <div className={toggleRow}>
                  <div>
                    <p className="font-medium text-slate-900">Aplicar a todos os quartos</p>
                    <p className="text-sm text-slate-500">O ajuste será aplicado em todas as categorias</p>
                  </div>
                  <Switch
                    checked={formData.applyToAllRooms}
                    onCheckedChange={(checked) => setFormData({ ...formData, applyToAllRooms: checked })}
                  />
                </div>
                <div className={toggleRow}>
                  <div>
                    <p className="font-medium text-slate-900">Excluir promoções ativas</p>
                    <p className="text-sm text-slate-500">Não acumular com outras promoções</p>
                  </div>
                  <Switch
                    checked={formData.excludePromotions}
                    onCheckedChange={(checked) => setFormData({ ...formData, excludePromotions: checked })}
                  />
                </div>
                <div className={toggleRow}>
                  <div>
                    <p className="font-medium text-slate-900">Combinar com planos tarifários</p>
                    <p className="text-sm text-slate-500">Aplicar sobre tarifas de planos</p>
                  </div>
                  <Switch
                    checked={formData.stackWithRatePlans}
                    onCheckedChange={(checked) => setFormData({ ...formData, stackWithRatePlans: checked })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Details */}
        {currentStep === 4 && (
          <div className="space-y-6">
            {!isEditing && properties.length > 0 && (
              <div className={sectionCard}>
                <Label className={sectionTitle}>Propriedade</Label>
                <div className="flex flex-wrap gap-2">
                  {properties.map((prop) => (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => setSelectedPropertyId(prop.id)}
                      className={cn(
                        "rounded-lg border px-4 py-2 text-sm font-medium transition-all",
                        selectedPropertyId === prop.id
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      )}
                    >
                      {prop.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Sparkles className={sectionIcon} />
                Identificação
              </Label>
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className={fieldLabel}>Código *</Label>
                    <Input
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                      placeholder="Ex: VERAO24, CARNAVAL"
                      className="border-slate-200 bg-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={fieldLabel}>Nome da Temporada *</Label>
                    <Input
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Ex: Verão 2024, Carnaval..."
                      className="border-slate-200 bg-white"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className={fieldLabel}>Descrição</Label>
                  <Textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Descreva as características desta temporada..."
                    className="min-h-[100px] border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <Image className={sectionIcon} />
                Imagem de Capa
              </Label>
              <div className="space-y-4">
                <Input
                  value={formData.image}
                  onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                  placeholder="URL da imagem (opcional)"
                  className="border-slate-200 bg-white"
                />
                {(formData.image || selectedType?.image) && (
                  <div className="relative h-40 overflow-hidden rounded-lg border border-slate-200">
                    <img
                      src={formData.image || selectedType?.image}
                      alt="Preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className={sectionCard}>
              <Label className={sectionTitle}>
                <CheckCircle className={sectionIcon} />
                Status
              </Label>
              <div className={toggleRow}>
                <div>
                  <p className="font-medium text-slate-900">Temporada Ativa</p>
                  <p className="text-sm text-slate-500">Ativar esta temporada imediatamente</p>
                </div>
                <Switch
                  checked={formData.status}
                  onCheckedChange={(checked) => setFormData({ ...formData, status: checked })}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </LateralSheet>
  );
}
