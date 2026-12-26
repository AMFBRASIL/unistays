import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ReportRunnerSheet } from "@/components/reports/ReportRunnerSheet";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  REPORT_CATALOG,
  REPORT_CATEGORIES,
  addDaysISO,
  formatReportDate,
  readReportHistory,
  todayISO,
  type ReportId,
} from "@/lib/reportCatalog";
import {
  BarChart3,
  BedDouble,
  Clock,
  Download,
  Filter,
  Plus,
  Search,
  TrendingUp,
} from "lucide-react";

const categoryTone: Record<string, string> = {
  Operacional: "bg-sky-50 text-sky-700",
  Financeiro: "bg-emerald-50 text-emerald-700",
  CRM: "bg-violet-50 text-violet-700",
  Comercial: "bg-amber-50 text-amber-700",
};

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function Reports() {
  const endDate = todayISO();
  const startDate = addDaysISO(endDate, -29);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [propertyId, setPropertyId] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [activeReport, setActiveReport] = useState<ReportId | null>(null);
  const [historyTick, setHistoryTick] = useState(0);

  const propertiesQuery = useQuery({
    queryKey: ["properties", "reports"],
    queryFn: async () => {
      const res = await api.getProperties();
      if (!res.success) throw new Error(res.error?.message || "Falha ao carregar propriedades");
      return (res.data?.properties || []) as Array<{ id: number; name: string }>;
    },
  });

  const overviewQuery = useQuery({
    queryKey: ["reports-overview", propertyId, startDate, endDate],
    queryFn: async () => {
      const res = await api.getReportsOverview({ startDate, endDate, propertyId });
      if (!res.success || !res.data) throw new Error(res.error?.message || "Falha ao carregar o painel de relatórios");
      return res.data;
    },
  });

  const history = useMemo(() => readReportHistory(), [historyTick, sheetOpen]);
  const lastByType = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of history) {
      if (!map.has(item.type)) map.set(item.type, item.generatedAt);
    }
    return map;
  }, [history]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return REPORT_CATALOG.filter((report) => {
      if (category !== "all" && report.category !== category) return false;
      if (!query) return true;
      return `${report.title} ${report.description} ${report.category}`.toLowerCase().includes(query);
    });
  }, [search, category]);

  const popular = filtered.filter((report) => report.popular);
  const overview = overviewQuery.data;

  const openReport = (id: ReportId | null) => {
    setActiveReport(id);
    setSheetOpen(true);
  };

  const lastGeneratedLabel = (id: string) => {
    const generatedAt = lastByType.get(id);
    if (!generatedAt) return "Ainda não gerado";
    return new Date(generatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <DashboardLayout>
      <div className="w-full space-y-5 pb-10">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-950 text-white shadow-xl">
          <div
            className="bg-cover bg-center"
            style={{
              backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.9) 0%, rgba(15,23,42,.78) 48%, rgba(12,74,110,.72) 100%), url("https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=1600&q=80")`,
            }}
          >
            <div className="flex flex-col gap-5 p-5 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                  <BarChart3 className="h-3.5 w-3.5" />
                  Inteligência operacional
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Relatórios</h1>
                <p className="mt-1 text-sm text-slate-200">
                  Ocupação, receita, canais, hóspedes e financeiro com os dados reais da operação.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((open) => !open)}
                  className="inline-flex h-11 items-center rounded-2xl border border-white/15 bg-white/10 px-4 text-sm font-medium text-white"
                >
                  <Filter className="mr-2 h-4 w-4" />
                  Filtrar
                </button>
                <button
                  type="button"
                  onClick={() => openReport(null)}
                  className="inline-flex h-11 items-center rounded-2xl bg-white px-4 text-sm font-semibold text-slate-900"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Novo Relatório
                </button>
              </div>
            </div>
          </div>
        </div>

        {filtersOpen && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar relatório"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-slate-400"
                />
              </label>
              <select
                value={propertyId}
                onChange={(event) => setPropertyId(event.target.value)}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">Todas as propriedades</option>
                {(propertiesQuery.data || []).map((property) => (
                  <option key={property.id} value={property.id}>
                    {property.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategory("all")}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm font-medium",
                  category === "all" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                Todas
              </button>
              {REPORT_CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-sm font-medium",
                    category === item ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard
            icon={BarChart3}
            label="Relatórios"
            value={String(REPORT_CATALOG.length)}
            hint={overviewQuery.isError ? "Painel indisponível" : `${filtered.length} no filtro atual`}
          />
          <StatCard
            icon={BedDouble}
            label="Ocupação 30 dias"
            value={overview ? `${overview.occupancy.toLocaleString("pt-BR")}%` : overviewQuery.isLoading ? "..." : "—"}
            hint={overview ? `${overview.roomNights.toLocaleString("pt-BR")} ${overview.roomNights === 1 ? "noite vendida" : "noites vendidas"}` : "Dados da operação"}
          />
          <StatCard
            icon={TrendingUp}
            label="Receita 30 dias"
            value={overview ? money(overview.revenue) : overviewQuery.isLoading ? "..." : "—"}
            hint={overview ? `${overview.units} unidades` : "Hospedagem rateada"}
          />
          <StatCard
            icon={Clock}
            label="Gerações"
            value={String(history.length)}
            hint={history[0] ? `Última: ${history[0].title}` : "Nenhuma geração neste navegador"}
          />
        </div>

        {overviewQuery.isError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {overviewQuery.error instanceof Error ? overviewQuery.error.message : "Não foi possível carregar os indicadores."}
          </p>
        )}

        {popular.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">Mais usados</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {popular.map((report) => {
                const Icon = report.icon;
                return (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => openReport(report.id)}
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-slate-400 hover:shadow-md"
                  >
                    <div className="mb-4 flex items-start justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", categoryTone[report.category])}>
                        {report.category}
                      </span>
                    </div>
                    <h3 className="font-semibold text-slate-900">{report.title}</h3>
                    <p className="mt-1 text-sm text-slate-500">{report.description}</p>
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {lastGeneratedLabel(report.id)}
                      </span>
                      <span className="font-semibold text-slate-900">Abrir</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Catálogo</h2>
            <p className="text-sm text-slate-500">Abra o relatório para escolher o período e gerar o resultado.</p>
          </div>
          <div className="divide-y divide-slate-100">
            {filtered.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Nenhum relatório encontrado com este filtro.</p>
            )}
            {filtered.map((report) => {
              const Icon = report.icon;
              return (
                <div key={report.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <button type="button" onClick={() => openReport(report.id)} className="flex min-w-0 items-start gap-3 text-left">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span>
                      <span className="block font-medium text-slate-900">{report.title}</span>
                      <span className="block text-sm text-slate-500">{report.description}</span>
                    </span>
                  </button>
                  <div className="flex items-center gap-3 sm:shrink-0">
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", categoryTone[report.category])}>
                      {report.category}
                    </span>
                    <span className="hidden text-xs text-slate-500 md:inline">{lastGeneratedLabel(report.id)}</span>
                    <button
                      type="button"
                      onClick={() => openReport(report.id)}
                      className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700"
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Gerar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {history.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-semibold text-slate-900">Gerações recentes</h2>
            <div className="space-y-2">
              {history.slice(0, 6).map((item) => (
                <button
                  key={`${item.type}-${item.generatedAt}`}
                  type="button"
                  onClick={() => openReport(item.type)}
                  className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-left"
                >
                  <span>
                    <span className="block text-sm font-medium text-slate-900">{item.title}</span>
                    <span className="block text-xs text-slate-500">
                      {formatReportDate(item.startDate)} a {formatReportDate(item.endDate)} · {item.propertyName}
                    </span>
                  </span>
                  <span className="text-xs text-slate-500">{new Date(item.generatedAt).toLocaleString("pt-BR")}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      <ReportRunnerSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        reportId={activeReport}
        properties={propertiesQuery.data || []}
        defaultPropertyId={propertyId}
        defaultStartDate={startDate}
        defaultEndDate={endDate}
        onGenerated={() => setHistoryTick((tick) => tick + 1)}
      />
    </DashboardLayout>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof BarChart3;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
        <Icon className="h-4 w-4" />
      </div>
      <p className="text-xl font-bold text-slate-900">{value}</p>
      <p className="text-xs font-medium text-slate-600">{label}</p>
      <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}
