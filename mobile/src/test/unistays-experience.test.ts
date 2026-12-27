import { describe, expect, it } from 'vitest';
import { averageRating, checkinReady } from '@/components/unistays/data';
import { mapReservation, mapHousekeeping, mapMaintenance, MAINTENANCE_NEXT, unitStatusLabel, channelLabel } from '@/components/unistays/live';
import { reportPeriods } from '@/components/unistays/more';

describe('Reservas vindas do sistema de gestão', () => {
 it('converte status, canal, unidade, hóspedes e saldo', () => {
  const reservation = mapReservation({ id: 48290, reservationNumber: 'RES-48290', status: 'checked_in', channel: 'booking', adults: 2, children: 1, infants: 0, totalAmount: '1500.00', paidAmount: '500', checkIn: '2026-12-26', checkOut: '2026-12-29', nights: 3, propertyId: 10, unitId: 3, guest: { firstName: 'Pedro', lastName: 'Silva', email: 'pedro@example.com' }, unit: { number: '3' }, internalNotes: 'Chegada tarde' });
  expect(reservation).toMatchObject({ id: '48290', guest: 'Pedro Silva', initials: 'PS', status: 'Hospedado', channel: 'Booking', unit: 'Apto 03', guests: 3, amount: 1500, paid: 500, balance: 1000, notes: 'Chegada tarde', nights: 3 });
 });
 it('usa nomes amigáveis para canais desconhecidos', () => {
  expect(channelLabel('')).toBe('Direta');
  expect(channelLabel('decolar')).toBe('Decolar');
 });
});

describe('Operação', () => {
 it('traduz a governança e a manutenção', () => {
  expect(mapHousekeeping({ id: 1, unitNumber: '4', status: 'completed', assigneeName: 'Ana', scheduledAt: '2026-12-27T10:00:00' })).toMatchObject({ unit: 'Apto 04', status: 'Concluída', responsible: 'Ana', scheduledAt: '2026-12-27T10:00:00' });
  const repair = mapMaintenance({ id: 2, title: 'Chuveiro', location: 'Apto 05', status: 'in_progress', priority: 'urgent' });
  expect(repair).toMatchObject({ status: 'Em atendimento', priority: 'Alta', unit: 'Apto 05' });
  expect(MAINTENANCE_NEXT[repair.status]).toBe('completed');
 });
 it('traduz o status das unidades', () => {
  expect(unitStatusLabel('occupied')).toBe('Hospedado');
  expect(unitStatusLabel('maintenance')).toBe('Manutenção');
  expect(unitStatusLabel('desconhecido')).toBe('Disponível');
 });
 it('monta os períodos dos relatórios a partir da data atual', () => {
  expect(reportPeriods('2026-12-27').map(period => period.label)).toEqual(['01 – 27 dez 2026', 'Novembro 2026', 'Últimos 7 dias']);
  expect(reportPeriods('2027-01-05')[1]?.label).toBe('Dezembro 2026');
 });
});

describe('Consolidação das avaliações', () => {
 it('calcula a média das notas do empreendimento', () => {
  expect(averageRating([{rating: 5}, {rating: 4}, {rating: 3}].map((review, id) => ({...review, id, reservationId: null, guest: 'Hóspede', property: 'Ibiunature Aqua', category: 'Geral', comment: 'Comentário', createdAt: 'Agora'})))).toBe(4);
 });
 it('não inventa média quando não há avaliações', () => expect(averageRating([])).toBe(0));
});

describe('Regras do termo digital', () => {
 it('exige assinatura e aceite', () => {
  expect(checkinReady('', true)).toBe(false);
  expect(checkinReady('assinatura', false)).toBe(false);
  expect(checkinReady('assinatura', true)).toBe(true);
 });
 it('exige todos os itens do checklist de saída', () => {
  expect(checkinReady('assinatura', true, [true, false, true])).toBe(false);
  expect(checkinReady('assinatura', true, [true, true, true])).toBe(true);
 });
});
