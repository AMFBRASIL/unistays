import type { DemoProfile } from '@/components/unistays/profiles';

export interface StaffUser { id: number; name: string; email: string; avatar?: string | null; group?: { name?: string } | null; properties?: Array<{ id: number; name: string }> }
export interface GuestUser { id: number; firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null; documentNumber?: string | null }

export type AppSession =
 | { kind: 'staff'; token: string; user: StaffUser }
 | { kind: 'guest'; token: string; guest: GuestUser }
 | { kind: 'visitor'; visitorToken: string };

const KEY = 'unistays-app-session';
const VISITOR_KEY = 'unistays-app-visitor';
let current: AppSession | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function storage(): Storage | null {
 try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

export function getSession(): AppSession | null {
 if (!loaded) {
  const raw = storage()?.getItem(KEY);
  if (raw) { try { current = JSON.parse(raw) as AppSession; } catch { current = null; } }
  loaded = typeof window !== 'undefined';
 }
 return current;
}

export function setSession(session: AppSession | null) {
 current = session;
 loaded = true;
 const store = storage();
 if (store) {
  if (session) store.setItem(KEY, JSON.stringify(session)); else store.removeItem(KEY);
 }
 listeners.forEach(listener => listener());
}

export function subscribeSession(listener: () => void) {
 listeners.add(listener);
 return () => { listeners.delete(listener); };
}

export function visitorToken(): string {
 const store = storage();
 const saved = store?.getItem(VISITOR_KEY);
 if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved;
 const bytes = new Uint8Array(16);
 crypto.getRandomValues(bytes);
 const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
 store?.setItem(VISITOR_KEY, token);
 return token;
}

export function sessionProfile(session: AppSession | null): DemoProfile {
 if (!session) return null;
 return session.kind === 'staff' ? 'manager' : session.kind === 'guest' ? 'guest' : 'visitor';
}
