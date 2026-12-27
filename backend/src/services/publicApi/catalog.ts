export type PublicApiAction = 'read' | 'write' | 'delete';
export type PublicApiAuth = 'key' | 'user' | 'guest';
export type PublicApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface PublicApiModule {
  id: string;
  name: string;
  description: string;
}

export interface PublicApiEndpoint {
  id: string;
  module: string;
  method: PublicApiMethod;
  path: string;
  action: PublicApiAction;
  auth: PublicApiAuth;
  mutates: boolean;
  /** Liberado para qualquer chave válida, sem depender das permissões marcadas */
  alwaysAllowed?: boolean;
  summary: string;
  description: string;
  query?: string[];
  body?: Record<string, string>;
}

export const PUBLIC_API_VERSION = 'v1';

export const PUBLIC_API_MODULES: PublicApiModule[] = [
  { id: 'auth', name: 'Autenticação', description: 'Login e renovação de token de staff e hóspede' },
  { id: 'manager', name: 'Gestor', description: 'Indicadores do gerenciador em tempo real' },
  { id: 'properties', name: 'Propriedades', description: 'Empreendimentos e unidades' },
  { id: 'reservations', name: 'Reservas', description: 'Consulta de reservas, check-in e check-out' },
  { id: 'calendar', name: 'Calendário', description: 'Mapa de ocupação por unidade' },
  { id: 'housekeeping', name: 'Governança', description: 'Tarefas de limpeza e manutenção' },
  { id: 'guest', name: 'Hóspede', description: 'Estadia, cardápio, pedidos, solicitações e consumo' },
];

