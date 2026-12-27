import { describe, expect, it } from 'vitest';
import { normalizeGuestUnit, stayStage, type Review } from '@/components/unistays/data';
import { buildNotifications } from '@/components/unistays/notifications';
import { stayBalance, type GuestOrder, type ServiceRequest, type StayMessage } from '@/components/unistays/guest/guest-data';

const property = 'Ibiunature Aqua Resort';
const order = (id: number, payment: string, total: number, extra: Partial<GuestOrder> = {}): GuestOrder => ({ id, reservationId: '10', owner: 'guest', guest: 'Pedro Silva', property, items: [], total, location: 'Apartamento 03', payment, paymentState: payment === 'Conta da hospedagem' ? 'charged' : 'confirmed', status: 1, time: '12:00', cancelled: false, ...extra });
const orders = [order(1837, 'Conta da hospedagem', 45.8), order(1838, 'Conta da hospedagem', 41.8), order(1839, 'PIX', 30), order(1840, 'Conta da hospedagem', 20, { cancelled: true })];
const requests: ServiceRequest[] = [{ id: 5, key: 'app-5', reservationId: '10', owner: 'guest', property, category: 'Toalhas', description: 'Duas toalhas extras', status: 0, location: 'Apartamento 03', time: '12:10', responsible: 'Equipe', priority: 'Normal' }];
const reviews: Review[] = [{ id: 1, reservationId: '10', guest: 'Pedro Silva', property, rating: 5, category: 'Geral', comment: 'Ótimo', createdAt: '27 dez 2026' }];
const messages: StayMessage[] = [{ id: 1, owner: 'guest', reservationId: null, property, sender: 'guest', text: 'Olá', time: '12:00' }, { id: 2, owner: 'guest', reservationId: null, property, sender: 'team', text: 'Bem-vindo!', time: '12:01' }];

describe('Conta da hospedagem', () => {
 it('soma apenas pedidos não cancelados lançados na conta', () => expect(stayBalance(orders)).toBe(87.6));
 it('não mistura pagamentos de PIX ou cartão no saldo', () => expect(stayBalance(orders.filter(item => item.payment === 'PIX'))).toBe(0));
});

describe('Avisos gerados pelos dados reais', () => {
 const input = { orders, requests, checkins: [], reviews, messages, property };
 it('cria avisos para equipe e hóspede a partir dos pedidos', () => {
  const notifications = buildNotifications(input);
  expect(notifications.some(item => item.audience === 'manager' && item.title === 'Pedido #1837 atualizado')).toBe(true);
  expect(notifications.some(item => item.audience === 'guest' && item.text.includes('Pedido #1837'))).toBe(true);
 });
 it('muda o aviso quando a equipe atualiza o pedido', () => {
  const notifications = buildNotifications({ ...input, orders: orders.map(item => item.id === 1837 ? { ...item, status: 3 } : item) });
  expect(notifications.find(item => item.id.startsWith('guest-order-1837-'))?.text).toContain('Pronto');
 });
 it('avisa a equipe sobre nova solicitação e avaliação', () => {
  const notifications = buildNotifications(input);
  expect(notifications.some(item => item.audience === 'manager' && item.title === 'Nova solicitação de hóspede')).toBe(true);
  expect(notifications.some(item => item.audience === 'manager' && item.kind === 'review')).toBe(true);
 });
 it('usa a última mensagem da recepção como aviso do hóspede', () => {
  expect(buildNotifications(input).find(item => item.audience === 'guest' && item.kind === 'message')?.text).toBe('Bem-vindo!');
 });
 it('avisa a equipe quando a conversa termina com mensagem do hóspede', () => {
  const notifications = buildNotifications({ ...input, conversations: [{ key: 'guest-1', name: 'Pedro Silva', detail: 'Apto 03', visitor: false, guestId: 1, reservationId: 10, unread: 1, lastMessage: { id: 9, sender: 'guest', text: 'Preciso de ajuda', authorName: null, createdAt: '2026-12-27T12:00:00' } }] });
  expect(notifications.some(item => item.audience === 'manager' && item.kind === 'message' && item.text.includes('Preciso de ajuda'))).toBe(true);
 });
});

describe('Etapa e apartamento da estadia', () => {
 it('distingue os três momentos da home', () => {
  expect(stayStage('Hospedagem futura')).toBe('future');
  expect(stayStage('Hospedagem ativa')).toBe('active');
  expect(stayStage('Hospedagem finalizada')).toBe('finished');
 });
 it('normaliza o apartamento recebido pelo QR', () => {
  expect(normalizeGuestUnit('Apto 04')).toBe('Apartamento 04');
  expect(normalizeGuestUnit('3')).toBe('Apartamento 03');
 });
});
