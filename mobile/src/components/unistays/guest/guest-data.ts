export const branding = { name: 'Ibiunature Aqua' };
export interface Product { id: string; name: string; description: string; price: number; category: string; image: string; stock?: number; trackInventory?: boolean; featured?: boolean }
export interface CartItem { product: Product; quantity: number; notes: string; extra: boolean; preparation?: string }
export type OrderOwner = 'guest'|'visitor'|'manager';
export interface GuestOrder {
 id: number; reservationId:string|null; owner: OrderOwner; guest: string; property: string; items: CartItem[]; total: number; location: string; payment: string;
 paymentState?: 'confirmed'|'charged'|'pending'|'awaiting'; status: number; time: string; cancelled: boolean;
 uuid?: string; orderNumber?: string; rawStatus?: string; pixBrCode?: string | null; propertyId?: number; createdAt?: string;
 cancelledBy?: string | null; cancelReason?: string | null; cancelMode?: 'self' | 'contact' | null;
}
export interface ServiceRequest { id: number; reservationId:string|null; owner: OrderOwner; property: string; category: string; description: string; status: number; location: string; time: string; responsible: string; priority: string; key?: string; source?: 'app'|'portal'; requester?: string | undefined; photoUrl?: string | null; quantity?: number | null; preferredTime?: string | null }
export interface StayMessage { id:number; owner:OrderOwner; reservationId:string|null; property:string; sender:'guest'|'team'; text:string; time:string }
export const money = (value: number) => value.toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
export const itemTotal = (item: CartItem) => Math.round(item.product.price * item.quantity * 100) / 100;
export const cartTotal = (items: CartItem[]) => Math.round(items.reduce((sum,item) => sum + itemTotal(item),0)*100)/100;
export const nextStatus = (status: number, max = 5) => Math.min(status + 1,max);
export const orderStatuses = ['Pedido recebido','Pedido aceito','Em preparo','Pronto','Saiu para entrega','Entregue'];
export function isStayCharge(order:GuestOrder) { return !order.cancelled&&order.payment==='Conta da hospedagem'; }
export function stayBalance(orders:GuestOrder[]) { return Math.round(orders.filter(isStayCharge).reduce((sum,order)=>sum+order.total,0)*100)/100; }
export function paymentStateLabel(order: GuestOrder) {
 if (order.cancelled&&order.paymentState!=='confirmed') return 'Cancelado';
 if (order.payment==='Conta da hospedagem') return 'Lançado na conta';
 if (order.paymentState==='pending') return 'Aguardando pagamento';
 if (order.paymentState==='awaiting') return order.payment==='Cartão' ? 'Pagamento na entrega' : 'Comprovante em análise';
 return 'Pagamento confirmado';
}
