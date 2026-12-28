import { describe, expect, it } from 'vitest';
import { customerNameSchema, checkoutSchema, changeProductQuantity, validCheckoutCart, deliveryLocation, repeatOrderItems, canReleasePix, PIX_COUNTDOWN_SECONDS, formatPixCountdown, productLimit } from '@/components/unistays/guest/checkout';
import { paymentStateLabel, type CartItem, type Product } from '@/components/unistays/guest/guest-data';
import { mapOrder, mapProduct, type ApiOrder } from '@/components/unistays/live';

const menu: Product[] = [
 { id: '1', name: 'Picanha suína', description: 'Espetinho de picanha suína', price: 22.9, category: 'Espetinhos', image: '', stock: 12, trackInventory: true },
 { id: '5', name: 'Porção de mandioca', description: '', price: 30, category: 'Porções', image: '', stock: 0, trackInventory: true },
 { id: '7', name: 'Água', description: '', price: 5, category: 'Bebidas', image: '', stock: 0, trackInventory: false },
];
const item: CartItem = { product: menu[0]!, quantity: 1, notes: '', extra: false };
const apiOrder: ApiOrder = { id: 1837, uuid: 'u-1', orderNumber: 'PED-1837', status: 'paid', stage: 1, cancelled: false, chargeType: 'pix', payment: 'PIX', paymentConfirmed: true, total: 22.9, guestName: 'Maria', guestId: null, propertyId: 10, propertyName: 'Ibiunature Aqua Resort', reservationId: null, unitNumber: null, location: 'Retirada no balcão', notes: null, visitor: true, items: [{ productId: 1, name: 'Picanha suína', price: 22.9, image: null, quantity: 1, preparation: 'Ao ponto', notes: null }], pixBrCode: null, createdAt: '2026-12-27T12:00:00', paidAt: null };

describe('Cardápio e carrinho', () => {
 it('exige nome válido e normaliza espaços', () => {
  expect(customerNameSchema.safeParse(' ').success).toBe(false);
  expect(customerNameSchema.safeParse('<script>').success).toBe(false);
  expect(customerNameSchema.parse('  Maria   José  ')).toBe('Maria José');
 });
 it('retira a última unidade e remove o produto', () => expect(changeProductQuantity([item], item.product.id, -1)).toEqual([]));
 it('retira uma unidade preservando os demais produtos e observações', () => {
  const cart = [item, { ...item, quantity: 2, notes: 'Sem sal' }];
  expect(changeProductQuantity(cart, item.product.id, -1)).toEqual([item, { ...cart[1], quantity: 1 }]);
 });
 it('respeita o estoque do cardápio e rejeita produtos fora dele', () => {
  expect(validCheckoutCart([{ ...item, quantity: 13 }], menu)).toBe(false);
  expect(validCheckoutCart([{ ...item, product: { ...item.product, id: '999' } }], menu)).toBe(false);
  expect(validCheckoutCart([], menu)).toBe(false);
  expect(validCheckoutCart([item], menu)).toBe(true);
 });
 it('bloqueia produto esgotado, mas libera produto sem controle de estoque', () => {
  expect(productLimit(menu[1]!)).toBe(0);
  expect(validCheckoutCart([{ ...item, product: menu[1]! }], menu)).toBe(false);
  expect(productLimit(menu[2]!)).toBe(99);
 });
 it('rejeita preço alterado no carrinho', () => expect(validCheckoutCart([{ ...item, product: { ...item.product, price: 1 } }], menu)).toBe(false));
 it('aceita só preferências disponíveis para o produto', () => {
  expect(validCheckoutCart([{ ...item, preparation: 'Bem passado' }], menu)).toBe(true);
  expect(validCheckoutCart([{ ...item, preparation: 'Opção inexistente' }], menu)).toBe(false);
 });
 it('repete com preços atuais, remove esgotados e limita ao estoque', () => {
  const repeated = repeatOrderItems([{ ...item, product: { ...item.product, price: 1 }, quantity: 20 }, { ...item, product: menu[1]! }], menu);
  expect(repeated).toHaveLength(1);
  expect(repeated[0]).toMatchObject({ quantity: 12, product: { price: 22.9 } });
 });
});

describe('Entrega e pagamento', () => {
 it('exige mesa, apartamento ou ponto de encontro, sem exigir detalhe para retirada', () => {
  expect(deliveryLocation('Restaurante', '')).toBeNull();
  expect(deliveryLocation('Restaurante', '12')).toBe('Restaurante · Mesa 12');
  expect(deliveryLocation('Apartamento', '03')).toBe('Apartamento 03');
  expect(deliveryLocation('Retirada no balcão', '')).toBe('Retirada no balcão');
 });
 it('aceita somente pontos predefinidos na piscina, sem texto livre', () => {
  for (const point of ['Bar', 'Piscina']) {
   const location = `Área da piscina · ${point}`;
   expect(deliveryLocation('Área da piscina', point)).toBe(location);
   expect(checkoutSchema.safeParse({ name: 'Maria', location, payment: 'PIX' }).success).toBe(true);
  }
  for (const detail of ['', 'Mesa 4', 'bar', 'Recepção']) {
   expect(deliveryLocation('Área da piscina', detail)).toBeNull();
   expect(checkoutSchema.safeParse({ name: 'Maria', location: `Área da piscina · ${detail}`, payment: 'PIX' }).success).toBe(false);
  }
 });
 it('mostra o cronômetro de 15 minutos do PIX', () => {
  expect(PIX_COUNTDOWN_SECONDS).toBe(900);
  expect(formatPixCountdown(900)).toBe('15:00');
  expect(formatPixCountdown(59)).toBe('00:59');
  expect(formatPixCountdown(-1)).toBe('00:00');
 });
 it('só libera o pedido com PIX confirmado', () => {
  expect(canReleasePix('pending')).toBe(false);
  expect(canReleasePix('expired')).toBe(false);
  expect(canReleasePix('confirmed')).toBe(true);
 });
});

describe('Conversão dos dados da API', () => {
 it('converte o produto do cardápio público', () => {
  expect(mapProduct({ id: 3, name: 'Coca-Cola', description: null, price: 7, image: null, categoryName: 'Bebidas', isFeatured: true, isPromotion: true, stockQuantity: 4, trackInventory: true })).toMatchObject({ id: '3', category: 'Bebidas', stock: 4, featured: true, promotion: true, image: '' });
 });
 it('mantém etapa, pagamento e itens do pedido', () => {
  const order = mapOrder(apiOrder);
  expect(order).toMatchObject({ id: 1837, uuid: 'u-1', owner: 'visitor', status: 1, paymentState: 'confirmed', total: 22.9 });
  expect(order.items[0]).toMatchObject({ quantity: 1, preparation: 'Ao ponto', product: { name: 'Picanha suína' } });
 });
 it('identifica PIX pendente, comprovante em análise e conta da hospedagem', () => {
  expect(paymentStateLabel(mapOrder({ ...apiOrder, status: 'pending_payment', stage: 0 }))).toBe('Aguardando pagamento');
  expect(paymentStateLabel(mapOrder({ ...apiOrder, status: 'awaiting_proof', stage: 0 }))).toBe('Comprovante em análise');
  expect(paymentStateLabel(mapOrder({ ...apiOrder, chargeType: 'room', payment: 'Conta da hospedagem' }))).toBe('Lançado na conta');
  expect(paymentStateLabel(mapOrder({ ...apiOrder, status: 'cancelled', cancelled: true, stage: 0 }))).toBe('Cancelado');
 });
});
