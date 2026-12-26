import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  Printer,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { api, type GeneratedReport } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  REPORT_CATALOG,
  addDaysISO,
  formatReportDate,
  todayISO,
  writeReportHistory,
  type ReportId,
} from "@/lib/reportCatalog";

interface PropertyOption {
  id: number;
  name: string;
}

interface ReportRunnerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportId: ReportId | null;
  properties: PropertyOption[];
  defaultPropertyId: string;
  defaultStartDate: string;
  defaultEndDate: string;
  onGenerated?: () => void;
}

const STEPS = [
  { id: "report", title: "Relatório", description: "Escolha a análise", icon: Sparkles },
  { id: "filters", title: "Filtros", description: "Período e propriedade", icon: Filter },
  { id: "result", title: "Resultado", description: "Indicadores e tabela", icon: CheckCircle2 },
  { id: "export", title: "Exportação", description: "CSV e impressão", icon: Download },
];

const PERIODS = [
  { id: "7", label: "7 dias", days: 6 },
  { id: "30", label: "30 dias", days: 29 },
  { id: "90", label: "90 dias", days: 89 },
  { id: "month", label: "Este mês", days: null },
  { id: "custom", label: "Personalizado", days: null },
] as const;

function formatCell(value: string | number | undefined, format?: string) {
  if (value === undefined || value === null || value === "") return "—";
  if (format === "money") {
    return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (format === "percent") return `${Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  if (format === "number") return Number(value).toLocaleString("pt-BR");
  if (format === "date") return formatReportDate(String(value));
  return String(value);
}

function csvEscape(value: string) {
  if (/[",\n;]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function ReportRunnerSheet({
  open,
  onOpenChange,
  reportId,
  properties,
  defaultPropertyId,
  defaultStartDate,
  defaultEndDate,
  onGenerated,
}: ReportRunnerSheetProps) {
  const [step, setStep] = useState(0);
  const [selectedId, setSelectedId] = useState<ReportId | null>(reportId);
  const [propertyId, setPropertyId] = useState(defaultPropertyId);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("30");
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<GeneratedReport | null>(null);

  const selected = REPORT_CATALOG.find((item) => item.id === selectedId) || null;
  const propertyName =
    propertyId === "all"
      ? "Todas as propriedades"
      : properties.find((property) => String(property.id) === propertyId)?.name || "Propriedade";

  useEffect(() => {
    if (!open) return;
    setSelectedId(reportId);
    setPropertyId(defaultPropertyId);
    setStartDate(defaultStartDate);
    setEndDate(defaultEndDate);
    setPeriod("30");
    setReport(null);
    setError(null);
    setLoading(false);
    setStep(reportId ? 1 : 0);
  }, [open, reportId, defaultPropertyId, defaultStartDate, defaultEndDate]);

  const progress = ((step + 1) / STEPS.length) * 100;

  const applyPeriod = (next: (typeof PERIODS)[number]["id"]) => {
    setPeriod(next);
    const end = todayISO();
    if (next === "month") {
      setStartDate(`${end.slice(0, 8)}01`);
      setEndDate(end);
      return;
    }
    const preset = PERIODS.find((item) => item.id === next);
    if (preset?.days != null) {
      setEndDate(end);
      setStartDate(addDaysISO(end, -preset.days));
    }
  };

  const generate = async () => {
    if (!selectedId) {
      toast.error("Escolha um relatório para continuar");
      return false;
    }
    if (selectedId !== "forecast" && startDate > endDate) {
      toast.error("A data inicial deve ser anterior à data final");
      return false;
    }
    setLoading(true);
    setError(null);
    const res = await api.generateReport(selectedId, {
      startDate: selectedId === "forecast" ? undefined : startDate,
      endDate: selectedId === "forecast" ? undefined : endDate,
      propertyId,
    });
    setLoading(false);
    if (!res.success || !res.data) {
      const message = res.error?.message || "Não foi possível gerar o relatório";
      setError(message);
      toast.error(message);
      return false;
    }
    setReport(res.data);
    writeReportHistory({
      type: selectedId,
      title: res.data.title,
      generatedAt: res.data.generatedAt,
      startDate: res.data.filters.startDate,
      endDate: res.data.filters.endDate,
      propertyName: res.data.filters.propertyName,
    });
    onGenerated?.();
    return true;
  };

  const goNext = async () => {
    if (step === 0 && !selectedId) {
      toast.error("Escolha um relatório para continuar");
      return;
    }
    if (step === 1) {
      const ok = await generate();
      if (!ok) return;
      setStep(2);
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
  };

  const downloadCsv = () => {
    if (!report) return;
    const header = report.columns.map((column) => csvEscape(column.label)).join(";");
    const lines = report.rows.map((row) =>
      report.columns.map((column) => csvEscape(formatCell(row[column.key], column.format))).join(";"),
    );
    const csv = ["\uFEFF" + header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${report.type}-${report.filters.startDate}-${report.filters.endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Arquivo CSV baixado");
  };

  const printReport = () => {
    window.print();
  };

  const chartIsCategory = Boolean(report?.series[0] && "label" in report.series[0]);
  const chartSeries = report?.seriesKeys[0] ? [report.seriesKeys[0]] : [];

  const summaryRows = useMemo(
    () => [
      { label: "Relatório", value: selected?.title || "—" },
      { label: "Propriedade", value: propertyName },
      {
        label: "Período",
        value:
          selectedId === "forecast"
            ? "Próximos 90 dias"
            : `${formatReportDate(startDate)} a ${formatReportDate(endDate)}`,
      },
      { label: "Linhas", value: report ? String(report.rows.length) : "—", emphasis: true },
    ],
    [selected?.title, propertyName, selectedId, startDate, endDate, report],
  );

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title={selected?.title || "Novo relatório"}
      subtitle="Monte o recorte, gere os números reais da operação e exporte o resultado."
      badge="Relatórios"
      badgeIcon={Sparkles}
      progress={progress}
      headerMeta={`Etapa ${step + 1} de ${STEPS.length}`}
      headerImage={INTEGRATION_HEADER_IMAGE}
      maxWidthClass="sm:max-w-7xl"
      contentClassName="bg-slate-50"
      sidebar={
        <div className="flex h-full flex-col">
          <LateralSheetStepNav
            steps={STEPS}
            currentIndex={step}
            onStepClick={(index) => {
              if (index <= step || (index === 2 && report) || (index === 3 && report)) setStep(index);
            }}
          />
          <div className="mt-auto">
            <LateralSheetSummary rows={summaryRows} />
          </div>
        </div>
      }
      mobileNav={
        <div className="flex gap-2 px-3 py-2">
          {STEPS.map((item, index) => (
            <span
              key={item.id}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                step === index ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500",
              )}
            >
              {item.title}
            </span>
          ))}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button
            variant="outline"
            className="h-11 rounded-xl"
            onClick={() => (step === 0 ? onOpenChange(false) : setStep(step - 1))}
          >
            {step === 0 ? "Fechar" : "Voltar"}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button
              className="h-11 min-w-[160px] rounded-xl bg-slate-900 hover:bg-slate-800"
              onClick={goNext}
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Gerando...
                </>
              ) : step === 1 ? (
                "Gerar relatório"
              ) : (
                "Continuar"
              )}
            </Button>
          ) : (
            <Button className="h-11 min-w-[160px] rounded-xl bg-slate-900 hover:bg-slate-800" onClick={downloadCsv} disabled={!report}>
              <Download className="mr-2 h-4 w-4" />
              Baixar CSV
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5 p-4 sm:p-6">
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {REPORT_CATALOG.map((item) => {
              const Icon = item.icon;
              const active = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={cn(
                    "rounded-2xl border p-4 text-left transition-all",
                    active
                      ? "border-slate-900 bg-white shadow-md ring-1 ring-slate-900"
                      : "border-slate-200 bg-white hover:border-slate-300",
                  )}
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-1 text-sm text-slate-500">{item.description}</p>
                  <span className="mt-3 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    {item.category}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-slate-500" />
                <h3 className="font-semibold text-slate-900">Recorte da análise</h3>
              </div>
              {selectedId === "forecast" ? (
                <p className="mb-4 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
                  A previsão usa as reservas já confirmadas para hoje e os próximos 89 dias.
                </p>
              ) : (
                <div className="mb-4 flex flex-wrap gap-2">
                  {PERIODS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyPeriod(item.id)}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-sm font-medium",
                        period === item.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Propriedade</Label>
                  <select
                    value={propertyId}
                    onChange={(event) => setPropertyId(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="all">Todas as propriedades</option>
                    {properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.name}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedId !== "forecast" && (
                  <>
                    <div className="space-y-2">
                      <Label>Data inicial</Label>
                      <Input
                        type="date"
                        value={startDate}
                        onChange={(event) => {
                          setPeriod("custom");
                          setStartDate(event.target.value);
                        }}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Data final</Label>
                      <Input
                        type="date"
                        value={endDate}
                        onChange={(event) => {
                          setPeriod("custom");
                          setEndDate(event.target.value);
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
            {selected && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Relatório selecionado</p>
                <p className="mt-1 text-lg font-semibold text-slate-900">{selected.title}</p>
                <p className="text-sm text-slate-500">{selected.description}</p>
              </div>
            )}
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5 print:bg-white">
            {loading && (
              <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin" />
                Gerando relatório com os dados da operação...
              </div>
            )}
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            {report && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {report.kpis.map((kpi) => (
                    <div key={kpi.key} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{kpi.label}</p>
                      <p className="mt-2 text-2xl font-bold text-slate-900">{kpi.value}</p>
                      {kpi.hint ? <p className="mt-1 text-xs text-slate-500">{kpi.hint}</p> : null}
                    </div>
                  ))}
                </div>

                {report.series.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <p className="mb-3 text-sm font-semibold text-slate-900">Evolução</p>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        {chartIsCategory ? (
                          <BarChart data={report.series}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            {chartSeries.map((series) => (
                              <Bar
                                key={series.key}
                                dataKey={series.key}
                                name={series.label}
                                fill="#0f172a"
                                radius={[6, 6, 0, 0]}
                              />
                            ))}
                          </BarChart>
                        ) : (
                          <AreaChart data={report.series}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(value) => formatReportDate(String(value)).slice(0, 5)} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip labelFormatter={(value) => formatReportDate(String(value))} />
                            {chartSeries.map((series) => (
                              <Area
                                key={series.key}
                                type="monotone"
                                dataKey={series.key}
                                name={series.label}
                                stroke="#0f172a"
                                fill="#cbd5e1"
                              />
                            ))}
                          </AreaChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 xl:grid-cols-2">
                  {report.breakdowns.map((breakdown) => (
                    <div key={breakdown.title} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <p className="mb-3 text-sm font-semibold text-slate-900">{breakdown.title}</p>
                      <div className="space-y-2">
                        {breakdown.rows.length === 0 && <p className="text-sm text-slate-500">Sem dados neste recorte.</p>}
                        {breakdown.rows.map((row) => (
                          <div key={row.label} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                            <div>
                              <p className="text-sm font-medium text-slate-800">{row.label}</p>
                              {row.meta ? <p className="text-xs text-slate-500">{row.meta}</p> : null}
                            </div>
                            <div className="text-right">
                              <p className="text-sm font-semibold text-slate-900">
                                {breakdown.title.toLowerCase().includes("ocupação")
                                  ? `${row.value.toLocaleString("pt-BR")}%`
                                  : row.value.toLocaleString("pt-BR")}
                              </p>
                              {typeof row.share === "number" && !breakdown.title.toLowerCase().includes("ocupação") ? (
                                <p className="text-xs text-slate-500">{row.share.toLocaleString("pt-BR")}%</p>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <p className="text-sm font-semibold text-slate-900">Detalhamento</p>
                    <p className="text-xs text-slate-500">
                      {formatReportDate(report.filters.startDate)} a {formatReportDate(report.filters.endDate)} · {report.filters.propertyName}
                    </p>
                  </div>
                  <div className="max-h-[420px] overflow-auto">
                    <table className="min-w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wider text-slate-500">
                        <tr>
                          {report.columns.map((column) => (
                            <th key={column.key} className="px-4 py-3 font-semibold">
                              {column.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {report.rows.length === 0 && (
                          <tr>
                            <td className="px-4 py-8 text-center text-slate-500" colSpan={report.columns.length}>
                              Nenhum registro encontrado para este recorte.
                            </td>
                          </tr>
                        )}
                        {report.rows.map((row, index) => (
                          <tr key={index} className="border-t border-slate-100">
                            {report.columns.map((column) => (
                              <td key={column.key} className="whitespace-nowrap px-4 py-2.5 text-slate-700">
                                {formatCell(row[column.key], column.format)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="mb-2 text-sm font-semibold text-slate-900">Notas do cálculo</p>
                  <ul className="space-y-1 text-sm text-slate-500">
                    {report.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-lg font-semibold text-slate-900">Exportar resultado</p>
              <p className="mt-1 text-sm text-slate-500">
                O arquivo leva o detalhamento gerado, com o mesmo período e a mesma propriedade.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={downloadCsv}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4 text-left hover:border-slate-400"
                >
                  <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                  <span>
                    <span className="block font-semibold text-slate-900">Baixar CSV</span>
                    <span className="text-sm text-slate-500">Abre no Excel e em qualquer planilha</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={printReport}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4 text-left hover:border-slate-400"
                >
                  <Printer className="h-5 w-5 text-slate-700" />
                  <span>
                    <span className="block font-semibold text-slate-900">Imprimir</span>
                    <span className="text-sm text-slate-500">Usa a impressão do navegador</span>
                  </span>
                </button>
              </div>
            </div>
            {report && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-semibold text-slate-900">{report.title}</p>
                <p className="mt-1 text-sm text-slate-500">
                  Gerado em {new Date(report.generatedAt).toLocaleString("pt-BR")} · {report.rows.length} linhas
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </LateralSheet>
  );
}