export const PUBLIC_API_ENDPOINTS: PublicApiEndpoint[] = [
  {
    id: 'auth.me',
    module: 'auth',
    method: 'GET',
    path: '/me',
    action: 'read',
    auth: 'key',
    mutates: false,
    alwaysAllowed: true,
    summary: 'Validar chave',
    description: 'Retorna a identidade da chave, ambiente, permissões, propriedades e limite atual. Sempre liberado para chaves válidas.',
  },
  {
    id: 'auth.login',
    module: 'auth',
    method: 'POST',
    path: '/auth/login',
    action: 'write',
    auth: 'key',
    mutates: false,
    summary: 'Login',
    description: 'Gera access token e refresh token para staff (e-mail e senha) ou hóspede (e-mail e senha ou código da reserva).',
    body: {
      type: '"staff" | "guest"',
      email: 'string',
      password: 'string',
      reservationCode: 'string (hóspede sem senha)',
      lastName: 'string (hóspede sem senha)',
      checkInDate: 'YYYY-MM-DD (hóspede sem senha)',
    },
  },
  {
    id: 'auth.refresh',
    module: 'auth',
    method: 'POST',
    path: '/auth/refresh',
    action: 'write',
    auth: 'key',
    mutates: false,
    summary: 'Renovar token',
    description: 'Troca um refresh token válido por um novo par de tokens.',
    body: { refreshToken: 'string' },
  },
  {
    id: 'manager.dashboard',
    module: 'manager',
    method: 'GET',
    path: '/manager/dashboard',
    action: 'read',
    auth: 'user',
    mutates: false,
    summary: 'Dashboard do gestor',
    description: 'Ocupação, chegadas, saídas, hóspedes na casa, receita do mês e pendências operacionais.',
    query: ['propertyId'],
  },
  {
    id: 'properties.list',
    module: 'properties',
    method: 'GET',
    path: '/properties',
    action: 'read',
    auth: 'user',
    mutates: false,
    summary: 'Listar propriedades',
    description: 'Empreendimentos liberados para a chave, com total de unidades.',
  },
  {
    id: 'reservations.list',
    module: 'reservations',
    method: 'GET',
    path: '/reservations',
    action: 'read',
    auth: 'user',
    mutates: false,
    summary: 'Listar reservas',
    description: 'Reservas com filtros por propriedade, status, período e busca, paginadas.',
    query: ['propertyId', 'status', 'from', 'to', 'search', 'page', 'limit'],
  },
  {
    id: 'calendar.list',
    module: 'calendar',
    method: 'GET',
    path: '/calendar',
    action: 'read',
    auth: 'user',
    mutates: false,
    summary: 'Calendário de ocupação',
    description: 'Unidades com as reservas que cruzam o período (máximo de 62 dias).',
    query: ['propertyId', 'from', 'to'],
  },
  {
    id: 'reservations.checkin',
    module: 'reservations',
    method: 'POST',
    path: '/reservations/{id}/checkin',
    action: 'write',
    auth: 'user',
    mutates: true,
    summary: 'Fazer check-in',
    description: 'Marca a reserva como hospedada e a unidade como ocupada.',
  },
  {
    id: 'reservations.checkout',
    module: 'reservations',
    method: 'POST',
    path: '/reservations/{id}/checkout',
    action: 'write',
    auth: 'user',
    mutates: true,
    summary: 'Fazer check-out',
    description: 'Finaliza a estadia e libera a unidade para a governança.',
  },
  {
    id: 'housekeeping.list',
    module: 'housekeeping',
    method: 'GET',
    path: '/housekeeping',
    action: 'read',
    auth: 'user',
    mutates: false,
    summary: 'Tarefas de governança',
    description: 'Tarefas de limpeza, arrumação e manutenção por status e data.',
    query: ['propertyId', 'status', 'date'],
  },
  {
    id: 'guest.stay',
    module: 'guest',
    method: 'GET',
    path: '/guest/stay',
    action: 'read',
    auth: 'guest',
    mutates: false,
    summary: 'Estadia atual',
    description: 'Reserva ativa do hóspede logado, com unidade, datas e saldo.',
  },
  {
    id: 'guest.menu',
    module: 'guest',
    method: 'GET',
    path: '/guest/menu',
    action: 'read',
    auth: 'guest',
    mutates: false,
    summary: 'Cardápio',
    description: 'Cardápio do empreendimento da estadia ativa.',
    query: ['propertyId'],
  },
  {
    id: 'guest.orders.create',
    module: 'guest',
    method: 'POST',
    path: '/guest/orders',
    action: 'write',
    auth: 'guest',
    mutates: true,
    summary: 'Criar pedido',
    description: 'Lança um pedido do cardápio na conta da hospedagem.',
    body: { items: '[{ productId: number, quantity: number }]', notes: 'string' },
  },
  {
    id: 'guest.orders.list',
    module: 'guest',
    method: 'GET',
    path: '/guest/orders',
    action: 'read',
    auth: 'guest',
    mutates: false,
    summary: 'Meus pedidos',
    description: 'Pedidos do hóspede logado, do mais recente para o mais antigo.',
  },
  {
    id: 'guest.requests.create',
    module: 'guest',
    method: 'POST',
    path: '/guest/requests',
    action: 'write',
    auth: 'guest',
    mutates: true,
    summary: 'Abrir solicitação',
    description: 'Abre uma solicitação de serviço (limpeza, manutenção, concierge…).',
    body: {
      category: 'housekeeping | maintenance | roomservice | concierge | transport | other',
      description: 'string',
      priority: 'low | normal | high | urgent',
    },
  },
  {
    id: 'guest.requests.cancel',
    module: 'guest',
    method: 'DELETE',
    path: '/guest/requests/{id}',
    action: 'delete',
    auth: 'guest',
    mutates: true,
    summary: 'Cancelar solicitação',
    description: 'Cancela uma solicitação ainda pendente do hóspede logado.',
  },
  {
    id: 'guest.consumption',
    module: 'guest',
    method: 'GET',
    path: '/guest/consumption',
    action: 'read',
    auth: 'guest',
    mutates: false,
    summary: 'Extrato de consumo',
    description: 'Hospedagem, pedidos lançados na conta, valor pago e saldo da estadia ativa.',
  },
];

const ENDPOINT_IDS = new Set(
  PUBLIC_API_ENDPOINTS.filter((endpoint) => !endpoint.alwaysAllowed).map((endpoint) => endpoint.id),
);

export function sanitizePermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map((item) => String(item)).filter((id) => ENDPOINT_IDS.has(id)))];
}

const compiled = PUBLIC_API_ENDPOINTS.map((endpoint) => ({
  endpoint,
  regex: new RegExp(`^${endpoint.path.replace(/\{[^}]+\}/g, '([^/]+)')}/?$`),
}));

export function matchPublicEndpoint(method: string, path: string): PublicApiEndpoint | null {
  const upper = method.toUpperCase();
  for (const item of compiled) {
    if (item.endpoint.method === upper && item.regex.test(path)) return item.endpoint;
  }
  return null;
}

export function publicApiBaseUrl(): string {
  const raw = (process.env.PUBLIC_API_BASE_URL || 'https://api.unistays.com.br/v1').trim();
  return raw.replace(/\/+$/, '');
}
