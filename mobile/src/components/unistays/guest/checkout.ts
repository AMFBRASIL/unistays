import { z } from 'zod';
import type { CartItem, Product } from './guest-data';

export function productDetails(product: Product) {
 const category = product.category.toLowerCase();
 const stock = product.trackInventory === false ? MAX_PRODUCT_QUANTITY : Math.max(0, Math.floor(product.stock ?? MAX_PRODUCT_QUANTITY));
 const ingredients = product.description || 'Composição a confirmar com a equipe.';
 const allergens = 'Em caso de alergia ou restrição alimentar, fale com a equipe antes de pedir.';
 if (/espet|churras|carne|grelh/.test(category)) return { stock, ingredients, allergens, options: ['Ao ponto', 'Bem passado'], extra: false };
 if (/suco/.test(category)) return { stock, ingredients, allergens, options: ['Sem açúcar', 'Com açúcar'], extra: false };
 if (/por[cç]/.test(category)) return { stock, ingredients, allergens, options: ['Padrão', 'Sem sal'], extra: false };
 return { stock, ingredients, allergens, options: ['Padrão'], extra: false };
}
export function productLimit(product: Product) { return Math.min(MAX_PRODUCT_QUANTITY, productDetails(product).stock); }
export const poolMeetingPoints = ['Bar', 'Piscina'] as const;
function isPoolMeetingPoint(detail: string) { return poolMeetingPoints.some(point => point === detail); }
export function deliveryLocation(place: string, detail: string) {
 if (place === 'Retirada no balcão' || /^Apartamento [\p{L}\d -]+$/u.test(place)) return place;
 if (place === 'Área da piscina') return isPoolMeetingPoint(detail) ? `Área da piscina · ${detail}` : null;
 const parsed = z.string().trim().min(1, 'Informe o apartamento, a mesa ou o ponto de encontro.').max(60).regex(/^[\p{L}\p{M}\d .#-]+$/u).safeParse(detail);
 if (!parsed.success) return null;
 if (place === 'Apartamento') return `Apartamento ${parsed.data}`;
 if (place === 'Restaurante') return `Restaurante · Mesa ${parsed.data}`;
 return null;
}
export type PixState = 'pending'|'expired'|'confirmed';
export const PIX_COUNTDOWN_SECONDS = 15 * 60;
export function formatPixCountdown(seconds: number) {
 const remaining = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
 return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
}
export function canReleasePix(state: PixState) { return state === 'confirmed'; }
export function repeatOrderItems(items: CartItem[], menu: Product[]) {
 const cart: CartItem[] = [];
 for (const item of items) {
  const product = menu.find(p => p.id === item.product.id);
  if (!product) continue;
  const details = productDetails(product);
  const quantity = Math.min(item.quantity, productLimit(product) - productQuantity(cart, product.id));
  if (quantity > 0) cart.push({ ...item, product, quantity, extra: false, ...(item.preparation ? { preparation: details.options.includes(item.preparation) ? item.preparation : details.options[0] ?? 'Padrão' } : {}) });
 }
 return cart;
}

export const MAX_PRODUCT_QUANTITY = 99;
export const customerNameSchema = z.string().trim().min(2, 'Informe pelo menos 2 caracteres.').max(60, 'Use até 60 caracteres.').regex(/^[\p{L}\p{M}][\p{L}\p{M} '\-]*$/u, 'Use apenas letras, espaços, apóstrofo ou hífen.').transform(name => name.replace(/\s+/g, ' '));
export const checkoutSchema = z.object({
 name: customerNameSchema,
 location: z.string().trim().min(2).max(100).refine(value => value === 'Retirada no balcão' || /^Apartamento [\p{L}\d -]+$/u.test(value) || /^Restaurante · Mesa [\p{L}\p{M}\d .#-]+$/u.test(value) || poolMeetingPoints.some(point => value === `Área da piscina · ${point}`), 'Detalhe o local de entrega.'),
 payment: z.enum(['PIX', 'Cartão', 'Conta da hospedagem']),
});
export function productQuantity(cart: CartItem[], id: string) {
 return cart.filter(item => item.product.id === id).reduce((total, item) => total + item.quantity, 0);
}
export function changeProductQuantity(cart: CartItem[], id: string, delta: number): CartItem[] {
 if (delta !== -1 && delta !== 1) return cart;
 if (delta === 1) {
  if (productQuantity(cart, id) >= MAX_PRODUCT_QUANTITY) return cart;
  const index = cart.findIndex(item => item.product.id === id && !item.extra && !item.notes);
  return cart.map((item, n) => n === index ? { ...item, quantity: item.quantity + 1 } : item);
 }
 const index = cart.map(item => item.product.id).lastIndexOf(id);
 return cart.map((item, n) => n === index ? { ...item, quantity: item.quantity - 1 } : item).filter(item => item.quantity > 0);
}
export function validCheckoutCart(cart: CartItem[], menu: Product[]) {
 return cart.length > 0 && cart.every(item => {
  const product = menu.find(p => p.id === item.product.id);
  return !!product && product.price === item.product.price && Number.isInteger(item.quantity) && item.quantity > 0 && productQuantity(cart, item.product.id) <= productLimit(product) && item.notes.length <= 300 && (!item.preparation || productDetails(product).options.includes(item.preparation));
 });
}
