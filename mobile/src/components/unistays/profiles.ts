// O perfil vem da conta autenticada: equipe (usuários do sistema) → Manager; hóspede com acesso ao portal → Guest.
export type AccountProfile = 'manager' | 'guest';
export type AppProfile = AccountProfile | 'visitor' | null;
export type DemoProfile = AppProfile;
export function screenProfile(pathname: string): AccountProfile {
 return pathname === '/guest' || pathname.startsWith('/guest/') ? 'guest' : 'manager';
}
const visitorPaths = new Set(['/guest','/guest/cardapio','/guest/carrinho','/guest/pedidos','/guest/servicos','/guest/solicitacoes','/guest/informacoes','/guest/lazer','/guest/mensagens','/guest/identificacao']);
export function canPreviewScreen(profile: AppProfile, pathname: string) {
 if (profile === 'visitor') return visitorPaths.has(pathname);
 return profile !== null && profile === screenProfile(pathname);
}
