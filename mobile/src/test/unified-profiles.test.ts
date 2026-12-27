import { describe, expect, it } from 'vitest';
import { canPreviewScreen, screenProfile } from '@/components/unistays/profiles';
import { sessionProfile } from '@/lib/session';
describe('Separação dos perfis',()=>{
 it('não mostra telas de nenhum perfil antes do login',()=>{
  expect(canPreviewScreen(null,'/')).toBe(false);
  expect(canPreviewScreen(null,'/guest')).toBe(false);
 });
 it('gestor acessa apenas a experiência Manager',()=>{
  expect(canPreviewScreen('manager','/reservas')).toBe(true);
  expect(canPreviewScreen('manager','/guest/conta')).toBe(false);
 });
 it('hóspede acessa apenas a experiência Guest',()=>{
  expect(canPreviewScreen('guest','/guest')).toBe(true);
  expect(canPreviewScreen('guest','/guest/pedidos')).toBe(true);
  expect(canPreviewScreen('guest','/financeiro')).toBe(false);
 });
 it('distingue pedidos e solicitações dos dois perfis',()=>{
  expect(screenProfile('/pedidos')).toBe('manager');
  expect(screenProfile('/guest/pedidos')).toBe('guest');
  expect(screenProfile('/solicitacoes')).toBe('manager');
  expect(screenProfile('/guest/solicitacoes')).toBe('guest');
 });
});
describe('Perfil pela sessão do sistema',()=>{
 it('usuário da equipe abre o Manager',()=>expect(sessionProfile({kind:'staff',token:'t',user:{id:1,name:'Equipe',email:'equipe@example.com'}})).toBe('manager'));
 it('cliente com acesso abre o Guest',()=>expect(sessionProfile({kind:'guest',token:'t',guest:{id:2}})).toBe('guest'));
 it('convidado abre o layout de visitante',()=>expect(sessionProfile({kind:'visitor',visitorToken:'a'.repeat(32)})).toBe('visitor'));
 it('sem sessão não há perfil',()=>expect(sessionProfile(null)).toBeNull());
});
describe('Exploração como visitante',()=>{
 it('libera as páginas públicas do Guest sem abrir o Manager ou áreas da hospedagem',()=>{
  expect(canPreviewScreen('visitor','/guest')).toBe(true);
  expect(canPreviewScreen('visitor','/guest/cardapio')).toBe(true);
  expect(canPreviewScreen('visitor','/guest/servicos')).toBe(true);
  expect(canPreviewScreen('visitor','/guest/pedidos')).toBe(true);
  expect(canPreviewScreen('visitor','/')).toBe(false);
  expect(canPreviewScreen('visitor','/financeiro')).toBe(false);
  expect(canPreviewScreen('visitor','/guest/conta')).toBe(false);
  expect(canPreviewScreen('visitor','/guest/hospedagem')).toBe(false);
  expect(canPreviewScreen('visitor','/guest/notificacoes')).toBe(false);
 });
});
