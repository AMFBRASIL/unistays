export interface Reservation {
 id: string; guest: string; initials: string; unit: string; status: string; channel: string; guests: number; amount: number; checkIn: string; checkOut: string;
 reservationNumber: string; propertyId: number; unitId: number | null; unitNumber: string | null; guestId: number | null;
 checkInISO: string; checkOutISO: string; nights: number; adults: number; children: number;
 email: string; phone: string; paid: number; balance: number; notes: string;
}
export interface PropertySummary { id: number; name: string; location: string; units: number; occupancy: number; image: string | null; slug: string }
export interface Review { id:number; reservationId:string|null; guest:string; property:string; rating:number; category:string; comment:string; createdAt:string; }
export interface CheckinRecord { id:number; reservationId:string|null; type:'check-in'|'check-out'; guest:string; email:string; phone:string; companions:string[]; photoNames:string[]; photos?:Array<{name:string;url:string}>; signature:string; property:string; createdAt:string; }
export function averageRating(reviews:Review[]) { return reviews.length ? reviews.reduce((sum,review)=>sum+review.rating,0)/reviews.length : 0; }
export function checkinReady(signature:string, accepted:boolean, checkoutChecks:boolean[]=[]) { return signature.length>0 && accepted && checkoutChecks.every(Boolean); }
export type StayStage = 'future'|'active'|'finished';
export function stayStage(status:string):StayStage { return status==='Hospedagem futura'?'future':status==='Hospedagem finalizada'?'finished':'active'; }
export function stageStatus(stage:StayStage) { return stage==='future'?'Hospedagem futura':stage==='finished'?'Hospedagem finalizada':'Hospedagem ativa'; }
export function normalizeGuestUnit(value:string) { const match=value.match(/\d{1,3}/);return match?`Apartamento ${match[0].padStart(2,'0')}`:value.trim(); }
export interface Task { id:number; unit:string; description: string; responsible:string; time:string; status:string; priority:string; }
export function advanceStatus(status:string, flow:readonly string[]) { const index=flow.indexOf(status); return flow[Math.min(index+1,flow.length-1)] ?? status; }
export const orderFlow = ['Novo','Aceito','Em preparo','Pronto','Em entrega','Entregue'] as const;
export const requestFlow = ['Recebido','Em atendimento','Resolvido'] as const;
export function updateReservationStatus(status:string, action:'check-in'|'check-out') { return action==='check-in' && status==='Confirmada' ? 'Hospedado' : action==='check-out' && status==='Hospedado' ? 'Finalizada' : status; }
export const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

const MONTHS = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
export function toDate(value: string | Date | null | undefined): Date | null {
 if (!value) return null;
 const date = value instanceof Date ? value : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
 return Number.isNaN(date.getTime()) ? null : date;
}
export function isoDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
export function todayISO() { return isoDate(new Date()); }
export function formatDay(value: string | Date | null | undefined) { const date=toDate(value); return date?`${String(date.getDate()).padStart(2,'0')} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`:'—'; }
export function formatShortDay(value: string | Date | null | undefined) { const date=toDate(value); return date?`${String(date.getDate()).padStart(2,'0')} ${MONTHS[date.getMonth()]}`:'—'; }
export function formatTime(value: string | Date | null | undefined) {
 const date=toDate(value); if(!date) return '';
 const hour=date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
 const today=new Date(); const yesterday=new Date(); yesterday.setDate(today.getDate()-1);
 if (isoDate(date)===isoDate(today)) return hour;
 if (isoDate(date)===isoDate(yesterday)) return `Ontem, ${hour}`;
 return `${formatShortDay(date)}, ${hour}`;
}
export function formatDateTime(value: string | Date | null | undefined) { const date=toDate(value); return date?date.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):''; }
export function initialsOf(name: string) { return name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]?.toUpperCase()??'').join('') || '·'; }
export function unitLabel(number: string | null | undefined, name?: string | null) { if (number) return /^\d+$/.test(number)?`Apto ${number.padStart(2,'0')}`:number; return name || 'Sem unidade'; }
