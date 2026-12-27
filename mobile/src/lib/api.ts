import { getSession, setSession } from './session';

export const API_BASE_URL = String(import.meta.env['VITE_API_URL'] || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
 status: number;
 code: string | undefined;
 constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code; }
}

function errorCode(payload: unknown) {
 const error = (payload as { error?: unknown; code?: unknown } | null)?.error;
 const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : (payload as { code?: unknown } | null)?.code;
 return typeof code === 'string' ? code : undefined;
}

type Body = Record<string, unknown> | unknown[] | FormData | undefined;
interface RequestOptions { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: Body; query?: Record<string, string | number | boolean | null | undefined>; auth?: boolean; signal?: AbortSignal }

function errorMessage(payload: unknown, status: number) {
 const data = payload as { error?: unknown; message?: unknown } | null;
 if (data && typeof data.error === 'string') return data.error;
 if (data && data.error && typeof (data.error as { message?: unknown }).message === 'string') return (data.error as { message: string }).message;
 if (data && typeof data.message === 'string') return data.message;
 if (status === 429) return 'Muitas tentativas em pouco tempo. Aguarde um instante e tente novamente.';
 if (status >= 500) return 'O servidor não respondeu como esperado. Tente novamente em instantes.';
 return 'Não foi possível concluir a solicitação.';
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
 const { method = 'GET', body, query, auth = true, signal } = options;
 const url = new URL(`${API_BASE_URL}${path}`, typeof window === 'undefined' ? 'http://localhost' : window.location.origin);
 for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
 const headers: Record<string, string> = { Accept: 'application/json' };
 const session = auth ? getSession() : null;
 if (session?.kind === 'staff' || session?.kind === 'guest') headers['Authorization'] = `Bearer ${session.token}`;
 if (session?.kind === 'visitor') headers['X-Visitor-Token'] = session.visitorToken;
 let payload: BodyInit | null = null;
 if (body instanceof FormData) payload = body;
 else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
 let response: Response;
 try {
  response = await fetch(url.toString(), { method, headers, body: payload, signal: signal ?? null, cache: 'no-store' });
 } catch (error) {
  if ((error as Error)?.name === 'AbortError') throw error;
  throw new ApiError('Sem conexão com o servidor. Confira sua internet e tente novamente.', 0);
 }
 const text = await response.text();
 let json: unknown = null;
 if (text) { try { json = JSON.parse(text); } catch { json = null; } }
 if (!response.ok || (json as { success?: boolean } | null)?.success === false) {
  if (response.status === 401 && session && session.kind !== 'visitor') setSession(null);
  throw new ApiError(errorMessage(json, response.status), response.status, errorCode(json));
 }
 const data = json as { data?: T } | null;
 return (data && 'data' in data ? data.data : json) as T;
}

export function absoluteUrl(path: string | null | undefined) {
 if (!path) return '';
 if (/^(https?:|data:|blob:)/i.test(path)) return path;
 const origin = API_BASE_URL.replace(/\/api\/v\d+$/i, '');
 return `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
}
