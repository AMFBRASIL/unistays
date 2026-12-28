import {
 AirVent, AlarmClock, Baby, Bath, BedDouble, BrushCleaning, Car, Clock, Cloud, Coffee, ConciergeBell, Flame, Gift, HeartPulse, KeyRound, Lightbulb,
 Luggage, MessageCircle, PawPrint, Plug, Shirt, ShowerHead, Snowflake, SprayCan, Trash2, Tv, Umbrella, Utensils, Wifi, Wine, Wrench, type LucideIcon,
} from 'lucide-react';

/** Códigos definidos em Cadastros → Serviços do Hóspede. */
const ICONS: Record<string, LucideIcon> = {
 bell: ConciergeBell, ice: Snowflake, bath: Bath, shower: ShowerHead, hygiene: SprayCan, cleaning: BrushCleaning, bed: BedDouble, cloud: Cloud, shirt: Shirt,
 trash: Trash2, maintenance: Wrench, air: AirVent, light: Lightbulb, plug: Plug, tv: Tv, wifi: Wifi, key: KeyRound, message: MessageCircle, luggage: Luggage,
 car: Car, clock: Clock, alarm: AlarmClock, coffee: Coffee, food: Utensils, wine: Wine, flame: Flame, baby: Baby, pet: PawPrint, health: HeartPulse,
 gift: Gift, umbrella: Umbrella,
};
export const serviceIcon = (id: string): LucideIcon => ICONS[id] ?? ConciergeBell;

const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export function serviceEta(minutes: number | null): string {
 if (!minutes) return '';
 if (minutes < 60) return `${minutes} min`;
 const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
 return [days ? `${days} dia${days > 1 ? 's' : ''}` : '', hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
}
export function serviceHours(service: { availableDays: number[] | null; availableFrom: string | null; availableTo: string | null }): string {
 const days = service.availableDays ? service.availableDays.map(day => DAYS[day]).join(', ') : 'todos os dias';
 return service.availableFrom && service.availableTo ? `${days}, das ${service.availableFrom} às ${service.availableTo}` : days;
}
