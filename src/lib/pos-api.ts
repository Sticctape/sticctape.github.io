// POS v2 client. Contract: /mnt/project-files/pos/pos-api-contract.md
import { api, API_BASE } from './api';
import { forgetName, getSession, sessionExpired } from './session';
import type { BarState, CustomSpec, Item, MyRounds, NewItem, NightStats, NightSummary, PartyReceipt, QueueV2, Receipt, Round, Tab } from './pos-types';

// ---- tab key (device identity for the guest's tab) -------------------------
const TAB_KEY = 'streeters.tabKey.v1';
export const getTabKey = (): string | null => { try { return localStorage.getItem(TAB_KEY); } catch { return null; } };
export const setTabKey = (k: string) => { try { localStorage.setItem(TAB_KEY, k); } catch { /* private mode */ } };
export const clearTabKey = () => { try { localStorage.removeItem(TAB_KEY); } catch { /* ignore */ } };
const tabHeaders = (): Record<string, string> => { const k = getTabKey(); return k ? { 'X-Tab-Key': k } : {}; };

const id = (s: string) => encodeURIComponent(s);

// ---- tabs -----------------------------------------------------------------
export async function createTab(name: string, pin?: string) {
  const r = await api<{ tab: Tab; tab_key: string }>('/tabs', { method: 'POST', body: pin ? { name, pin } : { name } });
  setTabKey(r.tab_key);
  return r.tab;
}
export async function recoverTab(code: string, pin: string) {
  const r = await api<{ tab: Tab; tab_key: string }>('/tabs/recover', { method: 'POST', body: { code, pin } });
  setTabKey(r.tab_key);
  return r.tab;
}
export const getMyTab = (signal?: AbortSignal) => api<{ tab: Tab }>('/tabs/me', { signal, headers: tabHeaders() }).then(r => r.tab);
export const updateMyTab = (body: { name?: string; pin?: string | null }) =>
  api<{ tab: Tab }>('/tabs/me', { method: 'PATCH', body, headers: tabHeaders() }).then(r => r.tab);
/** Drop this device's tab key (and, with `endpoint`, its push subscription) on the server, then locally. */
export async function forgetThisDevice(endpoint?: string) {
  try {
    await api('/tabs/me/forget', { method: 'POST', body: endpoint ? { endpoint } : {}, headers: tabHeaders() });
  } finally {
    clearTabKey();
    forgetName();
  }
}

// ---- guest rounds -----------------------------------------------------------
export const placeRound = (items: NewItem[], idempotencyKey: string) =>
  api<{ round: Round }>('/rounds', { method: 'POST', body: { items }, headers: { ...tabHeaders(), 'Idempotency-Key': idempotencyKey } }).then(r => r.round);
export const myRounds = (signal?: AbortSignal) => api<MyRounds>('/rounds/mine', { signal, headers: tabHeaders() });
export const cancelItem = (itemId: string) => api<{ item: Item }>(`/items/${id(itemId)}`, { method: 'DELETE', headers: tabHeaders() }).then(r => r.item);
export const replyToItem = (itemId: string, message: string) =>
  api<{ item: Item }>(`/items/${id(itemId)}/reply`, { method: 'POST', body: { message }, headers: tabHeaders() }).then(r => r.item);
export const rateItem = (itemId: string, rating: -1 | 0 | 1) =>
  api<{ item: Item }>(`/items/${id(itemId)}/rating`, { method: 'POST', body: { rating }, headers: tabHeaders() }).then(r => r.item);
export const getReceipt = (night: string | 'all', signal?: AbortSignal) =>
  api<Receipt>(`/tabs/me/receipt?night=${id(night)}`, { signal, headers: tabHeaders() });
export const emptyCustom = (): CustomSpec => ({ base: null, vibes: [], strength: null, avoid: '', description: '', bartenders_choice: false, no_alcohol: false });

