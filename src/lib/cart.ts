// The guest's round in progress. Lives in localStorage so it survives reloads, a dead login and a new tab,
// and syncs across browser tabs. Nothing here talks to the API.
import { saneOptions, toOrder, type DrinkOptions } from './options';
import type { CustomSpec, NewItem } from './pos-types';

export const MAX_ROUND = 6;
const KEY = 'streeters.cart.v1';

export interface CartMenuItem {
  key: string;
  type: 'menu';
  slug: string;
  name: string;
  image: string | null;
  options?: DrinkOptions | null;
  for_name: string;
  notes: string;
}
export interface CartCustomItem {
  key: string;
  type: 'custom';
  custom: CustomSpec;
  for_name: string;
  notes: string;
}
export type CartItem = CartMenuItem | CartCustomItem;

interface CartState {
  items: CartItem[];
  /** Idempotency-Key for the next POST /rounds. Kept until it succeeds, dropped when the round changes. */
  idem: string | null;
  /** A send without an answer so far (on its way, network / 5xx, page closed): it may have reached the bar. See cart-ui sendRound. */
  unsure?: UnsureSend | null;
}

export interface UnsureSend {
  key: string; // its Idempotency-Key
  at: number; // when it was sent (ms, this device's clock)
  keys: string[]; // the cart keys it carried
  drinks: string[]; // 'menu:<slug>' / 'custom' per item, to recognise the round
  // Round ids already on the tab before it, so an older identical round is not mistaken for it.
  // null when My tab had not loaded yet: then only rounds stamped after the send count (no clock slack).
  known: string[] | null;
}

type Listener = (items: CartItem[]) => void;
const listeners = new Set<Listener>();

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Older in-app webviews and plain http: build a v4 UUID by hand.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const x = [...b].map(n => n.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function sane(i: unknown): i is CartItem {
  const it = i as CartItem;
  if (!it || typeof it.key !== 'string' || typeof it.for_name !== 'string' || typeof it.notes !== 'string') return false;
  if (it.type === 'menu') return typeof it.slug === 'string' && typeof it.name === 'string';
  if (it.type === 'custom') return !!it.custom && typeof it.custom === 'object' && Array.isArray(it.custom.vibes) && it.custom.vibes.every(v => typeof v === 'string');
  return false;
}

function read(): CartState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CartState | null;
    if (!raw || !Array.isArray(raw.items)) return { items: [], idem: null };
    const u = raw.unsure;
    const unsure = u && typeof u.key === 'string' && typeof u.at === 'number' && Array.isArray(u.keys) && Array.isArray(u.drinks) && (u.known === null || Array.isArray(u.known)) ? u : null;
    return { items: raw.items.filter(sane).map(i => (i.type === 'menu' ? { ...i, options: saneOptions(i.options) } : i)).slice(0, MAX_ROUND * 2), idem: typeof raw.idem === 'string' ? raw.idem : null, unsure };
  } catch {
    return { items: [], idem: null };
  }
}

let state: CartState = read();
let memoryOnly = false;

function write(changedContent: boolean) {
  if (changedContent) state.idem = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    memoryOnly = true; // private mode or quota: the round still works for this page view
  }
  for (const fn of listeners) fn(state.items);
}

export const cartItems = () => state.items;
export const cartCount = () => state.items.length;
export const cartIsPersistent = () => !memoryOnly;
export const hasCustomInCart = () => state.items.some(i => i.type === 'custom');

export function onCart(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Adds an item. Returns false when the round is already full. */
export function addMenuItem(d: { slug: string; name: string; image?: string | null }, extra: { for_name?: string; notes?: string; options?: DrinkOptions | null } = {}) {
  if (state.items.length >= MAX_ROUND) return false;
  state.items = [...state.items, { key: uuid(), type: 'menu', slug: d.slug, name: d.name, image: d.image ?? null, options: extra.options ?? null, for_name: extra.for_name ?? '', notes: extra.notes ?? '' }];
  write(true);
  return true;
}

export function addCustomItem(custom: CustomSpec, extra: { for_name?: string; notes?: string } = {}) {
  if (state.items.length >= MAX_ROUND) return false;
  state.items = [...state.items, { key: uuid(), type: 'custom', custom, for_name: extra.for_name ?? '', notes: extra.notes ?? '' }];
  write(true);
  return true;
}

export function replaceCustom(key: string, custom: CustomSpec) {
  state.items = state.items.map(i => (i.key === key && i.type === 'custom' ? { ...i, custom } : i));
  write(true);
}

export function replaceOptions(key: string, options: DrinkOptions | null) {
  state.items = state.items.map(i => (i.key === key && i.type === 'menu' ? { ...i, options } : i));
  write(true);
}

/** Copy of an item right below it (a second one for a friend). */
export function duplicateItem(key: string) {
  const i = state.items.findIndex(x => x.key === key);
  if (i < 0 || state.items.length >= MAX_ROUND) return false;
  const copy = { ...state.items[i]!, key: uuid(), for_name: '' } as CartItem;
  state.items = [...state.items.slice(0, i + 1), copy, ...state.items.slice(i + 1)];
  write(true);
  return true;
}

export function removeItems(keys: string[]) {
  state.items = state.items.filter(i => !keys.includes(i.key));
  write(true);
}

/** Text edits (for / notes). `quiet` skips listeners so the input being typed in is not re-rendered. */
export function patchItem(key: string, patch: Partial<Pick<CartItem, 'for_name' | 'notes'>>, quiet = true) {
  state.items = state.items.map(i => (i.key === key ? ({ ...i, ...patch } as CartItem) : i));
  if (quiet) {
    state.idem = null;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { memoryOnly = true; }
  } else {
    write(true);
  }
}

export function clearCart() {
  state = { items: [], idem: null, unsure: null };
  write(false);
}

export const unsureSend = () => state.unsure ?? null;
export function setUnsureSend(u: UnsureSend | null) {
  if ((state.unsure ?? null) === u) return;
  state.unsure = u;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { memoryOnly = true; }
}

/** The key to send with this exact round; the same one comes back for a retry until the round changes. */
export function idempotencyKey() {
  if (!state.idem) {
    state.idem = uuid();
    write(false);
  }
  return state.idem;
}

/** Put back the key a failed send used, when the round is still exactly what was sent (a retry must reuse it). */
export function keepIdempotencyKey(key: string) {
  if (state.idem === key) return;
  state.idem = key;
  write(false);
}

export function toNewItems(items: CartItem[] = state.items): NewItem[] {
  return items.map(i => {
    const base = { ...(i.for_name.trim() ? { for_name: i.for_name.trim().slice(0, 40) } : {}), ...(i.notes.trim() ? { notes: i.notes.trim().slice(0, 120) } : {}) };
    return i.type === 'menu' ? { type: 'menu', cocktail: i.slug, ...(i.options ? { options: toOrder(i.options) } : {}), ...base } : { type: 'custom', custom: i.custom, ...base };
  });
}

// Another browser tab changed the round.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    state = read();
    for (const fn of listeners) fn(state.items);
  });
}
