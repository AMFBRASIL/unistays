import { apiRequest, API_BASE_URL, absoluteUrl } from '@/lib/api';
import { formatDateTime, formatDay, formatTime, initialsOf, unitLabel, type CheckinRecord, type PropertySummary, type Reservation, type Review, type Task } from './data';
import type { CartItem, GuestOrder, OrderOwner, Product, ServiceRequest, StayMessage } from './guest/guest-data';

// ---------------------------------------------------------------------------
// Tipos vindos da API
// ---------------------------------------------------------------------------
export interface ApiOrderItem { productId: number; name: string; price: number; image: string | null; quantity: number; preparation: string | null; notes: string | null }
export interface ApiOrder {
 id: number; uuid: string; orderNumber: string; status: string; stage: number; cancelled: boolean; cancelledBy?: string | null; cancelReason?: string | null; cancelMode?: 'self' | 'contact' | null; chargeType: string; payment: string; paymentConfirmed: boolean;
 total: number; guestName: string; guestId: number | null; propertyId: number; propertyName: string | null; reservationId: number | null; unitNumber: string | null;
 location: string; notes: string | null; visitor: boolean; items: ApiOrderItem[]; pixBrCode: string | null; createdAt: string; paidAt: string | null;
}
export interface ApiRequest {
 id: number; source: 'app' | 'portal'; key: string; propertyId: number | null; guestId: number | null; reservationId: number | null; requesterName: string | null; visitor: boolean;
 category: string; description: string; location: string; quantity: number | null; preferredTime: string | null; photoUrl: string | null; status: number; cancelled: boolean;
 priority: string; responsible: string | null; createdAt: string;
}
export interface ApiGuestService {
 id: number; name: string; description: string; icon: string; audience: 'all' | 'guest'; askQuantity: boolean; maxQuantity: number; askTime: boolean; askPhoto: boolean; requireDescription: boolean;
 descriptionPlaceholder: string | null; etaMinutes: number | null; availableDays: number[] | null; availableFrom: string | null; availableTo: string | null; availableNow: boolean;
}
export interface ApiMessage { id: number; sender: 'guest' | 'team'; text: string; authorName: string | null; createdAt: string }
export interface ApiConversation { key: string; name: string; detail: string; visitor: boolean; guestId: number | null; reservationId: number | null; unread: number; lastMessage: ApiMessage | null }
export interface ApiReview { id: number; propertyId: number; propertyName: string | null; reservationId: number | null; guestName: string; rating: number; category: string; comment: string; createdAt: string }
export interface ApiTerm {
 id: number; propertyId: number; propertyName: string | null; reservationId: number | null; type: 'check-in' | 'check-out'; guestName: string; email: string; phone: string;
 companions: string[]; photos: Array<{ name: string; url: string }>; signatureUrl: string; createdAt: string;
}
export interface ApiStay {
 reservationId: number; reservationNumber: string; propertyId: number; propertyName: string | null; unitId: number | null; unitNumber: string | null; unitName: string | null;
 checkIn: string; checkOut: string; checkInTime: string | null; checkOutTime: string | null; nights: number; adults: number; children: number; status: string;
 stage: 'future' | 'active' | 'finished'; total: number; paid: number; balance: number; wifiNetwork: string | null; wifiPassword: string | null;
}
export interface ApiGuestProfile { id: number; firstName: string; lastName: string; email: string | null; phone: string | null; documentNumber: string | null }
export interface ApiMe { visitor: boolean; guest: ApiGuestProfile | null; stay: ApiStay | null; stays: ApiStay[] }
export interface ApiProperty { id: number; name: string; city: string | null; state: string | null; slug: string; image: string | null; guestOrderEnabled: boolean; units?: number; occupied?: number; occupancy?: number }
export interface ApiContext { property: ApiProperty; unit: { id: number; number: string; name: string | null } | null }
export interface ApiSummary { date: string; units: number; occupied: number; occupancy: number; occupancyChange: number; arrivals: number; departures: number; activeReservations: number; guests: number }
export interface ApiFinance { month: string; revenue: number; received: number; pending: number; previous: number; growth: number | null; recent: Array<{ id: number; name: string; description: string; method: string | null; amount: number; date: string }>; charges: ApiOrder[] }
export interface ApiReports { from: string; to: string; revenue: number; growth: number | null; occupancy: number; roomNights: number; adr: number; revpar: number; lodging: number; consumption: number; daily: Array<{ date: string; occupancy: number }>; channels: Array<{ channel: string; percent: number }> }
export interface ApiMenuProduct { id: number; name: string; description: string | null; price: number; image: string | null; categoryName: string | null; isFeatured: boolean; isPromotion?: boolean; stockQuantity: number; trackInventory: boolean }
export interface DayUsePackage { id: number; name: string; description: string | null; includes: string[]; pricingType: 'per_person' | 'per_group'; priceAdult: number; priceChild: number; weekendPriceAdult: number | null; weekendPriceChild: number | null; groupSize: number | null; minPeople: number; maxPeople: number | null; startTime: string | null; endTime: string | null; highlight: boolean }
export interface DayUseFee { id: number; name: string; description: string | null; chargeType: 'per_person' | 'per_booking' | 'percent'; amount: number; appliesTo: 'all' | 'adults'; isRequired: boolean }
export interface DayUseOffer {
 available: boolean; propertyId: number; propertyName: string | null; pixAvailable: boolean; pixAutoConfirm: boolean; packages: DayUsePackage[]; fees: DayUseFee[];
 window: { today: string; minDate: string; maxDate: string };
 settings: { openTime: string; closeTime: string; availableDays: number[]; maxGuestsPerBooking: number; childAgeMin: number; childAgeMax: number; paymentMode: 'pix_on_signup' | 'on_arrival'; cancellationPolicy: string; cancellationHours: number; refundPercentage: number; rulesText: string | null };
}
export interface DayUseQuote { packageId: number; packageName: string; visitDate: string; startTime: string; endTime: string; adults: number; children: number; lines: Array<{ kind: 'package' | 'fee'; label: string; detail: string | null; quantity: number; unitPrice: number; amount: number; feeId?: number; required?: boolean }>; subtotal: number; feesTotal: number; total: number; paymentMode: 'pix_on_signup' | 'on_arrival' }
export interface DayUseSignup { booking: { uuid: string; bookingNumber: string; packageName: string; visitDate: string; adults: number; children: number; total: number; status: 'pending_payment' | 'paid' | 'pay_on_arrival' | 'cancelled' }; pix: { provider: 'efi' | 'static'; brCode: string; qrCodeDataUrl: string; amount: number; expiresAt: string | null } | null; pixError: string | null }
export interface RegistrationContractDoc { version: string; title: string; subtitle: string; parentsNotice: string; keyRules: string[]; clauses: Array<{ id: string; title: string; body: string }>; declaration: string; copyEmail: string }
export interface GuestCheckoutMethod { id: number; name: string; code: string | null; type: string; mode?: 'immediate' | 'static' | 'manual' }
export interface ApiMenuPaymentOptions { provider: string | null; integrationName: string | null; pixAvailable: boolean; pixMode?: 'immediate' | 'static' | null; guestCheckoutAvailable?: boolean; guestCheckoutMethods?: GuestCheckoutMethod[] }
export interface ApiMenu { property: { id: number; name: string; slug: string }; categories: Array<{ id: number | null; name: string; count: number }>; products: ApiMenuProduct[]; pixAvailable: boolean; paymentOptions?: ApiMenuPaymentOptions }

