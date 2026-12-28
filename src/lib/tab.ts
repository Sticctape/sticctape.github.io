// The guest's tab on this device: who they are, what is on the way, and the history.
// Polls GET /rounds/mine (every 5 s while a drink is open and the page is visible, slower or not at all
// otherwise) and announces status changes with a toast, a buzz and a chime.
import { ApiError } from './api';
import { toast } from './dom';
import { clearTabKey, getTabKey, myRounds } from './pos-api';
import { itemName } from './pos-ui';
import { OPEN_ITEM_STATUSES, type Item, type ItemStatus, type MyRounds, type Tab } from './pos-types';
import { canOrder, getSession, onSessionChange } from './session';

const TAB_CACHE = 'streeters.tab.v1';
const FAST_MS = 5000;
const IDLE_MS = 30000;
const MAX_BACKOFF = 60000;

export interface TabState {
  tab: Tab | null;
  mine: MyRounds | null;
  loaded: boolean;
  error: unknown;
  /** Set when the server said the key is unknown (tab_required) or the tab is banned. */
  problem: 'missing' | 'banned' | null;
}

type Listener = (s: TabState) => void;
const listeners = new Set<Listener>();

function cachedTab(): Tab | null {
  try {
    const t = JSON.parse(localStorage.getItem(TAB_CACHE) ?? 'null') as Tab | null;
    return t && typeof t.code === 'string' && typeof t.name === 'string' ? t : null;
  } catch {
    return null;
  }
}

const state: TabState = { tab: getTabKey() ? cachedTab() : null, mine: null, loaded: false, error: null, problem: null };
const lastStatus = new Map<string, ItemStatus>();
let timer: number | undefined;
let failures = 0;
let inflight: { key: string; done: Promise<void> } | null = null;
let wantIdlePolling = false;

export const tabState = () => state;
export const hasTab = () => !!getTabKey();

export function onTab(fn: Listener) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}
function emit() {
  for (const fn of listeners) fn(state);
}

export function setTab(tab: Tab | null) {
  state.tab = tab;
  state.problem = null;
  try {
    if (tab) localStorage.setItem(TAB_CACHE, JSON.stringify(tab));
    else localStorage.removeItem(TAB_CACHE);
  } catch { /* private mode */ }
  if (!tab) {
    state.mine = null;
    lastStatus.clear();
  }
  emit();
}

/** The server no longer knows this device's key: drop it so the next order re-onboards (the cart stays). */
export function tabMissing() {
  clearTabKey();
  setTab(null);
  state.problem = 'missing';
  emit();
}

export const openItems = (m: MyRounds | null = state.mine) =>
  (m?.open ?? []).flatMap(r => r.items).filter(i => OPEN_ITEM_STATUSES.includes(i.status));
export const hasOpenCustom = () => openItems().some(i => i.type === 'custom');

export function refreshTab(): Promise<void> {
  const key = getTabKey();
  if (inflight?.key === key) return inflight.done;
  if (!key || !canOrder(getSession()?.role)) {
    state.loaded = true;
    state.mine = null;
    emit();
    return Promise.resolve();
  }
  const startedAt = Date.now();
  // "Forget my tab", or another guest's tab, while this was on its way: the answer is not about this phone's tab.
  const stale = () => getTabKey() !== key;
  const done = myRounds()
    .then(fresh => {
      if (stale()) return;
      failures = 0;
      // A cancel / reply / rating may have landed while this poll was in flight: never let the older copy win.
      // Item versions only go up, so keeping the higher version per item is always right.
      const m = keepNewerItems(fresh, state.mine, startedAt);
      announceChanges(m);
      state.mine = m;
      state.error = null;
      state.problem = null;
      setTab(m.tab);
    })
    .catch(err => {
      if (stale()) return;
      if (err instanceof ApiError && err.code === 'tab_required') return tabMissing();
      if (err instanceof ApiError && err.code === 'tab_banned') {
        state.problem = 'banned';
        state.error = err;
        return;
      }
      failures++;
      state.error = err;
    })
    .finally(() => {
      if (inflight?.done !== done) return; // the next tab's own request has taken over
      inflight = null;
      state.loaded = true;
      emit();
      schedule();
    });
  inflight = { key, done };
  return done;
}

/** When this page added a round it just placed (ms), see keepNewerItems. */
const addedAt = new Map<string, number>();

/** Items we hold with a higher version than the poll's copy are newer (a local patch raced the poll). */
function keepNewerItems(fresh: MyRounds, local: MyRounds | null, since: number): MyRounds {
  if (!local) return fresh;
  // A round we placed after this poll was sent is not in its answer yet: keep it.
  const known = new Set([...fresh.open, ...fresh.history.flatMap(n => n.rounds)].map(r => r.id));
  const placed = local.open.filter(r => !known.has(r.id) && (addedAt.get(r.id) ?? 0) >= since);
  const mine = new Map<string, Item>();
  for (const r of [...local.open, ...local.history.flatMap(n => n.rounds)]) for (const i of r.items) mine.set(i.id, i);
  const fix = (rounds: MyRounds['open']) => rounds.map(r => ({ ...r, items: r.items.map(i => { const l = mine.get(i.id); return l && l.version > i.version ? l : i; }) }));
  return { ...fresh, open: [...fix(fresh.open), ...placed], history: fresh.history.map(n => ({ ...n, rounds: fix(n.rounds) })) };
}

/** Merge a fresh item (after cancel / reply / rating) without waiting for the next poll. */
export function patchItem(item: Item) {
  const m = state.mine;
  if (!m) return;
  const fix = (rounds: MyRounds['open']) => rounds.map(r => (r.id === item.round_id ? { ...r, items: r.items.map(i => (i.id === item.id && item.version >= i.version ? item : i)) } : r));
  m.open = fix(m.open);
  m.history = m.history.map(n => ({ ...n, rounds: fix(n.rounds) }));
  lastStatus.set(item.id, item.status);
  emit();
}

