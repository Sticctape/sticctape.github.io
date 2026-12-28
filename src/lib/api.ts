// Thin client for https://streeter.cc/api/v2 (configurable with PUBLIC_API_BASE at build time).
import { getSession, sessionExpired } from './session';
import type { Bar, Cocktail, CocktailPage, Menu, Order, OrderStatus, QueueSnapshot, Role } from './types';

export const API_BASE = (import.meta.env.PUBLIC_API_BASE || 'https://streeter.cc/api/v2').replace(/\/+$/, '');

export type ApiErrorKind = 'network' | 'unauthorized' | 'forbidden' | 'not_found' | 'rate_limited' | 'conflict' | 'invalid' | 'server';

export class ApiError extends Error {
  /** Machine-readable `code` and any extra fields from the error body (POS v2 errors). */
  public code: string | null = null;
  public data: Record<string, unknown> = {};
  constructor(public kind: ApiErrorKind, public status: number, message: string) {
    super(message);
  }
}

const KIND: Record<number, ApiErrorKind> = { 400: 'invalid', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 429: 'rate_limited' };

const FRIENDLY: Record<ApiErrorKind, string> = {
  network: 'We could not reach the bar. Check your connection and try again.',
  unauthorized: 'Your session has ended. Please sign in again.',
  forbidden: 'You do not have access to that.',
  not_found: 'We could not find that.',
  rate_limited: 'Easy there - too many requests. Try again in a minute.',
  conflict: 'That could not be done right now.',
  invalid: 'Something in that request was not right.',
  server: 'The bar is having trouble right now. Try again shortly.',
};

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Sent as JSON; a Blob (a photo) is sent as it is. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  auth?: boolean; // default true: send the token if we have one
  /** Give up after this long (default 15 s, a minute for a photo). Counts as "could not reach the bar". */
  timeoutMs?: number;
}

/** A stalled connection (weak wifi, a phone changing networks) must not leave a button on "Sending..." for minutes. */
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;
/** For a request that makes something new without a key against doubles: giving up early invites a second try. */
export const CREATE_TIMEOUT_MS = 60_000;

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  const session = opts.auth === false ? null : getSession();
  if (session) headers.Authorization = `Bearer ${session.token}`;
  const blob = opts.body instanceof Blob ? opts.body : null;
  if (opts.body !== undefined) headers['Content-Type'] = blob?.type || 'application/json';

  const ctl = new AbortController();
  const stop = () => ctl.abort();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; stop(); }, opts.timeoutMs ?? (blob ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS));
  if (opts.signal?.aborted) stop();
  opts.signal?.addEventListener('abort', stop, { once: true });
  const done = () => { clearTimeout(timer); opts.signal?.removeEventListener('abort', stop); };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: blob ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
      signal: ctl.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch (err) {
    done();
    if ((err as Error)?.name === 'AbortError' && !timedOut) throw err;
    throw new ApiError('network', 0, FRIENDLY.network);
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch (err) {
    if (opts.signal?.aborted && !timedOut) throw err;
    // The answer stopped halfway: that is no answer. A SyntaxError (by name: Safari has its own) is an empty or non-JSON body.
    if ((err as Error)?.name !== 'SyntaxError') throw new ApiError('network', 0, FRIENDLY.network);
  } finally {
    done();
  }

  if (!res.ok) {
    const kind = KIND[res.status] ?? 'server';
    // A 401 with a token means it expired or was revoked: drop it so the UI asks to sign in again.
    // A 401 for a missing/unknown tab key ("tab_required") or a wrong tab PIN ("bad_pin") is not a dead login.
    const code401 = (data as { code?: unknown })?.code;
    const tabOnly = code401 === 'tab_required' || code401 === 'bad_pin';
    if (kind === 'unauthorized' && session && path !== '/login' && !tabOnly) sessionExpired();
    const serverMsg = typeof (data as { error?: unknown })?.error === 'string' ? (data as { error: string }).error : '';
    const message = kind === 'server' || kind === 'network' || !serverMsg ? FRIENDLY[kind] : serverMsg;
    const e = new ApiError(kind, res.status, message);
    if (data && typeof data === 'object') {
      e.data = data as Record<string, unknown>;
      if (typeof e.data.code === 'string') e.code = e.data.code;
    }
    throw e;
  }
  return data as T;
}

