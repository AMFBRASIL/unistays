import type { ComponentType } from "react";
import {
  AirVent, AlarmClock, Baby, Bath, BedDouble, Brush, Car, Clock, Cloud, Coffee, ConciergeBell, Flame, Gift, HeartPulse, KeyRound, Lightbulb,
  Luggage, MessageCircle, PawPrint, Plug, Shirt, ShowerHead, Snowflake, SprayCan, Trash2, Tv, Umbrella, Utensils, Wifi, Wine, Wrench,
} from "lucide-react";
import type { GuestServiceInput } from "@/lib/api";

type Icon = ComponentType<{ className?: string }>;

/** Mesmos códigos aceitos pelo backend (GuestServiceCatalog) e pelo app (guest/service-icons.ts). */
export const SERVICE_ICONS: Array<{ id: string; label: string; icon: Icon }> = [
  { id: "bell", label: "Concierge", icon: ConciergeBell },
  { id: "ice", label: "Gelo", icon: Snowflake },
  { id: "bath", label: "Banho", icon: Bath },
  { id: "shower", label: "Chuveiro", icon: ShowerHead },
  { id: "hygiene", label: "Higiene", icon: SprayCan },
  { id: "cleaning", label: "Limpeza", icon: Brush },
  { id: "bed", label: "Cama", icon: BedDouble },
  { id: "cloud", label: "Travesseiro", icon: Cloud },
  { id: "shirt", label: "Lavanderia", icon: Shirt },
  { id: "trash", label: "Lixo", icon: Trash2 },
  { id: "maintenance", label: "Manutenção", icon: Wrench },
  { id: "air", label: "Ar-condicionado", icon: AirVent },
  { id: "light", label: "Iluminação", icon: Lightbulb },
  { id: "plug", label: "Elétrica", icon: Plug },
  { id: "tv", label: "TV", icon: Tv },
  { id: "wifi", label: "Wi-Fi", icon: Wifi },
  { id: "key", label: "Chave", icon: KeyRound },
  { id: "message", label: "Mensagem", icon: MessageCircle },
  { id: "luggage", label: "Bagagem", icon: Luggage },
  { id: "car", label: "Transporte", icon: Car },
  { id: "clock", label: "Horário", icon: Clock },
  { id: "alarm", label: "Despertar", icon: AlarmClock },
  { id: "coffee", label: "Café", icon: Coffee },
  { id: "food", label: "Refeição", icon: Utensils },
  { id: "wine", label: "Bebidas", icon: Wine },
  { id: "flame", label: "Churrasco", icon: Flame },
  { id: "baby", label: "Bebê", icon: Baby },
  { id: "pet", label: "Pet", icon: PawPrint },
  { id: "health", label: "Saúde", icon: HeartPulse },
  { id: "gift", label: "Surpresa", icon: Gift },
  { id: "umbrella", label: "Piscina", icon: Umbrella },
];

export const serviceIcon = (id: string): Icon => SERVICE_ICONS.find((i) => i.id === id)?.icon ?? ConciergeBell;

export const DEPARTMENTS: Array<{ id: string; label: string; tone: string }> = [
  { id: "housekeeping", label: "Governança", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  { id: "maintenance", label: "Manutenção", tone: "bg-orange-50 text-orange-700 ring-orange-200" },
  { id: "reception", label: "Recepção", tone: "bg-violet-50 text-violet-700 ring-violet-200" },
  { id: "food", label: "Alimentos e bebidas", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  { id: "leisure", label: "Lazer", tone: "bg-pink-50 text-pink-700 ring-pink-200" },
  { id: "other", label: "Outros", tone: "bg-slate-100 text-slate-700 ring-slate-200" },
];

export const departmentOf = (id: string) => DEPARTMENTS.find((d) => d.id === id) ?? DEPARTMENTS[DEPARTMENTS.length - 1];

export const WEEK_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export const EMPTY_SERVICE: GuestServiceInput = {
  name: "",
  description: "",
  icon: "bell",
  department: "reception",
  priority: "normal",
  propertyIds: null,
  audience: "all",
  askQuantity: false,
  maxQuantity: 10,
  askTime: true,
  askPhoto: false,
  requireDescription: false,
  descriptionPlaceholder: "",
  etaMinutes: null,
  availableDays: null,
  availableFrom: null,
  availableTo: null,
  isActive: true,
};

/** Modelos para começar um cadastro novo com tudo preenchido. */
export const SERVICE_TEMPLATES: Array<Partial<GuestServiceInput> & { name: string; icon: string }> = [
  { name: "Lavanderia", description: "Suas roupas lavadas e passadas", icon: "shirt", department: "housekeeping", askQuantity: true, maxQuantity: 30, etaMinutes: 1440, availableFrom: "08:00", availableTo: "17:00", descriptionPlaceholder: "Quais peças e algum cuidado especial?" },
  { name: "Café no quarto", description: "Comece o dia sem sair da cama", icon: "coffee", department: "food", askQuantity: true, maxQuantity: 6, etaMinutes: 40, availableFrom: "07:00", availableTo: "10:00", audience: "guest", descriptionPlaceholder: "Alguma restrição alimentar?" },
  { name: "Kit churrasco", description: "Carvão, grelha e utensílios", icon: "flame", department: "leisure", etaMinutes: 30, descriptionPlaceholder: "Para quantas pessoas?" },
  { name: "Ar-condicionado", description: "Ajuda para climatizar o ambiente", icon: "air", department: "maintenance", priority: "high", askPhoto: true, requireDescription: true, etaMinutes: 30, descriptionPlaceholder: "O que está acontecendo com o aparelho?" },
  { name: "Transporte", description: "Traslados e passeios sob consulta", icon: "car", department: "reception", askQuantity: true, maxQuantity: 10, requireDescription: true, descriptionPlaceholder: "Destino e número de passageiros" },
  { name: "Decoração especial", description: "Surpreenda em uma data importante", icon: "gift", department: "reception", audience: "guest", requireDescription: true, descriptionPlaceholder: "Qual a ocasião e a data?" },
];

export function formatMinutes(minutes: number | null): string {
  if (minutes == null) return "Sem prazo";
  if (minutes < 60) return `${minutes} min`;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  return [days ? `${days}d` : "", hours ? `${hours}h` : "", rest ? `${rest}min` : ""].filter(Boolean).join(" ");
}

export function scheduleLabel(s: Pick<GuestServiceInput, "availableDays" | "availableFrom" | "availableTo">): string {
  const days = s.availableDays && s.availableDays.length < 7 ? s.availableDays.map((d) => WEEK_DAYS[d]).join(", ") : "Todos os dias";
  return s.availableFrom && s.availableTo ? `${days} · ${s.availableFrom}–${s.availableTo}` : `${days} · 24h`;
}
