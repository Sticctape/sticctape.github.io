// Kiosk client. Contract: InventoryAPI README, "Kiosk". The key can send rounds and nothing else, so it is kept
// apart from the login: every call here goes out without one. With the tablet's PIN it also opens the bar queue.
import { api } from './api';
import type { BarState, NewItem, Round } from './pos-types';
import type { Role } from './types';

const KEY = 'streeters.kiosk.v1';

export interface Kiosk { id: string; created_at: string; expires_at: string; pin: boolean }
export const PIN_LENGTH = 4;
export const isPin = (v: string) => /^\d{4}$/.test(v);

let memory: string | null = null; // private mode: the kiosk still works until the page is closed
export const getKioskKey = (): string | null => { try { return localStorage.getItem(KEY) ?? memory; } catch { return memory; } };
export function setKioskKey(k: string) {
  memory = k;
  try { localStorage.setItem(KEY, k); } catch { /* private mode */ }
}
export function clearKioskKey() {
  memory = null;
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
}

/** The kitchen panel shows these pages in a frame and marks the button of the one that is up. It sees no address. */
export const tellFrame = (page: 'kiosk' | 'queue') => { if (parent !== window) parent.postMessage({ streeters: page }, '*'); };

/** Asked before a tablet changes pages: with no line it would end on the browser's error page, and in a frame it stays there. */
export async function siteAnswers(path: string) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8_000);
  try {
    return (await fetch(path, { method: 'HEAD', cache: 'no-store', signal: ctl.signal })).status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const kioskApi = <T>(path: string, opts: { method?: 'POST'; body?: unknown; headers?: Record<string, string> } = {}) =>
  api<T>(path, { ...opts, auth: false, headers: { ...opts.headers, 'X-Kiosk-Key': getKioskKey() ?? '' } });

// ---- the tablet
export const pollKiosk = () => kioskApi<{ kiosk: Kiosk; bar: BarState }>('/kiosk');
export const sendKioskRound = (body: { name: string; items: NewItem[] }, idempotencyKey: string) =>
  kioskApi<{ round: Round }>('/kiosk/rounds', { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }).then(r => r.round);
/** The login is for the queue on this tablet, and ends when the kiosk is switched off. */
export const unlockQueue = (pin: string) => kioskApi<{ role: Role; token: string }>('/kiosk/unlock', { method: 'POST', body: { pin } });
/** Gives this tablet a (new) PIN, and opens the queue like unlockQueue. */
export const setKioskPin = (password: string, pin: string) =>
  kioskApi<{ role: Role; token: string }>('/kiosk/pin', { method: 'POST', body: { password, pin } });
export const leaveKiosk = (password: string) => kioskApi<{ ok: true }>('/kiosk/leave', { method: 'POST', body: { password } });

// ---- staff
export const startKiosk = (pin?: string) => api<{ kiosk: Kiosk; kiosk_key: string }>('/kiosks', { method: 'POST', body: pin ? { pin } : undefined });
export const listKiosks = () => api<{ kiosks: Kiosk[] }>('/kiosks').then(r => r.kiosks);
export const stopKiosk = (id: string) => api<{ ok: true }>(`/kiosks/${encodeURIComponent(id)}`, { method: 'DELETE' });