function schedule() {
  clearTimeout(timer);
  if (!getTabKey() || state.problem) return;
  let wait: number | null;
  if (failures) wait = Math.min(MAX_BACKOFF, FAST_MS * 2 ** Math.min(failures, 4));
  else if (openItems().length) wait = FAST_MS;
  else wait = wantIdlePolling ? IDLE_MS : null;
  if (wait == null) return;
  timer = window.setTimeout(() => {
    if (document.visibilityState === 'visible') refreshTab();
    // Hidden: stop; the visibilitychange handler picks it back up (Web Push covers the gap).
  }, wait);
}

/** Pages that show the tab (My tab) keep polling slowly even when nothing is open. */
export function keepPolling(on = true) {
  wantIdlePolling = on;
  schedule();
}

// ---------------------------------------------------------------- announcements

let audio: AudioContext | null = null;
function unlockAudio() {
  // iOS only lets a page make sound after a tap, so warm the context up on the first one.
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (audio?.state === 'running') return;
  try {
    const first = !audio;
    audio ??= new Ctx();
    if (audio.state !== 'running') void audio.resume().catch(() => { /* next tap tries again */ });
    if (first) {
      // Old iOS only unlocks after a sound starts inside the gesture: play one silent sample.
      const src = audio.createBufferSource();
      src.buffer = audio.createBuffer(1, 1, 22050);
      src.connect(audio.destination);
      src.start(0);
    }
  } catch { /* no audio */ }
}
export function chime() {
  if (!audio || audio.state !== 'running') return;
  try {
    const t = audio.currentTime;
    for (const [i, f] of [880, 1318.5].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.6);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.65);
    }
  } catch { /* ignore */ }
}

/** Screen-reader announcement for status changes (separate from the toast so it is read once). */
function say(text: string) {
  const live = document.querySelector<HTMLElement>('[data-tab-live]');
  if (live) live.textContent = text;
}

/** Items the guest cancelled on this device (marked before the request, so a poll landing first stays quiet). */
const guestCancels = new Set<string>();
export const noteGuestCancel = (itemId: string) => { guestCancels.add(itemId); };
export const forgetGuestCancel = (itemId: string) => { guestCancels.delete(itemId); };

function announceChanges(m: MyRounds) {
  const all = [...m.open.flatMap(r => r.items), ...m.history.flatMap(n => n.rounds.flatMap(r => r.items))];
  const first = lastStatus.size === 0 && !state.mine;
  for (const i of all) {
    const prev = lastStatus.get(i.id);
    lastStatus.set(i.id, i.status);
    if (first || !prev || prev === i.status) continue;
    const name = itemName(i);
    const forWho = i.for_name ? ` for ${i.for_name}` : '';
    if (i.status === 'ready') {
      const msg = `${name}${forWho} is ready. Come grab it.`;
      toast(msg, 'success');
      say(msg);
      navigator.vibrate?.([140, 80, 140, 80, 220]);
      chime();
    } else if (i.status === 'making') {
      const msg = `The bartender is making your ${name}.`;
      toast(msg);
      say(msg);
    } else if (i.status === 'needs_reply') {
      const msg = 'The bartender has a question about your custom drink.';
      toast(msg);
      say(msg);
      navigator.vibrate?.([100, 60, 100]);
      chime();
    } else if (i.status === 'declined') {
      const msg = `Sorry, your ${name} was declined${i.status_reason ? `: ${i.status_reason}` : '.'}`;
      toast(msg, 'error');
      say(msg);
    } else if (i.status === 'cancelled' && !guestCancels.has(i.id)) {
      // Cancelled by the bar (or closing time), not by a tap on this phone: say so.
      const msg = `Your ${name}${forWho} was cancelled${i.status_reason ? `: ${i.status_reason}` : '.'}`;
      toast(msg, 'error');
      say(msg);
      navigator.vibrate?.([100, 60, 100]);
    }
  }
}

// ---------------------------------------------------------------- lifecycle

export function setupTab() {
  // iOS only counts click/touchend (not pointerdown) as a user gesture for audio. Keep trying on every tap
  // until the context is actually running (it can be suspended again after a call or a lock).
  for (const t of ['click', 'touchend', 'keydown'] as const) document.addEventListener(t, unlockAudio, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && getTabKey()) refreshTab();
  });
  window.addEventListener('online', () => getTabKey() && refreshTab());
  onSessionChange(s => {
    if (canOrder(s?.role) && getTabKey()) refreshTab();
    else emit();
  });
  // The tab key changed in another browser tab (recovered, forgotten).
  window.addEventListener('storage', e => {
    if (e.key !== 'streeters.tabKey.v1') return;
    lastStatus.clear();
    state.mine = null;
    if (getTabKey()) refreshTab();
    else setTab(null);
  });
  if (getTabKey()) refreshTab();
  else {
    state.loaded = true;
    emit();
  }
}

/** A round we just placed: show it straight away and remember its statuses so changes get announced. */
export function addRound(round: import('./pos-types').Round) {
  addedAt.set(round.id, Date.now());
  for (const i of round.items) lastStatus.set(i.id, i.status);
  const m = state.mine;
  if (m) {
    if (!m.open.some(r => r.id === round.id)) m.open = [...m.open, round];
  } else {
    state.mine = { tab: state.tab ?? ({ ...round.tab, has_pin: false, banned: false, created_at: round.created_at } as Tab), open: [round], history: [] };
  }
  emit();
  schedule();
}
