// The signed-in session lives in localStorage so it survives reloads and the party QR flow.
// The token is a short-lived HS256 JWT from POST /login; we only read its `exp` locally.
import { ORDER_ROLES, QUEUE_ROLES, SPEC_ROLES, type Role } from './types';

const KEY = 'streeters.session.v1';
const NAME_KEY = 'streeters.guestName';

export interface Session {
  role: Role;
  token: string;
  exp: number | null; // unix seconds
}

type Listener = (s: Session | null) => void;
const listeners = new Set<Listener>();

function decodeExp(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = JSON.parse(json).exp;
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

const ROLES: Role[] = ['owner', 'staff', 'friend', 'customer'];

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s || typeof s.token !== 'string' || !ROLES.includes(s.role)) return null;
    if (s.exp && s.exp * 1000 < Date.now()) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function setSession(role: Role, token: string) {
  const s: Session = { role, token, exp: decodeExp(token) };
  localStorage.setItem(KEY, JSON.stringify(s));
  emit(s);
}

export function clearSession() {
  localStorage.removeItem(KEY);
  emit(null);
}

export function onSessionChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(s: Session | null) {
  for (const fn of listeners) fn(s);
  document.dispatchEvent(new CustomEvent('streeters:session', { detail: s }));
}

// Another tab signed in or out.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === KEY) emit(getSession());
  });
}

export const canSeeSpecs = (r?: Role | null) => !!r && SPEC_ROLES.includes(r);
export const canOrder = (r?: Role | null) => !!r && ORDER_ROLES.includes(r);
export const canRunQueue = (r?: Role | null) => !!r && QUEUE_ROLES.includes(r);

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  staff: 'Bar staff',
  friend: 'Friend of the bar',
  customer: 'Guest',
};

export function rememberedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* private mode */
  }
}

export function forgetName() {
  try {
    localStorage.removeItem(NAME_KEY);
  } catch {
    /* private mode */
  }
}