// ---- staff ----------------------------------------------------------------
export const getQueueV2 = (signal?: AbortSignal) => api<QueueV2>('/queue?v=2', { signal });
export const setItemStatus = (itemId: string, status: Item['status'], version: number, reason?: string) =>
  api<{ item: Item }>(`/items/${id(itemId)}/status`, { method: 'POST', body: { status, version, reason } }).then(r => r.item);
export const askAboutItem = (itemId: string, message: string, version: number) =>
  api<{ item: Item }>(`/items/${id(itemId)}/ask`, { method: 'POST', body: { message, version } }).then(r => r.item);
export const setMade = (itemId: string, made: { slug?: string; name?: string }) =>
  api<{ item: Item }>(`/items/${id(itemId)}/made`, { method: 'POST', body: made }).then(r => r.item);
export const setPriority = (roundId: string, priority: boolean) =>
  api<{ round: Round }>(`/rounds/${id(roundId)}/priority`, { method: 'POST', body: { priority } }).then(r => r.round);
export const saveToBa = (itemId: string) => api<{ item: Item }>(`/items/${id(itemId)}/save-to-ba`, { method: 'POST' }).then(r => r.item);
export const pauseOrdering = (paused: boolean, message?: string) => api<BarState>('/bar/pause', { method: 'POST', body: { paused, message } });
export const setOffMenu = (on: boolean) => api<BarState>('/bar/off-menu', { method: 'POST', body: { on } });
export const set86 = (slug: string, out: boolean) => api<BarState>('/menu/86', { method: 'POST', body: { slug, out } });
export const closeBarV2 = (open_items?: 'cancel' | 'complete') =>
  api<{ open: false; affected: number }>('/bar/close', { method: 'POST', body: open_items ? { open_items } : {} });

// ---- owner ----------------------------------------------------------------
export const listTabs = (q = '', signal?: AbortSignal) => api<{ tabs: Tab[] }>(`/tabs${q ? `?q=${id(q)}` : ''}`, { signal }).then(r => r.tabs);
export const updateTab = (tabId: string, body: { name?: string; banned?: boolean }) =>
  api<{ tab: Tab }>(`/tabs/${id(tabId)}`, { method: 'PATCH', body }).then(r => r.tab);
export const mergeTab = (tabId: string, into: string) => api<{ tab: Tab }>(`/tabs/${id(tabId)}/merge`, { method: 'POST', body: { into } });
export const deleteTab = (tabId: string) => api<{ ok: true }>(`/tabs/${id(tabId)}`, { method: 'DELETE' });
export const listNights = (signal?: AbortSignal) => api<{ nights: NightSummary[] }>('/stats/nights', { signal }).then(r => r.nights);
export const nightStats = (nightId: string, signal?: AbortSignal) => api<NightStats>(`/stats/nights/${id(nightId)}`, { signal });
export const partyReceipt = (nightId: string, signal?: AbortSignal) => api<PartyReceipt>(`/stats/nights/${id(nightId)}/receipt`, { signal });
/** For good, with everything ordered in them. All or none: refused (`night_open`) when one of them is still open. */
export const deleteNights = (ids: string[]) => api<{ deleted: string[] }>('/stats/nights/delete', { method: 'POST', body: { ids } });
/** CSV needs the bearer token, so fetch it as a blob and hand back an object URL. */
export async function exportCsv(opts: { from?: string; to?: string; night?: string } = {}): Promise<string> {
  const p = new URLSearchParams();
  if (opts.night) p.set('night', opts.night);
  if (opts.from) p.set('from', opts.from);
  if (opts.to) p.set('to', opts.to);
  const s = getSession();
  const res = await fetch(`${API_BASE}/stats/export.csv${p.toString() ? `?${p}` : ''}`, {
    headers: s ? { Authorization: `Bearer ${s.token}` } : {}, credentials: 'omit', cache: 'no-store',
  });
  if (res.status === 401 && s) sessionExpired();
  if (!res.ok) throw new Error('Export failed');
  return URL.createObjectURL(await res.blob());
}
