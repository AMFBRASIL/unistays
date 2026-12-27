import { describe, it, expect } from 'vitest';
import { advanceStatus, orderFlow, requestFlow, updateReservationStatus } from '../components/unistays/data';
describe('Fluxos de status Unistays',()=>{
 it('avança pedidos de Novo até Entregue sem ultrapassar o estado final',()=>{expect(orderFlow.map(s=>advanceStatus(s,orderFlow))).toEqual(['Aceito','Em preparo','Pronto','Em entrega','Entregue','Entregue']);});
 it('atende solicitações no fluxo Recebido → Em atendimento → Resolvido',()=>{expect(advanceStatus('Recebido',requestFlow)).toBe('Em atendimento');expect(advanceStatus('Em atendimento',requestFlow)).toBe('Resolvido');expect(advanceStatus('Resolvido',requestFlow)).toBe('Resolvido');});
 it('check-in de uma reserva confirmada hospeda o hóspede',()=>{expect(updateReservationStatus('Confirmada','check-in')).toBe('Hospedado');expect(updateReservationStatus('Cancelada','check-in')).toBe('Cancelada');});
 it('check-out finaliza uma reserva hospedada',()=>{expect(updateReservationStatus('Hospedado','check-out')).toBe('Finalizada');expect(updateReservationStatus('Pendente','check-out')).toBe('Pendente');});
});
