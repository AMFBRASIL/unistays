import { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Globe,
  Store,
  Building2,
  Search,
  Plus,
  Settings,
  Percent,
  Zap,
  Trash2,
  RefreshCw,
  Check,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plane,
  Heart,
  ShoppingCart,
  DollarSign,
  Calendar,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { toast } from "sonner";

export interface BookingChannelItem {
  id: string;
  name: string;
  slug?: string;
  logo?: string;
  type?: string;
  status?: string;
  commissionValue?: number;
  color?: string;
  propertyId?: number | null;
}

interface SalesChannelsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

type ChannelType = "ota" | "direct" | "corporate" | "metasearch" | "social" | "gds";
type ViewMode = "list" | "wizard";

interface SalesChannel {
  id: string;
  name: string;
  type: ChannelType;
  logo: string;
  status: "active" | "inactive" | "pending" | "suspended";
  commission: number;
  bookings: number;
  revenue: number;
  lastSync?: string;
}

interface CatalogItem {
  id: string;
  code: string;
  name: string;
  logo: string;
  type: ChannelType;
  description: string | null;
  popularity: number;
}

const HEADER_IMAGE =
  "https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=1600&q=80";

const TYPE_META: Record<
  ChannelType,
  { label: string; icon: typeof Globe; description: string }
> = {
  ota: { label: "OTA", icon: Globe, description: "Agências online" },
  direct: { label: "Direto", icon: Store, description: "Canal próprio" },
  corporate: { label: "Corporativo", icon: Building2, description: "Empresas" },
  metasearch: { label: "Metasearch", icon: Search, description: "Comparadores" },
  social: { label: "Social", icon: Heart, description: "Redes sociais" },
  gds: { label: "GDS", icon: Plane, description: "Distribuição global" },
};

const WIZARD_STEPS = [
  { id: "pick", title: "Canal", description: "Escolher do catálogo", icon: Globe },
  { id: "config", title: "Integração", description: "API e sincronização", icon: Settings },
  { id: "commission", title: "Comissão", description: "Taxas e pagamento", icon: Percent },
  { id: "activate", title: "Ativação", description: "Revisar e ativar", icon: Zap },
];

function formatLastSync(d: string | null | undefined): string | undefined {
  if (!d) return undefined;
  const date = new Date(d);
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return "Agora";
  if (diffMin < 60) return `${diffMin} min atrás`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h atrás`;
  return `${Math.floor(diffH / 24)} dia(s) atrás`;
}

function StatusBadge({ status }: { status: SalesChannel["status"] }) {
  if (status === "active") {
    return (
      <Badge variant="secondary" className="gap-1 border-0 bg-slate-100 text-slate-700">
        <CheckCircle2 className="h-3 w-3" />
        Ativo
      </Badge>
    );
  }
  if (status === "pending") {
    return (
      <Badge variant="secondary" className="gap-1 border-0 bg-slate-100 text-slate-600">
        <Clock className="h-3 w-3" />
        Pendente
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1 border-0 bg-slate-100 text-slate-500">
      <AlertCircle className="h-3 w-3" />
      {status === "suspended" ? "Suspenso" : "Inativo"}
    </Badge>
  );
}

export function SalesChannelsModal({ open, onOpenChange, onSuccess }: SalesChannelsModalProps) {
  const [view, setView] = useState<ViewMode>("list");
  const [step, setStep] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [listSearch, setListSearch] = useState("");
  const [selectedType, setSelectedType] = useState<ChannelType | "all">("all");
  const [selectedChannel, setSelectedChannel] = useState<CatalogItem | null>(null);
  const [channels, setChannels] = useState<SalesChannel[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [propertyId, setPropertyId] = useState<number | null>(null);
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const [channelConfig, setChannelConfig] = useState({
    apiKey: "",
    hotelId: "",
    autoSync: true,
    syncInterval: "15",
    availabilitySync: true,
    restrictionsSync: true,
    priceSync: true,
  });

  const [commissionConfig, setCommissionConfig] = useState({
    commissionType: "percentage",
    commissionValue: "",
    paymentTerms: "monthly",
    applyToAllRates: true,
  });

  const [activationConfig, setActivationConfig] = useState({
    activateNow: true,
    notifyTeam: true,
    testMode: false,
    syncInventory: true,
  });

  const fetchChannels = useCallback(async () => {
    setLoadingChannels(true);
    try {
      // Sem filtrar por propriedade: lista todos os canais do tenant
      const res = await api.getBookingChannels({ all: true });
      const list = (res?.data as { channels?: unknown[] })?.channels ?? [];
      const raw = Array.isArray(list) ? list : [];
      setChannels(
        raw.map((ch: Record<string, unknown>) => ({
          id: String(ch.id),
          name: String(ch.name ?? ""),
          type: (ch.type as ChannelType) ?? "direct",
          logo: String(ch.logo ?? ""),
          status: (ch.status as SalesChannel["status"]) ?? "pending",
          commission: Number(ch.commissionValue ?? 0),
          bookings: Number(ch.totalBookings ?? 0),
          revenue: Number(ch.totalRevenue ?? 0),
          lastSync: formatLastSync(ch.lastSyncAt as string | null),
        })),
      );
    } catch {
      setChannels([]);
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const res = await api.getBookingChannelCatalog();
      const list = (res?.data as { catalog?: unknown[] })?.catalog ?? [];
      const raw = Array.isArray(list) ? list : [];
      setCatalog(
        raw.map((c: Record<string, unknown>) => ({
          id: String(c.id ?? c.code),
          code: String(c.code ?? c.id),
          name: String(c.name ?? ""),
          logo: String(c.logo ?? ""),
          type: (c.type as ChannelType) ?? "direct",
          description: (c.description as string) ?? null,
          popularity: Number(c.popularity ?? 50),
        })),
      );
    } catch {
      setCatalog([]);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const fetchFirstProperty = useCallback(async () => {
    try {
      const res = await api.getProperties();
      const list = (res?.data as { properties?: { id: number }[] })?.properties ?? res?.data ?? [];
      const arr = Array.isArray(list) ? list : [];
      const first = arr[0] as { id: number } | undefined;
      if (first?.id) setPropertyId(first.id);
    } catch {
      setPropertyId(null);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setView("list");
    setStep(0);
    setDone(false);
    setSelectedChannel(null);
    setListSearch("");
    fetchFirstProperty();
    fetchChannels();
    fetchCatalog();
  }, [open, fetchFirstProperty, fetchChannels, fetchCatalog]);

  const activeCount = channels.filter((c) => c.status === "active").length;
  const totalBookings = channels.reduce((a, c) => a + c.bookings, 0);
  const totalRevenue = channels.reduce((a, c) => a + c.revenue, 0);
  const withCommission = channels.filter((c) => c.commission > 0);
  const avgCommission =
    withCommission.length > 0
      ? withCommission.reduce((a, c) => a + c.commission, 0) / withCommission.length
      : 0;

  const filteredList = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) => c.name.toLowerCase().includes(q) || c.type.toLowerCase().includes(q),
    );
  }, [channels, listSearch]);

  const filteredCatalog = catalog.filter((ch) => {
    const matchesSearch = ch.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = selectedType === "all" || ch.type === selectedType;
    return matchesSearch && matchesType;
  });

  const resetWizard = () => {
    setStep(0);
    setSelectedChannel(null);
    setDone(false);
    setSearchTerm("");
    setSelectedType("all");
    setChannelConfig({
      apiKey: "",
      hotelId: "",
      autoSync: true,
      syncInterval: "15",
      availabilitySync: true,
      restrictionsSync: true,
      priceSync: true,
    });
    setCommissionConfig({
      commissionType: "percentage",
      commissionValue: "",
      paymentTerms: "monthly",
      applyToAllRates: true,
    });
    setActivationConfig({
      activateNow: true,
      notifyTeam: true,
      testMode: false,
      syncInventory: true,
    });
  };

  const startWizard = () => {
    resetWizard();
    setView("wizard");
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      onOpenChange(false);
      setTimeout(() => {
        setView("list");
        resetWizard();
      }, 200);
    } else {
      onOpenChange(true);
    }
  };

  const canProceed = () => {
    if (step === 0) return selectedChannel !== null;
    if (step === 1) return channelConfig.apiKey.length > 0 || selectedChannel?.type === "direct";
    if (step === 2)
      return commissionConfig.commissionValue.length > 0 || selectedChannel?.type === "direct";
    return true;
  };

  const handleSubmit = async () => {
    if (!selectedChannel || !propertyId) {
      toast.error("Selecione um canal e verifique se há propriedade cadastrada.");
      return;
    }
    setSubmitting(true);
    try {
      const commissionVal =
        commissionConfig.commissionType === "percentage"
          ? Number(commissionConfig.commissionValue) || 0
          : 0;
      const res = await api.createBookingChannel({
        propertyId,
        name: selectedChannel.name,
        slug: selectedChannel.code,
        catalogCode: selectedChannel.code,
        type: selectedChannel.type,
        logo: selectedChannel.logo || null,
        description: selectedChannel.description ?? null,
        status: activationConfig.activateNow ? "active" : "pending",
        commissionType:
          selectedChannel.type === "direct"
            ? "none"
            : (commissionConfig.commissionType as "percentage" | "fixed" | "none"),
        commissionValue: selectedChannel.type === "direct" ? 0 : commissionVal,
        apiKey: selectedChannel.type !== "direct" ? channelConfig.apiKey || null : null,
        hotelId: selectedChannel.type !== "direct" ? channelConfig.hotelId || null : null,
        autoSync: channelConfig.autoSync,
        syncInterval: Number(channelConfig.syncInterval) || 15,
        syncPrices: channelConfig.priceSync,
        syncAvailability: channelConfig.availabilitySync,
        syncRestrictions: channelConfig.restrictionsSync,
        paymentTerms: commissionConfig.paymentTerms,
        applyToAllRates: commissionConfig.applyToAllRates,
        notifyTeamOnBooking: activationConfig.notifyTeam,
        activateNow: activationConfig.activateNow,
        testMode: activationConfig.testMode,
      });
      if (res.success) {
        setDone(true);
        await fetchChannels();
        onSuccess?.();
        toast.success("Canal configurado com sucesso.");
      } else {
        toast.error((res.error as { message?: string })?.message ?? "Erro ao criar canal.");
      }
    } catch {
      toast.error("Erro ao criar canal.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await api.deleteBookingChannel(Number(id));
      if (res.success) {
        toast.success("Canal removido.");
        await fetchChannels();
        onSuccess?.();
      } else {
        toast.error((res.error as { message?: string })?.message ?? "Erro ao remover.");
      }
    } catch {
      toast.error("Erro ao remover canal.");
    }
  };

  const progress =
    view === "list" ? (channels.length ? 100 : 12) : Math.round(((step + 1) / WIZARD_STEPS.length) * 100);

  const listSidebar = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-1 p-4">
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Visão geral
        </p>
        <div className="space-y-2 text-sm">
          {[
            { label: "Total", value: channels.length },
            { label: "Ativos", value: activeCount },
            { label: "Reservas", value: totalBookings.toLocaleString("pt-BR") },
            {
              label: "Receita",
              value:
                totalRevenue >= 1000
                  ? `R$ ${(totalRevenue / 1000).toFixed(0)}k`
                  : `R$ ${totalRevenue.toLocaleString("pt-BR")}`,
            },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200"
            >
              <span className="text-slate-500">{row.label}</span>
              <span className="font-semibold text-slate-800">{row.value}</span>
            </div>
          ))}
        </div>
      </div>
      <LateralSheetSummary
        title="Resumo"
        rows={[
          { label: "Canais", value: String(channels.length) },
          { label: "Comissão média", value: `${avgCommission.toFixed(1)}%` },
          { label: "Propriedade", value: propertyId ? `#${propertyId}` : "—" },
        ]}
      />
    </div>
  );

  const wizardSidebar = (
    <div className="flex h-full flex-col">
      <LateralSheetStepNav
        steps={WIZARD_STEPS}
        currentIndex={step}
        onStepClick={(i) => {
          if (!done && i <= step) setStep(i);
        }}
      />
      {selectedChannel ? (
        <div className="mx-4 mb-2 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Selecionado</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xl leading-none">{selectedChannel.logo || "•"}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{selectedChannel.name}</p>
              <p className="text-xs text-slate-500">{TYPE_META[selectedChannel.type].label}</p>
            </div>
          </div>
        </div>
      ) : null}
      <LateralSheetSummary
        title="Resumo"
        rows={[
          { label: "Etapa", value: `${step + 1}/${WIZARD_STEPS.length}` },
          { label: "Canal", value: selectedChannel?.name || "—" },
          {
            label: "Comissão",
            value:
              selectedChannel?.type === "direct"
                ? "0%"
                : `${commissionConfig.commissionValue || "0"}%`,
          },
        ]}
      />
    </div>
  );

  const mobileNav =
    view === "wizard" ? (
      <div className="flex gap-1 overflow-x-auto px-3 py-2">
        {WIZARD_STEPS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => !done && i <= step && setStep(i)}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium",
              i === step ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
            )}
          >
            {i + 1}. {s.title}
          </button>
        ))}
      </div>
    ) : null;

  const listFooter = (
    <div className="flex items-center justify-between gap-3">
      <Button variant="outline" onClick={() => handleClose(false)} className="border-slate-200">
        Fechar
      </Button>
      <Button onClick={startWizard} className="gap-2 bg-slate-900 text-white hover:bg-slate-800">
        <Plus className="h-4 w-4" />
        Novo canal
      </Button>
    </div>
  );

  const wizardFooter = done ? (
    <div className="flex items-center justify-between gap-3">
      <Button
        variant="outline"
        className="border-slate-200"
        onClick={() => {
          resetWizard();
          setView("list");
        }}
      >
        Voltar à lista
      </Button>
      <Button
        className="gap-2 bg-slate-900 text-white hover:bg-slate-800"
        onClick={() => {
          resetWizard();
          setView("wizard");
        }}
      >
        <Plus className="h-4 w-4" />
        Outro canal
      </Button>
    </div>
  ) : (
    <div className="flex items-center justify-between gap-3">
      <Button
        variant="outline"
        className="gap-2 border-slate-200"
        onClick={() => {
          if (step === 0) {
            setView("list");
            resetWizard();
          } else {
            setStep((s) => s - 1);
          }
        }}
      >
        <ChevronLeft className="h-4 w-4" />
        {step === 0 ? "Lista" : "Voltar"}
      </Button>
      <Button
        disabled={!canProceed() || submitting}
        className="gap-2 bg-slate-900 text-white hover:bg-slate-800"
        onClick={() => {
          if (step < WIZARD_STEPS.length - 1) setStep((s) => s + 1);
          else void handleSubmit();
        }}
      >
        {submitting ? (
          <>
            <RefreshCw className="h-4 w-4 animate-spin" />
            Salvando…
          </>
        ) : step === WIZARD_STEPS.length - 1 ? (
          <>
            Ativar canal
            <Check className="h-4 w-4" />
          </>
        ) : (
          <>
            Continuar
            <ChevronRight className="h-4 w-4" />
          </>
        )}
      </Button>
    </div>
  );

  const renderWizard = () => {
    if (done) {
      return (
        <div className="mx-auto flex max-w-lg flex-col items-center py-10 text-center">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 text-white">
            <Check className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-semibold text-slate-900">Canal conectado</h3>
          <p className="mt-2 text-sm text-slate-500">
            <span className="font-medium text-slate-800">{selectedChannel?.name}</span> está pronto para
            receber reservas.
          </p>
          <div className="mt-6 grid w-full grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-400">Canal</p>
              <p className="mt-1 font-medium text-slate-800">{selectedChannel?.name}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-400">Comissão</p>
              <p className="mt-1 font-medium text-slate-800">
                {selectedChannel?.type === "direct" ? "0%" : `${commissionConfig.commissionValue || 0}%`}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-400">Status</p>
              <p className="mt-1 font-medium text-slate-800">
                {activationConfig.activateNow ? "Ativo" : "Pendente"}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (step === 0) {
      return (
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Buscar no catálogo…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 border-slate-200 pl-10"
              />
            </div>
            <Select
              value={selectedType}
              onValueChange={(v) => setSelectedType(v as ChannelType | "all")}
            >
              <SelectTrigger className="h-11 w-full border-slate-200 sm:w-[180px]">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os tipos</SelectItem>
                {Object.entries(TYPE_META).map(([key, meta]) => (
                  <SelectItem key={key} value={key}>
                    {meta.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(TYPE_META) as ChannelType[]).map((key) => {
              const meta = TYPE_META[key];
              const Icon = meta.icon;
              const on = selectedType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedType(on ? "all" : key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                    on
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {meta.label}
                </button>
              );
            })}
          </div>

          {loadingCatalog ? (
            <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
              <RefreshCw className="h-5 w-5 animate-spin" />
              Carregando catálogo…
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-16 text-center text-sm text-slate-500">
              Nenhum canal no catálogo.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredCatalog.map((channel) => {
                const selected = selectedChannel?.id === channel.id;
                const meta = TYPE_META[channel.type];
                return (
                  <button
                    key={channel.id}
                    type="button"
                    onClick={() => setSelectedChannel(channel)}
                    className={cn(
                      "rounded-xl border p-4 text-left transition",
                      selected
                        ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                        : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-2xl leading-none">{channel.logo || "•"}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-slate-900">{channel.name}</h4>
                          {selected ? <CheckCircle2 className="h-4 w-4 text-slate-700" /> : null}
                        </div>
                        {channel.description ? (
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{channel.description}</p>
                        ) : null}
                        <Badge variant="secondary" className="mt-2 border-0 bg-slate-100 text-slate-600">
                          {meta.label}
                        </Badge>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (step === 1) {
      return (
        <div className="mx-auto max-w-xl space-y-5">
          {selectedChannel ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-2xl">{selectedChannel.logo || "•"}</span>
              <div>
                <p className="font-medium text-slate-900">{selectedChannel.name}</p>
                <p className="text-xs text-slate-500">{selectedChannel.description}</p>
              </div>
            </div>
          ) : null}

          {selectedChannel?.type === "direct" ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-slate-700" />
              <h3 className="font-semibold text-slate-900">Canal direto</h3>
              <p className="mt-1 text-sm text-slate-500">
                Não exige API externa. O sistema já registra reservas deste canal.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-slate-700">Chave de API / Token</Label>
                <Input
                  type="password"
                  placeholder="Cole a chave do painel do canal"
                  value={channelConfig.apiKey}
                  onChange={(e) => setChannelConfig({ ...channelConfig, apiKey: e.target.value })}
                  className="h-11 border-slate-200"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">ID do hotel / propriedade</Label>
                <Input
                  placeholder="Ex: 12345678"
                  value={channelConfig.hotelId}
                  onChange={(e) => setChannelConfig({ ...channelConfig, hotelId: e.target.value })}
                  className="h-11 border-slate-200"
                />
              </div>
              <Separator className="bg-slate-100" />
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">Sincronização automática</p>
                  <p className="text-xs text-slate-500">Manter inventário alinhado</p>
                </div>
                <Switch
                  checked={channelConfig.autoSync}
                  onCheckedChange={(v) => setChannelConfig({ ...channelConfig, autoSync: v })}
                />
              </div>
              {channelConfig.autoSync ? (
                <div className="space-y-2">
                  <Label className="text-slate-700">Intervalo</Label>
                  <Select
                    value={channelConfig.syncInterval}
                    onValueChange={(v) => setChannelConfig({ ...channelConfig, syncInterval: v })}
                  >
                    <SelectTrigger className="h-11 border-slate-200">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">A cada 5 minutos</SelectItem>
                      <SelectItem value="15">A cada 15 minutos</SelectItem>
                      <SelectItem value="30">A cada 30 minutos</SelectItem>
                      <SelectItem value="60">A cada hora</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: "availabilitySync", label: "Disponibilidade", icon: Calendar },
                    { key: "priceSync", label: "Preços", icon: DollarSign },
                    { key: "restrictionsSync", label: "Restrições", icon: Settings },
                  ] as const
                ).map((item) => {
                  const on = channelConfig[item.key];
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setChannelConfig({ ...channelConfig, [item.key]: !channelConfig[item.key] })
                      }
                      className={cn(
                        "rounded-xl border p-3 text-center transition",
                        on ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white",
                      )}
                    >
                      <Icon className={cn("mx-auto mb-1 h-4 w-4", on ? "text-slate-800" : "text-slate-400")} />
                      <p className="text-[11px] font-medium text-slate-700">{item.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (step === 2) {
      return (
        <div className="mx-auto max-w-xl space-y-5">
          {selectedChannel?.type === "direct" ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
              <DollarSign className="mx-auto mb-3 h-10 w-10 text-slate-700" />
              <h3 className="font-semibold text-slate-900">Sem comissão</h3>
              <p className="mt-1 text-sm text-slate-500">
                Canais diretos não cobram comissão — o valor fica integralmente com o hotel.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-slate-700">Tipo de comissão</Label>
                <Select
                  value={commissionConfig.commissionType}
                  onValueChange={(v) => setCommissionConfig({ ...commissionConfig, commissionType: v })}
                >
                  <SelectTrigger className="h-11 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Porcentagem (%)</SelectItem>
                    <SelectItem value="fixed">Valor fixo (R$)</SelectItem>
                    <SelectItem value="none">Nenhuma</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">
                  {commissionConfig.commissionType === "percentage" ? "Porcentagem" : "Valor"}
                </Label>
                <div className="relative">
                  <Input
                    type="number"
                    placeholder={commissionConfig.commissionType === "percentage" ? "15" : "50.00"}
                    value={commissionConfig.commissionValue}
                    onChange={(e) =>
                      setCommissionConfig({ ...commissionConfig, commissionValue: e.target.value })
                    }
                    className="h-11 border-slate-200 pr-12"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                    {commissionConfig.commissionType === "percentage" ? "%" : "R$"}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-slate-700">Condições de pagamento</Label>
                <Select
                  value={commissionConfig.paymentTerms}
                  onValueChange={(v) => setCommissionConfig({ ...commissionConfig, paymentTerms: v })}
                >
                  <SelectTrigger className="h-11 border-slate-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="immediate">No check-out</SelectItem>
                    <SelectItem value="weekly">Semanal</SelectItem>
                    <SelectItem value="biweekly">Quinzenal</SelectItem>
                    <SelectItem value="monthly">Mensal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">Aplicar a todas as tarifas</p>
                  <p className="text-xs text-slate-500">Mesma comissão em todos os planos</p>
                </div>
                <Switch
                  checked={commissionConfig.applyToAllRates}
                  onCheckedChange={(v) =>
                    setCommissionConfig({ ...commissionConfig, applyToAllRates: v })
                  }
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Simulação (diária R$ 350)
                </p>
                <div className="grid grid-cols-3 gap-3 text-center text-sm">
                  <div>
                    <p className="text-xs text-slate-400">Bruto</p>
                    <p className="font-semibold text-slate-800">R$ 350,00</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Comissão</p>
                    <p className="font-semibold text-slate-800">
                      − R${" "}
                      {(
                        (350 * (Number(commissionConfig.commissionValue) || 0)) /
                        100
                      ).toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Líquido</p>
                    <p className="font-semibold text-slate-800">
                      R${" "}
                      {(
                        350 -
                        (350 * (Number(commissionConfig.commissionValue) || 0)) / 100
                      ).toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    // step 3 — activate
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="text-4xl">{selectedChannel?.logo || "•"}</span>
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{selectedChannel?.name}</h3>
              <p className="text-sm text-slate-500">{selectedChannel?.description}</p>
              <Badge variant="secondary" className="mt-2 border-0 bg-slate-100 text-slate-600">
                {TYPE_META[selectedChannel?.type || "ota"].label}
              </Badge>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-400">Comissão</p>
              <p className="font-semibold text-slate-800">
                {selectedChannel?.type === "direct" ? "0%" : `${commissionConfig.commissionValue || "0"}%`}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-400">Sincronização</p>
              <p className="font-semibold text-slate-800">
                {channelConfig.autoSync ? `A cada ${channelConfig.syncInterval} min` : "Manual"}
              </p>
            </div>
          </div>
        </div>

        {(
          [
            {
              key: "activateNow" as const,
              title: "Ativar imediatamente",
              desc: "Canal começa a receber reservas agora",
            },
            {
              key: "testMode" as const,
              title: "Modo de teste",
              desc: "Simular reservas sem efetivar",
            },
            {
              key: "syncInventory" as const,
              title: "Sincronizar inventário",
              desc: "Enviar disponibilidade atual",
            },
            {
              key: "notifyTeam" as const,
              title: "Notificar equipe",
              desc: "Avisar sobre a nova conexão",
            },
          ] as const
        ).map((opt) => (
          <div
            key={opt.key}
            className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3.5"
          >
            <div>
              <p className="text-sm font-medium text-slate-800">{opt.title}</p>
              <p className="text-xs text-slate-500">{opt.desc}</p>
            </div>
            <Switch
              checked={activationConfig[opt.key]}
              onCheckedChange={(v) => setActivationConfig({ ...activationConfig, [opt.key]: v })}
            />
          </div>
        ))}
      </div>
    );
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={handleClose}
      title={view === "list" ? "Canais de Venda" : done ? "Canal conectado" : "Novo canal"}
      subtitle={
        view === "list"
          ? "OTAs, agências e canal direto"
          : done
            ? "Configuração concluída"
            : `${WIZARD_STEPS[step].title} — ${WIZARD_STEPS[step].description}`
      }
      badge="Cadastros"
      badgeIcon={Globe}
      headerImage={HEADER_IMAGE}
      progress={progress}
      headerMeta={
        view === "list"
          ? `${channels.length} canal(is)`
          : `Etapa ${step + 1} de ${WIZARD_STEPS.length}`
      }
      sidebar={view === "list" ? listSidebar : wizardSidebar}
      mobileNav={mobileNav}
      footer={view === "list" ? listFooter : wizardFooter}
      contentClassName="px-4 py-5 sm:px-8 sm:py-6"
      maxWidthClass="sm:max-w-5xl"
    >
      {view === "list" ? (
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Buscar canal configurado…"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              className="h-11 border-slate-200 pl-10"
            />
          </div>

          {loadingChannels ? (
            <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
              <RefreshCw className="h-5 w-5 animate-spin" />
              Carregando canais…
            </div>
          ) : filteredList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-16 text-center">
              <Globe className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <p className="font-medium text-slate-800">Nenhum canal configurado</p>
              <p className="mt-1 text-sm text-slate-500">
                Adicione OTAs e canais diretos para distribuir inventário.
              </p>
              <Button
                onClick={startWizard}
                className="mt-5 gap-2 bg-slate-900 text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Adicionar canal
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredList.map((channel) => {
                const meta = TYPE_META[channel.type] ?? TYPE_META.direct;
                return (
                  <div
                    key={channel.id}
                    className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300"
                  >
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-2xl">
                        {channel.logo || "•"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-slate-900">{channel.name}</h4>
                          <Badge variant="secondary" className="border-0 bg-slate-100 text-slate-600">
                            {meta.label}
                          </Badge>
                          <StatusBadge status={channel.status} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <ShoppingCart className="h-3 w-3" />
                            {channel.bookings} reservas
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <DollarSign className="h-3 w-3" />
                            R$ {channel.revenue.toLocaleString("pt-BR")}
                          </span>
                          {channel.commission > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Percent className="h-3 w-3" />
                              {channel.commission}%
                            </span>
                          ) : null}
                          {channel.lastSync ? (
                            <span className="inline-flex items-center gap-1">
                              <RefreshCw className="h-3 w-3" />
                              {channel.lastSync}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 shrink-0 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
                        onClick={() => void handleDelete(channel.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        renderWizard()
      )}
    </LateralSheet>
  );
}
