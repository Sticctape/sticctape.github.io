// Kiosk client. Contract: InventoryAPI README, "Kiosk". The key can send rounds and nothing else, so it is kept
// apart from the login: every call here goes out without one.
import { api, ApiError } from './api';
import type { BarState, NewItem, Round } from './pos-types';

const KEY = 'streeters.kiosk.v1';
const TIMEOUT_MS = 15_000;

export interface Kiosk { id: string; created_at: string; expires_at: string }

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

async function kioskApi<T>(path: string, opts: { method?: 'POST'; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  // Nobody is there to notice a request that hangs, so none may.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await api<T>(path, { ...opts, auth: false, signal: ctl.signal, headers: { ...opts.headers, 'X-Kiosk-Key': getKioskKey() ?? '' } });
  } catch (err) {
    throw err instanceof ApiError ? err : new ApiError('network', 0, 'We could not reach the bar.');
  } finally {
    clearTimeout(timer);
  }
}

// ---- the tablet
export const pollKiosk = () => kioskApi<{ kiosk: Kiosk; bar: BarState }>('/kiosk');
export const sendKioskRound = (body: { name: string; items: NewItem[] }, idempotencyKey: string) =>
  kioskApi<{ round: Round }>('/kiosk/rounds', { method: 'POST', body, headers: { 'Idempotency-Key': idempotencyKey } }).then(r => r.round);
export const leaveKiosk = (password: string) => kioskApi<{ ok: true }>('/kiosk/leave', { method: 'POST', body: { password } });

// ---- staff
export const startKiosk = () => api<{ kiosk: Kiosk; kiosk_key: string }>('/kiosks', { method: 'POST' });
export const listKiosks = () => api<{ kiosks: Kiosk[] }>('/kiosks').then(r => r.kiosks);
export const stopKiosk = (id: string) => api<{ ok: true }>(`/kiosks/${encodeURIComponent(id)}`, { method: 'DELETE' });