export const friendlyError = (err: unknown) =>
  err instanceof ApiError ? err.message : FRIENDLY.network;

// ---- endpoints -----------------------------------------------------------

export const login = (password: string) =>
  api<{ role: Role; token: string }>('/login', { method: 'POST', body: { password }, auth: false });

export const getBar = (signal?: AbortSignal) => api<Bar>('/bar', { signal });

// Photo URLs must be the API's own photo paths; anything else is dropped (the glass shows instead).
// Resolved against API_BASE so a cross-origin base (local dev) works too.
const PHOTO_PATH = /^\/api\/v2\/(photos\/[a-z0-9-]{1,120}\/\d{1,10}-[0-9a-f]{8}(\/thumb)?|bottle-photos\/[A-F0-9]{10}-[A-F0-9]{8}|song-art\/[0-9a-f]{40})$/;
export function photo(url: string | null | undefined) {
  if (!url || !PHOTO_PATH.test(url)) return null;
  try {
    return /^https?:\/\//i.test(API_BASE) ? new URL(url, API_BASE).href : url;
  } catch {
    return null;
  }
}
function withPhotos(c: Cocktail): Cocktail {
  return { ...c, image: photo(c.image), thumb: photo(c.thumb), placeholder: c.placeholder || null };
}

const menuPhotos = (m: Menu): Menu => ({
  ...m,
  categories: m.categories.map(cat => ({ ...cat, items: cat.items.map(i => ({ ...i, cocktail: i.cocktail && withPhotos(i.cocktail) })) })),
});
export const getMenu = (signal?: AbortSignal) => api<Menu>('/menu', { signal }).then(menuPhotos);
/** One party's menu, live or announced. 404 when it isn't shown to this visitor. */
export const getPartyMenu = (slug: string, signal?: AbortSignal) =>
  api<Menu>(`/parties/${encodeURIComponent(slug)}/menu`, { signal }).then(menuPhotos);

export interface CocktailQuery {
  q?: string;
  ingredient?: string;
  in_stock?: boolean;
  sort?: string;
  page?: number;
}

export function listCocktails(query: CocktailQuery, signal?: AbortSignal) {
  const p = new URLSearchParams();
  if (query.q) p.set('q', query.q);
  if (query.ingredient) p.set('ingredient', query.ingredient);
  if (query.in_stock) p.set('in_stock', 'true');
  if (query.sort) p.set('sort', query.sort);
  if (query.page && query.page > 1) p.set('page', String(query.page));
  const qs = p.toString();
  return api<CocktailPage>(`/cocktails${qs ? `?${qs}` : ''}`, { signal }).then(r => ({ ...r, data: r.data.map(withPhotos) }));
}

export const getCocktail = (slug: string, signal?: AbortSignal) =>
  api<Cocktail>(`/cocktails/${encodeURIComponent(slug)}`, { signal }).then(withPhotos);

export const placeOrder = (body: { name: string; cocktail: string; qty: number; notes: string }) =>
  api<Order>('/orders', { method: 'POST', body });

export const myOrders = (signal?: AbortSignal) => api<{ orders: Order[] }>('/orders/mine', { signal });
export const cancelOrder = (id: string) => api<Order>(`/orders/${encodeURIComponent(id)}`, { method: 'DELETE' });

// Staff / owner
export const getQueue = (signal?: AbortSignal) => api<QueueSnapshot>('/queue', { signal });
/** One-time, 30 s ticket for the live queue WebSocket (browsers can't send Authorization on an upgrade). */
export const getQueueTicket = () => api<{ ticket: string; expires_in: number }>('/queue/ticket', { method: 'POST' });
export const setOrderStatus = (id: string, status: Exclude<OrderStatus, 'Cancelled'>, reason?: string) =>
  api<Order>(`/orders/${encodeURIComponent(id)}/status`, { method: 'POST', body: { status, reason } });
export const openBar = () => api<{ open: true }>('/bar/open', { method: 'POST' });
export const closeBar = () => api<{ open: false }>('/bar/close', { method: 'POST' });