// ---------------------------------------------------------------------------
// Conversões para os tipos das telas
// ---------------------------------------------------------------------------
const RESERVATION_STATUS: Record<string, string> = { pending: 'Pendente', confirmed: 'Confirmada', checked_in: 'Hospedado', checked_out: 'Finalizada', cancelled: 'Cancelada', no_show: 'Não compareceu' };
export const RESERVATION_STATUS_KEY: Record<string, string> = Object.fromEntries(Object.entries(RESERVATION_STATUS).map(([key, label]) => [label, key]));
const CHANNELS: Record<string, string> = { direct: 'Direta', direta: 'Direta', walk_in: 'Balcão', 'walk-in': 'Balcão', booking: 'Booking', 'booking.com': 'Booking', airbnb: 'Airbnb', expedia: 'Expedia', website: 'Site próprio', site: 'Site próprio', booking_engine: 'Site próprio', motor: 'Site próprio', phone: 'Telefone', whatsapp: 'WhatsApp' };

function channelLabel(raw: unknown) {
 const value = String(raw || '').trim();
 if (!value) return 'Direta';
 return CHANNELS[value.toLowerCase()] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function mapReservation(r: any): Reservation {
 const guestName = `${r.guest?.firstName ?? ''} ${r.guest?.lastName ?? ''}`.trim() || 'Hóspede';
 const adults = Number(r.adults) || 0; const children = Number(r.children) || 0; const infants = Number(r.infants) || 0;
 return {
  id: String(r.id), guest: guestName, initials: initialsOf(guestName), unit: unitLabel(r.unit?.number, r.unit?.name), status: RESERVATION_STATUS[String(r.status)] ?? String(r.status),
  channel: channelLabel(r.channel || r.bookingSource || r.source), guests: adults + children + infants, amount: Number(r.totalAmount) || 0,
  checkIn: formatDay(r.checkIn), checkOut: formatDay(r.checkOut), reservationNumber: String(r.reservationNumber || r.id), propertyId: Number(r.propertyId),
  unitId: r.unitId != null ? Number(r.unitId) : null, unitNumber: r.unit?.number ? String(r.unit.number) : null, guestId: r.guestId != null ? Number(r.guestId) : null,
  checkInISO: String(r.checkIn || ''), checkOutISO: String(r.checkOut || ''), nights: Number(r.nights) || 0, adults, children,
  email: r.guest?.email || '', phone: r.guest?.phone || r.guest?.mobile || '', paid: Number(r.paidAmount) || 0,
  balance: r.balance != null ? Number(r.balance) : Math.max(0, (Number(r.totalAmount) || 0) - (Number(r.paidAmount) || 0)), notes: r.internalNotes || '',
 };
}

export function productImage(src: string | null | undefined, size: 'thumb' | 'preview' = 'thumb') {
 if (!src) return '';
 if (/^data:/i.test(src)) return src;
 return `${API_BASE_URL}/public-orders/image?size=${size}&src=${encodeURIComponent(src)}`;
}

export function mapProduct(p: ApiMenuProduct): Product {
 return {
  id: String(p.id), name: p.name, description: p.description || '', price: Number(p.price) || 0, category: p.categoryName || 'Outros',
  image: productImage(p.image), stock: Number(p.stockQuantity) || 0, trackInventory: p.trackInventory, featured: !!p.isFeatured, promotion: !!p.isPromotion,
 };
}

function orderItems(items: ApiOrderItem[]): CartItem[] {
 return items.map(item => ({
  product: { id: String(item.productId), name: item.name, description: '', price: Number(item.price) || 0, category: '', image: productImage(item.image) },
  quantity: item.quantity, notes: item.notes || '', extra: false, ...(item.preparation ? { preparation: item.preparation } : {}),
 }));
}

export function mapOrder(o: ApiOrder, owner?: OrderOwner): GuestOrder {
 const paymentState: GuestOrder['paymentState'] = o.chargeType === 'room' ? 'charged' : o.status === 'pending_payment' ? 'pending' : o.status === 'awaiting_proof' ? 'awaiting' : 'confirmed';
 return {
  id: o.id, uuid: o.uuid, orderNumber: o.orderNumber, rawStatus: o.status, reservationId: o.reservationId != null ? String(o.reservationId) : null,
  owner: owner ?? (o.visitor ? 'visitor' : 'guest'), guest: o.guestName, property: o.propertyName || '', propertyId: o.propertyId, items: orderItems(o.items),
  total: o.total, location: o.location, payment: o.payment, paymentState, status: o.stage, time: formatTime(o.createdAt), cancelled: o.cancelled,
  pixBrCode: o.pixBrCode, createdAt: o.createdAt, cancelledBy: o.cancelledBy ?? null, cancelReason: o.cancelReason ?? null, cancelMode: o.cancelMode ?? null,
 };
}

export function mapRequest(r: ApiRequest, property: string, owner?: OrderOwner): ServiceRequest {
 return {
  id: r.id, key: r.key, source: r.source, reservationId: r.reservationId != null ? String(r.reservationId) : null, owner: owner ?? (r.visitor ? 'visitor' : 'guest'),
  property, category: r.category, description: r.description, status: r.status, location: r.location || '—', time: formatTime(r.createdAt),
  responsible: r.responsible || 'Equipe', priority: r.priority, requester: r.requesterName || undefined, photoUrl: r.photoUrl, quantity: r.quantity, preferredTime: r.preferredTime,
 };
}

export function mapMessage(m: ApiMessage, owner: OrderOwner, property: string): StayMessage {
 return { id: m.id, owner, reservationId: null, property, sender: m.sender, text: m.text, time: formatTime(m.createdAt) };
}

export function mapReview(r: ApiReview): Review {
 return { id: r.id, reservationId: r.reservationId != null ? String(r.reservationId) : null, guest: r.guestName, property: r.propertyName || '', rating: r.rating, category: r.category, comment: r.comment, createdAt: formatDay(r.createdAt) };
}

export function mapTerm(t: ApiTerm): CheckinRecord {
 return {
  id: t.id, reservationId: t.reservationId != null ? String(t.reservationId) : null, type: t.type, guest: t.guestName, email: t.email, phone: t.phone,
  companions: t.companions, photoNames: t.photos.map(photo => photo.name), photos: t.photos.map(photo => ({ name: photo.name, url: absoluteUrl(photo.url) })),
  signature: absoluteUrl(t.signatureUrl), property: t.propertyName || '', createdAt: formatDateTime(t.createdAt),
 };
}

const HOUSEKEEPING_STATUS: Record<string, string> = { pending: 'Pendente', in_progress: 'Em andamento', completed: 'Concluída', blocked: 'Bloqueada' };
const PRIORITY: Record<string, string> = { low: 'Baixa', medium: 'Normal', normal: 'Normal', high: 'Alta', urgent: 'Alta', critical: 'Alta' };
export function mapHousekeeping(t: any): Task & { scheduledAt: string | null } {
 const when = t.scheduledAt || t.createdAt;
 return {
  id: Number(t.id), unit: unitLabel(t.unitNumber ? String(t.unitNumber) : null), description: t.description || t.type || 'Limpeza',
  responsible: t.assigneeName || 'Sem responsável', time: when ? new Date(when).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—',
  status: HOUSEKEEPING_STATUS[String(t.status)] ?? String(t.status), priority: PRIORITY[String(t.priority)] ?? 'Normal', scheduledAt: when ? String(when) : null,
 };
}

const MAINTENANCE_STATUS: Record<string, string> = { pending: 'Recebido', scheduled: 'Recebido', overdue: 'Recebido', in_progress: 'Em atendimento', completed: 'Resolvido', cancelled: 'Resolvido' };
export const MAINTENANCE_NEXT: Record<string, string> = { Recebido: 'in_progress', 'Em atendimento': 'completed' };
export function mapMaintenance(m: any): Task {
 return {
  id: Number(m.id), unit: m.location || m.equipment || 'Área comum', description: m.title || m.description || 'Manutenção',
  responsible: m.assignedTo || 'Sem responsável', time: formatTime(m.createdAt), status: MAINTENANCE_STATUS[String(m.status)] ?? 'Recebido',
  priority: PRIORITY[String(m.priority)] ?? 'Normal',
 };
}

export { channelLabel };
const UNIT_STATUS: Record<string, string> = { available: 'Disponível', occupied: 'Hospedado', checkout: 'Saída', cleaning: 'Em limpeza', maintenance: 'Manutenção', blocked: 'Bloqueada' };
export function unitStatusLabel(status: unknown) { return UNIT_STATUS[String(status)] ?? 'Disponível'; }

export function mapProperty(p: ApiProperty): PropertySummary {
 return { id: p.id, name: p.name, location: [p.city, p.state].filter(Boolean).join(', ') || '—', units: p.units ?? 0, occupancy: p.occupancy ?? 0, image: p.image, slug: p.slug };
}

// ---------------------------------------------------------------------------
// Chamadas
// ---------------------------------------------------------------------------
export const appApi = {
 context: (query: { propertyId?: number | undefined; unit?: string | undefined }) => apiRequest<ApiContext>('/app/context', { query, auth: false }),
 me: () => apiRequest<ApiMe>('/app/me'),
 orders: () => apiRequest<{ orders: ApiOrder[] }>('/app/orders').then(r => r.orders),
 services: (propertyId: number) => apiRequest<{ services: ApiGuestService[] }>('/app/services', { query: { propertyId }, auth: false }).then(r => r.services),
 cancelMyOrder: (uuid: string, reason: string) => apiRequest<{ order: ApiOrder }>(`/app/orders/${uuid}/cancel`, { method: 'POST', body: { reason } }).then(r => r.order),
 requests: () => apiRequest<{ requests: ApiRequest[] }>('/app/requests').then(r => r.requests),
 createRequest: (form: FormData) => apiRequest<{ request: ApiRequest }>('/app/requests', { method: 'POST', body: form }).then(r => r.request),
 messages: (propertyId: number) => apiRequest<{ messages: ApiMessage[] }>('/app/messages', { query: { propertyId } }).then(r => r.messages),
 sendMessage: (propertyId: number, text: string, name?: string) => apiRequest<{ message: ApiMessage }>('/app/messages', { method: 'POST', body: { propertyId, text, name } }).then(r => r.message),
 myReviews: () => apiRequest<{ reviews: ApiReview[] }>('/app/reviews/mine').then(r => r.reviews),
 createReview: (body: { rating: number; category: string; comment: string }) => apiRequest<{ review: ApiReview }>('/app/reviews', { method: 'POST', body }).then(r => r.review),
 myTerms: () => apiRequest<{ terms: ApiTerm[] }>('/app/terms/mine').then(r => r.terms),
 createTerm: (form: FormData) => apiRequest<{ term: ApiTerm }>('/app/terms', { method: 'POST', body: form }).then(r => r.term),
 menu: (propertyId: number) => apiRequest<ApiMenu>('/public-orders/menu', { query: { propertyId }, auth: false }),
 createOrder: (body: Record<string, unknown>) => apiRequest<{ orderUuid: string; orderNumber: string; status: string; total: number; pix: { provider: string; brCode: string; qrCodeDataUrl: string; amount: number } | null }>('/public-orders', { method: 'POST', body }),
 roomCharge: (body: Record<string, unknown>) => apiRequest<{ orderUuid: string; orderNumber: string; status: string; total: number }>('/public-orders/room-charge', { method: 'POST', body }),
 publicOrder: (uuid: string) => apiRequest<{ status: string; paymentConfirmed: boolean }>(`/public-orders/${uuid}`, { auth: false }),
 confirmPaid: (uuid: string) => apiRequest<{ status: string; alreadyPaid?: boolean }>(`/public-orders/${uuid}/confirm-paid`, { method: 'POST', auth: false }),
 submitProof: (uuid: string, file: File) => { const form = new FormData(); form.append('proof', file); return apiRequest<{ status: string; autoLiberated?: boolean; summary?: string }>(`/public-orders/${uuid}/proof`, { method: 'POST', body: form, auth: false }); },

 staffProperties: () => apiRequest<{ properties: ApiProperty[] }>('/app/staff/properties').then(r => r.properties),
 staffSummary: (propertyId: number, date: string) => apiRequest<ApiSummary>('/app/staff/summary', { query: { propertyId, date } }),
 reservations: (propertyId: number, from: string, to: string) => apiRequest<{ reservations: any[] }>('/reservations', { query: { propertyId, movementFrom: from, movementTo: to } }).then(r => r.reservations),
 reservation: (id: string) => apiRequest<{ reservation: any }>(`/reservations/${id}`).then(r => r.reservation),
 checkIn: (id: string) => apiRequest(`/reservations/${id}/check-in`, { method: 'POST' }),
 checkOut: (id: string) => apiRequest(`/reservations/${id}/check-out`, { method: 'POST' }),
 addNote: (id: string, text: string) => apiRequest<{ internalNotes: string }>(`/app/staff/reservations/${id}/notes`, { method: 'POST', body: { text } }),
 housekeeping: (propertyId: number) => apiRequest<{ tasks: any[] }>('/housekeeping', { query: { propertyId } }).then(r => r.tasks),
 updateHousekeeping: (id: number, status: string) => apiRequest(`/housekeeping/${id}`, { method: 'PUT', body: { status } }),
 maintenance: (propertyId: number) => apiRequest<{ maintenanceOrders: any[] }>('/maintenance', { query: { propertyId } }).then(r => r.maintenanceOrders),
 updateMaintenance: (id: number, status: string) => apiRequest(`/maintenance/${id}`, { method: 'PUT', body: { status } }),
 units: (propertyId: number) => apiRequest<{ units: any[] }>('/units', { query: { propertyId } }).then(r => r.units),
 staffOrders: (propertyId: number) => apiRequest<{ orders: ApiOrder[] }>('/app/staff/orders', { query: { propertyId, days: 3 } }).then(r => r.orders),
 advanceOrder: (uuid: string) => apiRequest<{ order: ApiOrder }>(`/app/staff/orders/${uuid}/advance`, { method: 'POST' }).then(r => r.order),
 cancelOrder: (uuid: string) => apiRequest<{ order: ApiOrder }>(`/app/staff/orders/${uuid}/cancel`, { method: 'POST' }).then(r => r.order),
 staffRequests: (propertyId: number) => apiRequest<{ requests: ApiRequest[] }>('/app/staff/requests', { query: { propertyId } }).then(r => r.requests),
 advanceRequest: (source: string, id: number) => apiRequest<{ request: ApiRequest }>(`/app/staff/requests/${source}/${id}/advance`, { method: 'POST' }).then(r => r.request),
 conversations: (propertyId: number) => apiRequest<{ conversations: ApiConversation[] }>('/app/staff/conversations', { query: { propertyId } }).then(r => r.conversations),
 staffMessages: (propertyId: number, key: string) => apiRequest<{ messages: ApiMessage[] }>('/app/staff/messages', { query: { propertyId, key } }).then(r => r.messages),
 staffReply: (propertyId: number, key: string, text: string) => apiRequest<{ message: ApiMessage }>('/app/staff/messages', { method: 'POST', body: { propertyId, key, text } }).then(r => r.message),
 staffReviews: (propertyId: number) => apiRequest<{ reviews: ApiReview[] }>('/app/staff/reviews', { query: { propertyId } }).then(r => r.reviews),
 staffTerms: (propertyId: number) => apiRequest<{ terms: ApiTerm[] }>('/app/staff/terms', { query: { propertyId } }).then(r => r.terms),
 staffCreateTerm: (form: FormData) => apiRequest<{ term: ApiTerm }>('/app/staff/terms', { method: 'POST', body: form }).then(r => r.term),
 finance: (propertyId: number) => apiRequest<ApiFinance>('/app/staff/finance', { query: { propertyId } }),
 reports: (propertyId: number, period: 'month' | 'previous' | '7d') => apiRequest<ApiReports>('/app/staff/reports', { query: { propertyId, period } }),
 dayUseOffer: (propertyId: number) => apiRequest<DayUseOffer>('/guests/public/day-use/offer', { query: { propertyId }, auth: false }),
 dayUseQuote: (propertyId: number, body: { packageId: number; visitDate: string; adults: number; children: number; feeIds: number[] }) => apiRequest<{ quote: DayUseQuote }>('/guests/public/day-use/quote', { method: 'POST', body: { ...body, propertyId }, auth: false }).then(r => r.quote),
 registrationContract: (stayType: 'apartment' | 'day_use') => apiRequest<RegistrationContractDoc>('/guests/public/registration-contract', { query: { stayType }, auth: false }),
 register: (form: FormData) => apiRequest<{ token: string; guest: any; dayUse: DayUseSignup | null }>('/guests/public/register', { method: 'POST', body: form, auth: false }),
 updateProfile: (name: string) => apiRequest<{ user: { name: string } }>('/users/profile', { method: 'PUT', body: { name } }).then(r => r.user),
 staffLogin: (email: string, password: string) => apiRequest<{ user: any; token: string }>('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
 products: () => apiRequest<{ products: Record<string, unknown>[] }>('/app/staff/products').then(r => r.products ?? []),
 productCategories: () => apiRequest<{ productCategories: Record<string, unknown>[] }>('/app/staff/product-categories').then(r => r.productCategories ?? []),
 unitsOfMeasure: () => apiRequest<{ unitsOfMeasure: Record<string, unknown>[] }>('/app/staff/units-of-measure').then(r => r.unitsOfMeasure ?? []),
 inventoryItems: (query?: { search?: string; propertyId?: number }) => apiRequest<{ items: Record<string, unknown>[] }>('/app/staff/inventory-items', query ? { query } : {}).then(r => r.items ?? []),
 createProduct: (body: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/app/staff/products', { method: 'POST', body }),
 updateProduct: (id: number, body: Record<string, unknown>) => apiRequest<Record<string, unknown>>(`/app/staff/products/${id}`, { method: 'PUT', body }),
 deleteProduct: (id: number) => apiRequest(`/app/staff/products/${id}`, { method: 'DELETE' }),
 createInventoryItem: (body: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/app/staff/inventory-items', { method: 'POST', body }),
 updateInventoryItem: (id: number, body: Record<string, unknown>) => apiRequest(`/app/staff/inventory-items/${id}`, { method: 'PUT', body }),
 deleteInventoryItem: (id: number) => apiRequest(`/app/staff/inventory-items/${id}`, { method: 'DELETE' }),
 createInventoryMovement: (body: Record<string, unknown>) => apiRequest('/app/staff/inventory-movements', { method: 'POST', body }),
 parseProductInvoice: (body: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/app/staff/products/parse-invoice', { method: 'POST', body }),
 uploadProductImage: (file: File) => { const form = new FormData(); form.append('image', file); return apiRequest<{ url?: string; fullUrl?: string }>('/app/staff/upload-image', { method: 'POST', body: form, query: { folder: 'products' } }); },
 reservationLogin: (reservationCode: string, lastName: string, checkInDate: string) => apiRequest<{ guest: any; token: string }>('/guests/login/reservation', { method: 'POST', body: { reservationCode, lastName, checkInDate }, auth: false }),
 guestLogin: (email: string, password: string) => apiRequest<{ guest: any; token: string }>('/guests/login', { method: 'POST', body: { email, password }, auth: false }),
};

export function dataUrlToFile(dataUrl: string, name: string): File {
 const [header, base64 = ''] = dataUrl.split(',');
 const mime = header?.match(/data:([^;]+)/)?.[1] ?? 'image/png';
 const binary = atob(base64);
 const bytes = new Uint8Array(binary.length);
 for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
 return new File([bytes], name, { type: mime });
}
