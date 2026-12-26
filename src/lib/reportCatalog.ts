import {
  BarChart3,
  BedDouble,
  DollarSign,
  FileText,
  LineChart,
  PieChart,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ReportId =
  | "occupancy"
  | "revenue"
  | "adr-revpar"
  | "guests"
  | "forecast"
  | "channels"
  | "housekeeping"
  | "financial"
  | "cancellations";

export interface ReportDefinition {
  id: ReportId;
  icon: LucideIcon;
  title: string;
  description: string;
  category: "Operacional" | "Financeiro" | "CRM" | "Comercial";
  popular?: boolean;
}

export const REPORT_CATALOG: ReportDefinition[] = [
  {
    id: "occupancy",
    icon: BedDouble,
    title: "Relatório de Ocupação",
    description: "Taxa de ocupação por período, tipo de quarto e canal",
    category: "Operacional",
    popular: true,
  },
  {
    id: "revenue",
    icon: DollarSign,
    title: "Receita por Canal",
    description: "Faturamento detalhado por canal de distribuição",
    category: "Financeiro",
    popular: true,
  },
  {
    id: "adr-revpar",
    icon: TrendingUp,
    title: "ADR & RevPAR",
    description: "Métricas de performance de receita por quarto",
    category: "Financeiro",
    popular: true,
  },
  {
    id: "guests",
    icon: Users,
    title: "Perfil de Hóspedes",
    description: "Análise demográfica e comportamental dos hóspedes",
    category: "CRM",
  },
  {
    id: "forecast",
    icon: LineChart,
    title: "Previsão de Demanda",
    description: "Ocupação já reservada para os próximos 90 dias",
    category: "Operacional",
  },
  {
    id: "channels",
    icon: PieChart,
    title: "Mix de Canais",
    description: "Distribuição de reservas por canal de venda",
    category: "Comercial",
  },
  {
    id: "housekeeping",
    icon: BedDouble,
    title: "Governança",
    description: "Produtividade e status de limpeza por responsável",
    category: "Operacional",
  },
  {
    id: "financial",
    icon: FileText,
    title: "Demonstrativo Financeiro",
    description: "Receitas, despesas e resultado por categoria",
    category: "Financeiro",
  },
  {
    id: "cancellations",
    icon: BarChart3,
    title: "Cancelamentos",
    description: "Análise de cancelamentos e no-shows por período",
    category: "Operacional",
  },
];

export const REPORT_CATEGORIES = ["Operacional", "Financeiro", "CRM", "Comercial"] as const;

export const REPORT_HISTORY_KEY = "unistays.reports.history";

export interface ReportHistoryItem {
  type: ReportId;
  title: string;
  generatedAt: string;
  startDate: string;
  endDate: string;
  propertyName: string;
}

export function readReportHistory(): ReportHistoryItem[] {
  try {
    const raw = localStorage.getItem(REPORT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ReportHistoryItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeReportHistory(item: ReportHistoryItem) {
  const next = [item, ...readReportHistory().filter((entry) => entry.generatedAt !== item.generatedAt)].slice(0, 40);
  localStorage.setItem(REPORT_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function todayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysISO(iso: string, amount: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatReportDate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}
