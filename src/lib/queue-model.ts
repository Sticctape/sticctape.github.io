// Pure queue logic for the bartender screen (POS v2): transitions, undo, ordering, merging live events.
// No DOM here, so it stays easy to reason about. Contract: /mnt/project-files/pos/pos-api-contract.md
import { api } from './api';
import type { BarState, Item, ItemStatus, LowStock, QueueEventV2, QueueV2, Round } from './pos-types';

/** GET /queue only returns the v2 shape with ?v=2 (the legacy shape otherwise). */
export const fetchQueueV2 = (signal?: AbortSignal) => api<QueueV2>('/queue?v=2', { signal });

export const OPEN: ItemStatus[] = ['received', 'needs_reply', 'making', 'ready'];
export const isOpen = (s: ItemStatus) => OPEN.includes(s);
export const roundIsOpen = (r: Round) => r.items.some(i => isOpen(i.status));

/** Wording behind the bar (guests see STATUS_LABEL from pos-types). */
export const BAR_LABEL: Record<ItemStatus, string> = {
  received: 'New',
  making: 'Making',
  needs_reply: 'Asked guest',
  ready: 'Ready',
  completed: 'Done',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

/** Staff transitions the server allows (custom-only needs_reply goes through /ask, not /status). */
export const STAFF_MOVES: Record<ItemStatus, ItemStatus[]> = {
  received: ['making', 'ready', 'declined', 'cancelled'],
  needs_reply: ['received', 'making', 'declined', 'cancelled'],
  making: ['ready', 'received', 'declined', 'cancelled'],
  ready: ['completed', 'making', 'declined'],
  completed: ['ready'],
  declined: ['received'],
  cancelled: ['received'],
};
export const canMove = (from: ItemStatus, to: ItemStatus) => STAFF_MOVES[from].includes(to);

/** The one big button on an item. */
export const NEXT: Partial<Record<ItemStatus, { to: ItemStatus; label: string }>> = {
  received: { to: 'making', label: 'Start' },
  needs_reply: { to: 'making', label: 'Start anyway' },
  making: { to: 'ready', label: 'Ready' },
  ready: { to: 'completed', label: 'Picked up' },
};

/** Where "undo" sends an item after a change from `from` to `to`, or null if it can't be undone. */
export function undoTarget(from: ItemStatus, to: ItemStatus): ItemStatus | null {
  if (from === to) return null;
  if (to === 'declined' || to === 'cancelled') return 'received'; // server only allows back to received
  if (to === 'needs_reply') return from === 'making' ? 'making' : 'received';
  return canMove(to, from) ? from : null;
}

/** Undo of completed/declined/cancelled is only allowed for 10 minutes after the change. */
export const REOPEN_WINDOW_MS = 10 * 60 * 1000;
export function canReopen(i: Item, now = Date.now()) {
  if (isOpen(i.status)) return false;
  const at = Date.parse(i.completed_at ?? i.updated_at);
  return Number.isFinite(at) && now - at < REOPEN_WINDOW_MS;
}

// ---------------------------------------------------------------- ordering + timers

/** Priority rounds first, then oldest first. */
export function sortOpen(rounds: Round[]) {
  return [...rounds].sort((a, b) => Number(b.priority) - Number(a.priority) || Date.parse(a.created_at) - Date.parse(b.created_at));
}
export const sortDone = (rounds: Round[]) =>
  [...rounds].sort((a, b) => lastChange(b) - lastChange(a));
const lastChange = (r: Round) => Math.max(...r.items.map(i => Date.parse(i.completed_at ?? i.updated_at) || 0), Date.parse(r.created_at) || 0);

export const minutesSince = (iso: string | null, now = Date.now()) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60000)) : 0;
};
/** "4m", "1h 05m" */
export function shortAge(iso: string | null, now = Date.now()) {
  const m = minutesSince(iso, now);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
/** Amber at 8 minutes, red at 15. */
export function ageLevel(iso: string | null, now = Date.now()): '' | 'is-aging' | 'is-late' {
  const m = minutesSince(iso, now);
  return m >= 15 ? 'is-late' : m >= 8 ? 'is-aging' : '';
}

/** What to call the drink on a ticket: what was actually made, else the ordered name. */
export const drinkName = (i: Item) => i.made_name || i.cocktail_name || (i.type === 'custom' ? 'Custom request' : 'Drink');

export function tabLabel(r: Pick<Round, 'tab'>) {
  return `${r.tab.name} #${r.tab.code}`;
}

// ---------------------------------------------------------------- local state + live events

export interface QueueState {
  bar: BarState;
  open: Round[];
  done: Round[];
  low: LowStock[];
}

const DONE_CAP = 30;

export function fromSnapshot(s: QueueV2): QueueState {
  return { bar: s.bar, open: sortOpen(s.open), done: sortDone(s.done).slice(0, DONE_CAP), low: s.low ?? [] };
}

/** Put a round in the right list after a change. */
export function placeRound(st: QueueState, r: Round): QueueState {
  const open = st.open.filter(x => x.id !== r.id);
  const done = st.done.filter(x => x.id !== r.id);
  if (roundIsOpen(r)) return { ...st, open: sortOpen([...open, r]), done };
  return { ...st, open, done: sortDone([r, ...done]).slice(0, DONE_CAP) };
}

export function findItem(st: QueueState, itemId: string): { round: Round; item: Item } | null {
  for (const round of [...st.open, ...st.done]) {
    const item = round.items.find(i => i.id === itemId);
    if (item) return { round, item };
  }
  return null;
}

/** Replace one item (ignores stale copies with a lower version). Returns null if its round is unknown. */
export function applyItem(st: QueueState, item: Item, roundId = item.round_id): QueueState | null {
  const round = [...st.open, ...st.done].find(r => r.id === roundId);
  if (!round) return null;
  const cur = round.items.find(i => i.id === item.id);
  if (!cur) return null;
  if (cur.version > item.version) return st;
  return placeRound(st, { ...round, items: round.items.map(i => (i.id === item.id ? item : i)) });
}

/** Update drinks_tonight on every round of a tab so counts agree across the screen. */
export function syncTabCount(st: QueueState, tabId: string, count: number): QueueState {
  const fix = (r: Round) => (r.tab.id === tabId && r.tab.drinks_tonight !== count ? { ...r, tab: { ...r.tab, drinks_tonight: count } } : r);
  return { ...st, open: st.open.map(fix), done: st.done.map(fix) };
}

export function tabCount(st: QueueState, tabId: string) {
  let n = 0;
  for (const r of [...st.open, ...st.done]) if (r.tab.id === tabId) n = Math.max(n, r.tab.drinks_tonight);
  return n;
}

export type ApplyResult = { state: QueueState; refetch: boolean };

/** Apply a socket event. Anything unknown or out of sync asks for a refetch instead of guessing. */
export function applyEvent(st: QueueState, ev: QueueEventV2 | { type?: string; [k: string]: unknown }): ApplyResult {
  switch (ev.type) {
    case 'round.created':
    case 'round.updated': {
      const r = (ev as { round?: Round }).round;
      if (!r || !Array.isArray(r.items) || !r.tab) return { state: st, refetch: true };
      // Keep the newer copy of each item.
      const prev = [...st.open, ...st.done].find(x => x.id === r.id);
      const items = prev ? r.items.map(i => { const p = prev.items.find(x => x.id === i.id); return p && p.version > i.version ? p : i; }) : r.items;
      const next = placeRound(st, { ...r, items });
      return { state: syncTabCount(next, r.tab.id, Math.max(r.tab.drinks_tonight, tabCount(st, r.tab.id))), refetch: false };
    }
    case 'item.updated': {
      const e = ev as { item?: Item; round_id?: string };
      if (!e.item) return { state: st, refetch: true };
      const next = applyItem(st, e.item, e.round_id ?? e.item.round_id);
      // A status change also changes drinks_tonight, which only a refetch knows for sure.
      return next ? { state: next, refetch: false } : { state: st, refetch: true };
    }
    case 'bar.updated': {
      const bar = (ev as { bar?: BarState }).bar;
      if (!bar || typeof bar.open !== 'boolean') return { state: st, refetch: true };
      return { state: { ...st, bar }, refetch: bar.night_id !== st.bar.night_id };
    }
    case 'stock.updated': {
      const low = (ev as { low?: LowStock[] }).low;
      return Array.isArray(low) ? { state: { ...st, low }, refetch: false } : { state: st, refetch: true };
    }
    case 'pong':
    case 'ping':
    case 'hello':
      return { state: st, refetch: false };
    default:
      return { state: st, refetch: true };
  }
}

export function counts(st: QueueState) {
  const c: Record<ItemStatus, number> = { received: 0, needs_reply: 0, making: 0, ready: 0, completed: 0, declined: 0, cancelled: 0 };
  for (const r of st.open) for (const i of r.items) c[i.status]++;
  return c;
}

// ---------------------------------------------------------------- changes made on another device

/** Open rounds whose buttons another device changed: a drink got a new status, or the ticket was bumped. `mine` = a request from this device is in flight. */
export function changedElsewhere(prev: QueueState, next: QueueState, mine: (id: string) => boolean): string[] {
  const before = new Map([...prev.open, ...prev.done].map(r => [r.id, r] as const));
  return next.open.filter(r => {
    const old = before.get(r.id);
    if (!old) return false;
    if (old.priority !== r.priority && !mine(r.id)) return true;
    return r.items.some(i => { const o = old.items.find(x => x.id === i.id); return o && o.status !== i.status && !mine(i.id); });
  }).map(r => r.id);
}

export interface Hold { from: number; last: number; until: number }
/**
 * Hold a ticket's buttons for `ms` after a change. Changes in quick succession stretch the hold, but never past three times
 * `ms`: after that the ticket stays usable until it has been left alone for `ms`.
 */
export function nextHold(h: Hold | undefined, now: number, ms: number): Hold {
  const from = h && now >= h.last && now - h.last < ms ? h.from : now;
  return { from, last: now, until: Math.min(now + ms, from + 3 * ms) };
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** "Last pour of Campari. Rye should be empty." or '' when nothing is running low. */
export function lowText(low: LowStock[]) {
  const last = low.filter(l => !l.empty).map(l => l.name);
  const empty = low.filter(l => l.empty).map(l => l.name);
  return [last.length ? `Last pour of ${list(last)}.` : '', empty.length ? `${list(empty)} should be empty.` : ''].filter(Boolean).join(' ');
}

export const CUSTOM_BASE_LABEL: Record<string, string> = {
  gin: 'Gin', whiskey: 'Whiskey', rum: 'Rum', tequila: 'Tequila', mezcal: 'Mezcal', vodka: 'Vodka', brandy: 'Brandy',
  surprise: 'Surprise me', none: 'No base spirit',
};
