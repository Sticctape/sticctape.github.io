// The signed-in session lives in localStorage so it survives reloads and the party QR flow.
// The token is a short-lived HS256 JWT from POST /login; we only read its `exp` locally.
// One exception: the bar queue on a kiosk tablet, see keepSessionInPage().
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

let pageOnly = false;
let held: Session | null = null;
/**
 * From here on this page keeps its login in memory only, so it is gone with the page: a reload, the Back button, another
 * page. For the queue on a kiosk tablet, which goes back to guests afterwards.
 */
export function keepSessionInPage() {
  dropSession();
  pageOnly = true;
}

function dropSession() {
  held = null;
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
}

export function getSession(): Session | null {
  try {
    const raw = pageOnly ? null : localStorage.getItem(KEY);
    if (!raw && !held) return null;
    const s = raw ? JSON.parse(raw) as Session : held;
    if (!s || typeof s.token !== 'string' || !ROLES.includes(s.role)) return null;
    if (s.exp && s.exp * 1000 < Date.now()) {
      // Expired while the page sat open (or closed): tell everyone, the same way an API 401 does, so pages show
      // their signed-out state and the sign-in dialog opens instead of a screen that silently stops working.
      sessionExpired();
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

/** The browser refuses to keep anything for this site, so a sign-in would be gone on the next page. */
export class StorageBlocked extends Error {}

export function setSession(role: Role, token: string) {
  const s: Session = { role, token, exp: decodeExp(token) };
  if (pageOnly) held = s;
  else try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { throw new StorageBlocked(); }
  emit(s);
}

export function clearSession() {
  dropSession();
  emit(null);
}

let ending = false;
let booting = typeof window !== 'undefined';
if (booting) setTimeout(() => { booting = false; }, 0);
/**
 * The login ended on its own (token expired, or the API answered 401): drop it, notify like a sign out
 * (onSessionChange / streeters:session) and fire streeters:expired so the page asks to sign in again.
 * Deferred a tick so a getSession() call in the middle of a render never re-enters the listeners.
 */
export function sessionExpired() {
  dropSession();
  if (ending) return;
  ending = true;
  // Found already expired as the page loads (e.g. a guest back a week later): pages show their signed-out
  // state, but nothing pops up uninvited. `quiet` tells the listener.
  const quiet = booting;
  queueMicrotask(() => {
    ending = false;
    emit(null);
    document.dispatchEvent(new CustomEvent('streeters:expired', { detail: { quiet } }));
  });
}

// Fire at the token's expiry, not just whenever something next happens to read the session.
let expiryTimer: number | undefined;
function scheduleExpiry(s: Session | null) {
  if (typeof window === 'undefined') return;
  clearTimeout(expiryTimer);
  if (!s?.exp) return;
  // setTimeout overflows past ~24.8 days; check again then.
  const wait = Math.min(s.exp * 1000 - Date.now() + 500, 2 ** 31 - 1);
  expiryTimer = window.setTimeout(() => { if (getSession()) scheduleExpiry(getSession()); }, Math.max(0, wait));
}

export function onSessionChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(s: Session | null) {
  scheduleExpiry(s);
  for (const fn of listeners) fn(s);
  document.dispatchEvent(new CustomEvent('streeters:session', { detail: s }));
}

// Another tab signed in or out.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === KEY && !pageOnly) emit(getSession());
  });
  // Timers stall while a phone sleeps: check again when the page comes back.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') getSession(); });
  scheduleExpiry(getSession());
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
