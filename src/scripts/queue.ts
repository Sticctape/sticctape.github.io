// Bar queue screen (POS v2) for a phone or tablet behind the bar, often inside a webview.
// Rounds of up to 6 drinks, each with its own status. Priority rounds on top, then oldest first.
import { amount } from '../lib/amount';
import { ApiError, friendlyError, getCocktail, getMenu, listCocktails, openBar } from '../lib/api';
import { setBarOpen } from '../lib/bar';
import { $, $$, h, stateBlock, toast } from '../lib/dom';
import { openDialog, setupDialog } from '../lib/dialogs';
import { askAboutItem, closeBarV2, pauseOrdering, saveToBa, set86, setItemStatus, setMade, setOffMenu, setPriority } from '../lib/pos-api';
import { getKioskKey, listKiosks, stopKiosk, tellFrame } from '../lib/kiosk-api';
import { forgetKiosk, lockWhenLeft, showGate, thisKiosk, toKiosk } from '../lib/kiosk-gate';
import { partyKey } from '../lib/party';
import type { BarState, Item, ItemStatus, Round } from '../lib/pos-types';
import { createQueueFeed, type FeedEvent, type FeedStatus } from '../lib/queue-feed';
import {
  BAR_LABEL, CUSTOM_BASE_LABEL, NEXT, OPEN, ageLevel, applyEvent, applyItem, canReopen, changedElsewhere, counts, drinkName, findItem,
  fromSnapshot, isOpen, lowText, nextHold, placeRound, shortAge, tabCount, undoTarget, type Hold, type QueueState,
} from '../lib/queue-model';
import { optionLines } from '../lib/options';
import { clock, confirmAction, errCode, staffError } from '../lib/queue-ui';
import { canRunQueue, getSession, keepSessionInPage, onSessionChange } from '../lib/session';
import { setupSong } from '../lib/song';
import { signOut } from '../lib/signout';
import { openSignIn } from '../lib/signin';
import type { Cocktail } from '../lib/types';

/** Guests hold this tablet: the queue opens with a PIN and locks again by itself (src/lib/kiosk-gate.ts). */
const onKiosk = !!getKioskKey();
if (onKiosk) {
  keepSessionInPage();
  lockWhenLeft();
  // Home is the menu here. The kitchen panel can't show '/' in its frame.
  const brand = $<HTMLAnchorElement>('.q-bar__brand')!;
  brand.href = '/kiosk/';
  brand.addEventListener('click', e => { e.preventDefault(); lock(); });
} else {
  // The kitchen panel's Bar queue button. Without a kiosk on it yet, that page is where to start.
  if (new URLSearchParams(location.search).has('kiosk')) location.replace('/kiosk/');
  // Made a kiosk after this page was loaded, and the Back button brought it back.
  addEventListener('pageshow', e => { if (e.persisted && getKioskKey()) location.replace('/kiosk/'); });
}

const body = $('[data-q-body]')!;
const countsEl = $('[data-counts]')!;
const conn = $('[data-conn]')!;
const controlsBtn = $<HTMLButtonElement>('[data-controls]')!;
const startBtn = $<HTMLButtonElement>('[data-start]')!;
const startSub = $('[data-start-sub]')!;
const announce = $('[data-announce]')!;
const undoHost = $('[data-undo]')!;
const netBanner = $('[data-net-banner]')!;
const netText = $('[data-net-text]')!;
const pauseBanner = $('[data-pause-banner]')!;
const pauseText = $('[data-pause-text]')!;
const lowBanner = $('[data-low-banner]')!;
const lowLine = $('[data-low-text]')!;
const pauseToggle = $<HTMLButtonElement>('[data-pause-toggle]')!;
const lockBtn = $<HTMLButtonElement>('[data-lock]')!;
const open86Btn = $<HTMLButtonElement>('[data-open-86]')!;
const count86 = $('[data-86-count]')!;

/** iPad / phone: don't pop the on-screen keyboard just because a dialog opened. */
const coarse = window.matchMedia('(pointer: coarse)').matches;
const typeFocus = <T extends HTMLElement>(el: T) => (coarse ? null : el);

let st: QueueState | null = null;
let seenRounds: Set<string> | null = null; // null until the first load, so the backlog doesn't chime
const fresh = new Map<string, number>(); // round id -> highlight until (ms)
const inflight = new Set<string>(); // item / round ids with a request in flight (double-tap guard)
const pending = new Map<string, ItemStatus>(); // optimistic status while a request is in flight
const selfChanged = new Map<string, number>(); // item id -> until (ms): changes made on this device
const cooling = new Map<string, number>(); // item / round id -> until (ms): next-step button held after a change
const COOL_MS = 900; // a wet double-tap on Start must not also hit the Ready that replaces it
const elsewhere = new Set<string>(); // round ids another device changed, not on screen yet
const holds = new Map<string, Hold>(); // round id -> how long its buttons have been held for those changes
const leaving = new Map<string, { until: number; height: number; index: number; label: string }>(); // finished rounds held in place
const LEAVE_MS = 2200;
let doneOpen = false;
let feedStatus: FeedStatus = 'connecting';
const feed = createQueueFeed();
let feedRunning = false;
const CALM_MS = 3000;
let lowTimer: number | undefined;
let lowSeen = ''; // the low-stock line that was waved off; it comes back when it changes

const role = () => getSession()?.role ?? null;
const isOwner = () => role() === 'owner';

// ---------------------------------------------------------------- menu (for 86 + "what I made")

interface MenuDrink { slug: string; name: string }
let menuDrinks: MenuDrink[] = [];
let menuReady = false; // loaded at least once, also when nothing is on it
let menuLoaded: Promise<void> | null = null;
let menuAskedAt = 0;
const MENU_OLD_MS = 2 * 60_000;
const nameBySlug = new Map<string, string>();

function loadMenu(force = false) {
  if (menuLoaded && !force) return menuLoaded;
  menuAskedAt = Date.now();
  menuLoaded = getMenu()
    .then(m => {
      const seen = new Set<string>();
      const offMenu = () => (st?.open ?? []).flatMap(r => r.items).filter(isOffMenu).map(i => i.id).join();
      const flagged = offMenu();
      const before = menuReady && JSON.stringify(menuDrinks);
      menuDrinks = [];
      for (const cat of m.categories) for (const it of cat.items) {
        const slug = it.cocktail?.slug ?? it.slug;
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        const name = it.cocktail?.name ?? it.name;
        menuDrinks.push({ slug, name });
        nameBySlug.set(slug, name);
      }
      menuReady = true;
      if (JSON.stringify(menuDrinks) === before) return; // no redraw under a finger
      render86Menu();
      renderBanners();
      // The "Off menu" labels can make a ticket taller and push the ones below it down, so hold the buttons for a moment.
      if (offMenu() !== flagged) { for (const r of st?.open ?? []) elsewhere.add(r.id); renderSoon(); }
    })
    .catch(() => { menuLoaded = null; });
  return menuLoaded;
}
/** Ordered, but not from tonight's menu. Nobody can tell until that has loaded. */
const isOffMenu = (i: Item) => i.type === 'menu' && !!i.cocktail_slug && menuReady && !menuDrinks.some(d => d.slug === i.cocktail_slug);
// Bar Assistant ends every slug with the number of the bar.
const slugName = (slug: string) => nameBySlug.get(slug) ?? slug.replace(/-1$/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// ---------------------------------------------------------------- audio, vibration, wake lock

let audio: AudioContext | null = null;
let started = onKiosk; // typing the PIN is the tap that Start waits for

// Safari 16.4+: 'playback' keeps the new-order chime audible even when the iPad's silent switch is on.
// Reliability of the chime matters more than not interrupting music played from the same iPad.
try {
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';
} catch { /* older Safari */ }

function unlockAudio() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    const first = !audio;
    audio ??= new Ctx();
    // iOS can leave the context "suspended" or "interrupted" after a lock or a call: resume on every tap until it runs.
    if (audio.state !== 'running') void audio.resume();
    if (first) {
      // Old iOS only unlocks after a sound starts inside the gesture: play one silent sample.
      const src = audio.createBufferSource();
      src.buffer = audio.createBuffer(1, 1, 22050);
      src.connect(audio.destination);
      src.start(0);
    }
  } catch { /* some webviews refuse audio entirely */ }
}

function chime(kind: 'round' | 'reply' = 'round') {
  try { navigator.vibrate?.(kind === 'round' ? [180, 80, 180] : 120); } catch { /* not supported (iOS) */ }
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime;
  // Service bell: two soft tones for a new round, one for a guest reply.
  const tones = kind === 'round' ? [[880, 0], [1318.5, 0.14]] : [[1174.7, 0]];
  for (const [freq, at] of tones) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq!;
    gain.gain.setValueAtTime(0.0001, t + at!);
    gain.gain.exponentialRampToValueAtTime(0.35, t + at! + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at! + 1.1);
    osc.connect(gain).connect(audio.destination);
    osc.start(t + at!);
    osc.stop(t + at! + 1.2);
  }
}

const wakeSupported = 'wakeLock' in navigator;
let wakeLock: WakeLockSentinel | null = null;
async function keepAwake() {
  try {
    if (wakeSupported && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; renderWake(); });
    }
  } catch {
    /* not allowed (low battery, webview without permission) */
  }
  renderWake();
}
function renderWake() {
  const el = $('[data-ctl-wake]');
  if (el) el.textContent = wakeLock ? 'Screen stays awake' : wakeSupported ? 'Screen may sleep (tap Start)' : 'Screen may sleep: set auto-lock to Never';
}
if (!wakeSupported) startSub.textContent = 'Turns on the new-round chime. This browser can\'t keep the screen on, so set auto-lock to Never.';

document.addEventListener('visibilitychange', () => {
  if (started && document.visibilityState === 'visible') {
    void keepAwake();
    unlockAudio();
  }
});

startBtn.addEventListener('click', () => {
  started = true;
  unlockAudio();
  void keepAwake();
  startBtn.hidden = true;
  toast('Queue started. New rounds will chime.', 'success');
});
// Any tap also unlocks audio and re-takes the wake lock, in case the start button was skipped or Safari dropped them.
// (iOS only counts touchend/click as a user gesture for audio, so listen there rather than on pointerdown.)
const onGesture = () => {
  if (!audio || audio.state !== 'running') unlockAudio();
  if (!wakeLock) void keepAwake();
};
document.addEventListener('touchend', onGesture, { passive: true });
document.addEventListener('click', onGesture, { passive: true });

// ---------------------------------------------------------------- touch: never re-render under a finger

// A full re-render replaces the buttons. If that lands between touchstart and touchend the tap is lost, or worse,
// lands on whatever slid into place. Live updates wait until the screen has been left alone for a moment.
let touching = false;
let lastTouch = 0;
const HOLD_MS = 700;
let holdTimer: number | undefined;
document.addEventListener('pointerdown', () => { touching = true; lastTouch = Date.now(); }, { capture: true, passive: true });
for (const t of ['pointerup', 'pointercancel'] as const) {
  document.addEventListener(t, () => { touching = false; lastTouch = Date.now(); }, { capture: true, passive: true });
}
/** Render for changes that did not come from a tap on this screen (socket, poll, timers). */
function renderSoon() {
  const wait = touching ? HOLD_MS : lastTouch + HOLD_MS - Date.now();
  clearTimeout(holdTimer);
  if (wait > 0) { holdTimer = window.setTimeout(renderSoon, Math.max(wait, 60)); return; }
  render();
}

$('[data-low-hide]')!.addEventListener('click', () => { lowSeen = st ? lowText(st.low) : ''; renderLow(true); });

// ---------------------------------------------------------------- undo stack

interface UndoEntry { id: number; key: string; label: string; run: () => Promise<void>; timer: number; el: HTMLElement; btn: HTMLButtonElement }
const undos: UndoEntry[] = [];
let undoSeq = 0;
let undoHold: number | undefined;
const UNDO_MS = 10000;

/** The bars came up or moved: hold their buttons for a moment, so a tap already on its way cannot undo something. */
function holdUndos() {
  clearTimeout(undoHold);
  for (const u of undos) u.btn.disabled = true;
  undoHold = window.setTimeout(() => {
    for (const u of undos) { u.btn.disabled = false; u.el.classList.remove('is-new'); }
  }, COOL_MS);
}

/** One undo per thing: a newer change to the same drink replaces its older undo (that one could no longer apply). */
function pushUndo(label: string, run: () => Promise<void>, key = label) {
  for (const u of undos.filter(x => x.key === key)) dropUndo(u.id);
  const id = ++undoSeq;
  const btn = h('button', { class: 'btn btn--sm q-undo__btn', type: 'button' }, 'Undo');
  const el = h('div', { class: 'q-undo__item is-new', role: 'status' }, // is-new: taps still go to the ticket underneath
    h('span', { class: 'q-undo__text' }, label),
    btn,
    h('span', { class: 'q-undo__bar', 'aria-hidden': 'true' }));
  const entry: UndoEntry = { id, key, label, run, el, btn, timer: window.setTimeout(() => dropUndo(id), UNDO_MS) };
  btn.addEventListener('click', () => {
    dropUndo(id);
    holdUndos(); // the bar above drops into this one's place
    void run();
  });
  undos.push(entry);
  undoHost.append(el);
  while (undos.length > 3) dropUndo(undos[0]!.id);
  holdUndos();
}
function dropUndo(id: number) {
  const i = undos.findIndex(u => u.id === id);
  if (i < 0) return;
  const [u] = undos.splice(i, 1);
  clearTimeout(u!.timer);
  u!.el.remove();
}

// ---------------------------------------------------------------- change detection (chime, replies, guest cancels)

function itemIndex(s: QueueState | null) {
  const m = new Map<string, Item>();
  if (s) for (const r of [...s.open, ...s.done]) for (const i of r.items) m.set(i.id, i);
  return m;
}

function notice(prev: QueueState | null, next: QueueState) {
  const now = Date.now();
  // New rounds.
  if (seenRounds) {
    const newbies = next.open.filter(r => !seenRounds!.has(r.id));
    if (newbies.length) {
      chime('round');
      for (const r of newbies) fresh.set(r.id, now + 12000);
      const r = newbies[0]!;
      const n = r.items.length;
      const msg = newbies.length === 1
        ? `New round from ${r.tab.name} #${r.tab.code}: ${n} drink${n === 1 ? '' : 's'}${r.items.some(i => i.type === 'custom') ? ', includes a custom' : ''}`
        : `${newbies.length} new rounds`;
      announce.textContent = msg;
      toast(msg, 'info');
    }
  }
  seenRounds = new Set([...(seenRounds ?? []), ...next.open.map(r => r.id), ...next.done.map(r => r.id)]);

  // Guest replies and guest cancellations (only for items we already knew about).
  if (!prev) return;
  const before = itemIndex(prev);
  for (const r of next.open.concat(next.done)) for (const i of r.items) {
    const old = before.get(i.id);
    if (!old) continue;
    const last = i.messages[i.messages.length - 1];
    if (i.messages.length > old.messages.length && last?.from === 'guest') {
      chime('reply');
      const msg = `${r.tab.name} replied: ${last.body}`;
      announce.textContent = msg;
      toast(msg, 'info');
    }
    const mine = (selfChanged.get(i.id) ?? 0) > now;
    if (!mine && old.status !== 'cancelled' && i.status === 'cancelled') {
      toast(`${r.tab.name} cancelled ${drinkName(i)}`, 'info');
    }
  }
}

function setState(next: QueueState) {
  const prev = st;
  st = next;
  // Another menu was switched on, or tonight's was edited: the 86 list needs tonight's drinks.
  if (prev && partyKey(prev.bar.party) !== partyKey(next.bar.party)) void loadMenu(true);
  // A drink that was added to Bar Assistant's own menu since doesn't show in the bar's state. Look again before it's called "Off menu".
  else if (Date.now() - menuAskedAt > MENU_OLD_MS && next.open.some(r => r.items.some(isOffMenu))) void loadMenu(true);
  notice(prev, next);
  if (prev) for (const id of changedElsewhere(prev, next, id => inflight.has(id))) elsewhere.add(id);
  renderSoon();
}

// ---------------------------------------------------------------- rendering helpers

const isPending = (id: string) => inflight.has(id);
const statusOf = (i: Item) => pending.get(i.id) ?? i.status;

function statusBadge(s: ItemStatus) {
  return h('span', { class: `status status--${s}` }, BAR_LABEL[s]);
}

function btn(label: string, cls: string, key: string, onClick: () => void, extra: Record<string, string | boolean | null> = {}) {
  return h('button', { class: `btn ${cls}`, type: 'button', 'data-key': key, onclick: onClick as EventListener, ...extra }, label);
}

function customBlock(i: Item) {
  const c = i.custom;
  if (!c) return null;
  const tags: string[] = [];
  if (c.bartenders_choice) tags.push("Bartender's choice");
  if (c.no_alcohol) tags.push('No alcohol');
  if (c.base) tags.push(CUSTOM_BASE_LABEL[c.base] ?? c.base);
  if (c.strength) tags.push(c.strength === 'light' ? 'Light' : c.strength === 'strong' ? 'Strong' : 'Normal strength');
  for (const v of c.vibes) tags.push(v);
  return h('div', { class: 'q-custom' },
    tags.length ? h('ul', { class: 'q-custom__tags', 'aria-label': 'Request details' }, ...tags.map(t => h('li', {}, t))) : null,
    c.description ? h('p', { class: 'q-custom__desc' }, c.description) : null,
    c.avoid ? h('p', { class: 'q-avoid', role: 'note' }, h('strong', {}, 'Avoid: '), c.avoid) : null,
  );
}

function thread(i: Item) {
  if (!i.messages.length) return null;
  return h('ol', { class: 'q-thread', 'aria-label': 'Messages with the guest' },
    ...i.messages.map(m => h('li', { class: `q-thread__msg q-thread__msg--${m.from}` },
      h('span', { class: 'q-thread__who' }, m.from === 'bar' ? 'Bar' : 'Guest'),
      h('span', { class: 'q-thread__body' }, m.body),
      h('time', { class: 'q-thread__at', datetime: m.at }, clock(m.at)))));
}

/** The key of a held button that had the keyboard focus. A disabled button can't keep it, so it gets it back after the hold. */
let focusLater = '';
const isCooling = (id: string) => (cooling.get(id) ?? 0) > Date.now();

/** Hold an item's (or round's) next-step button for a moment after it changed, then re-arm it in place. */
function coolDown(id: string, ms = COOL_MS) {
  const until = Date.now() + ms;
  if ((cooling.get(id) ?? 0) > until) return; // already held for longer
  cooling.set(id, until);
  window.setTimeout(() => {
    if (cooling.get(id) !== until) return; // held again since
    cooling.delete(id);
    for (const b of $$<HTMLButtonElement>(`[data-cool="${CSS.escape(id)}"]`, body)) {
      b.classList.remove('is-cooling');
      if (!inflight.has(id) && !b.closest('[aria-busy="true"]')) b.disabled = false;
      if (!b.disabled && focusLater && b.dataset.key === focusLater && document.activeElement === document.body) {
        b.focus({ preventScroll: true });
        focusLater = '';
      }
    }
    if (id === SHEET) drawSheet();
  }, ms + 20);
}

/** Another device changed these tickets: hold all their buttons from the moment the new ones are drawn (a row or "Start all" may have moved too). */
function holdElsewhere() {
  const now = Date.now();
  for (const r of st!.open) {
    if (!elsewhere.has(r.id)) continue;
    const hold = nextHold(holds.get(r.id), now, COOL_MS);
    holds.set(r.id, hold);
    if (hold.until > now) for (const id of [r.id, ...r.items.map(i => i.id)]) coolDown(id, hold.until - now);
  }
  elsewhere.clear();
}

/** Secondary actions for one drink, shown in a sheet so the ticket stays compact and nothing moves. */
function itemActions(r: Round, i: Item) {
  const s = statusOf(i);
  const out = i.cocktail_slug && st?.bar.eighty_six.includes(i.cocktail_slug);
  const isCustom = i.type === 'custom';
  const k = (a: string) => `${a}:${i.id}`;
  const act = (label: string, cls: string, key: string, run: () => void) => btn(label, cls, key, () => { itemDialog.close(); run(); });
  const main: HTMLElement[] = [];
  const danger: HTMLElement[] = [];
  if (s === 'making' || s === 'needs_reply') main.push(act('Back to new', 'q-btn-md', k('back'), () => void changeStatus(i, 'received')));
  if (s === 'ready') main.push(act('Back to making', 'q-btn-md', k('back'), () => void changeStatus(i, 'making')));
  if (s === 'ready') main.push(act('No-show', 'q-btn-md', k('noshow'), () => void changeStatus(i, 'completed', 'no_show')));
  if (isCustom && (s === 'received' || s === 'making')) main.push(act('Ask the guest', 'q-btn-md', k('ask'), () => openAsk(i)));
  if (isCustom) main.push(act(i.made_name ? 'Change what I made' : 'What I made', 'q-btn-md', k('made'), () => openMade(i)));
  if (i.type === 'menu' && i.cocktail_slug) {
    nameBySlug.set(i.cocktail_slug, i.cocktail_name); // the menu only has the names of its own drinks
    main.push(act('Recipe', 'q-btn-md', k('recipe'), () => void openRecipe(i)));
  }
  if (i.type === 'menu' && i.cocktail_slug && !out) main.push(act('86 this drink', 'q-btn-md', k('86'), () => void toggle86(i.cocktail_slug!, true)));
  if (s !== 'ready') danger.push(act('Cancel drink', 'btn--danger q-btn-md', k('cancel'), () => void cancelItem(r, i)));
  danger.push(act('Decline', 'btn--danger q-btn-md', k('decline'), () => openDecline(i)));
  return { main, danger };
}

const itemDialog = $<HTMLDialogElement>('#item-dialog')!;
setupDialog(itemDialog);
let sheetItem: string | null = null;
let sheetDrawn = ''; // the actions on the open sheet
let sheetFocus = ''; // the action that had the focus when it was redrawn or disabled
const SHEET = 'item-sheet'; // its key in `cooling`
itemDialog.addEventListener('close', () => { sheetItem = null; });

function openItemSheet(itemId: string) {
  if (!st || !findItem(st, itemId)) return;
  sheetItem = itemId;
  sheetDrawn = sheetFocus = '';
  cooling.delete(SHEET);
  drawSheet();
  openDialog(itemDialog);
}

const actionId = (b: HTMLElement) => `${b.dataset.key} ${b.textContent}`; // "back" is one key with two meanings

/**
 * Bring the sheet up to date with its drink: a save that was running when it opened may have gone through, failed or lost to
 * another device. The buttons are only replaced (and then held for a moment) when the drink's actions changed.
 */
function drawSheet() {
  const found = st && sheetItem ? findItem(st, sheetItem) : null;
  if (!found) return;
  const { round: r, item: i } = found;
  $('[data-item-title]', itemDialog)!.textContent = drinkName(i);
  $('[data-item-what]', itemDialog)!.textContent = `${i.for_name ? `For ${i.for_name} - ` : ''}${r.tab.name} #${r.tab.code} - ${BAR_LABEL[statusOf(i)]}, ordered ${shortAge(i.created_at)} ago`;
  const buttons = () => $$<HTMLButtonElement>(':is([data-item-actions], [data-item-danger]) .btn', itemDialog);
  const focused = buttons().find(b => b === document.activeElement);
  if (focused) sheetFocus = actionId(focused);
  const { main, danger } = itemActions(r, i);
  const drawn = [i.made_name, ...[...main, ...danger].map(actionId)].join('|');
  if (drawn !== sheetDrawn) {
    if (sheetDrawn) coolDown(SHEET);
    sheetDrawn = drawn;
    $('[data-item-actions]', itemDialog)!.replaceChildren(...main);
    $('[data-item-danger]', itemDialog)!.replaceChildren(...danger);
  }
  const busy = isPending(i.id) || isCooling(SHEET);
  for (const b of buttons()) b.disabled = busy;
  if (!busy && sheetFocus) {
    // A disabled button cannot keep the focus: give it back, unless it went somewhere else in the meantime.
    if (!itemDialog.contains(document.activeElement) || document.activeElement === itemDialog) buttons().find(b => actionId(b) === sheetFocus)?.focus();
    sheetFocus = '';
  }
}

// The recipe opens on the queue itself: another page would stop the chime and let the iPad go to sleep.
const recipeDialog = $<HTMLDialogElement>('#recipe-dialog')!;
setupDialog(recipeDialog);
const recipes = new Map<string, Cocktail>(); // looked up before: there at once, and looked up again for changes
let recipeItem: string | null = null;
let recipeCalls = 0;
recipeDialog.addEventListener('close', () => { recipeItem = null; });

async function openRecipe(i: Item) {
  recipeItem = i.id;
  const call = ++recipeCalls;
  const slug = i.cocktail_slug!;
  const had = recipes.get(slug); // what this box shows from the start
  const host = $('[data-recipe-body]', recipeDialog)!;
  // What the guest asked for goes on top, because the drink is made from here.
  const asked = [
    i.options ? h('ul', { class: 'q-item__options' }, ...optionLines(i.options).map(t => h('li', {}, h('strong', {}, t)))) : null,
    i.notes ? h('p', { class: 'q-item__notes' }, i.notes) : null,
  ].filter(x => x !== null);
  const show = (...parts: HTMLElement[]) => host.replaceChildren(...asked, ...parts);
  $('[data-recipe-title]', recipeDialog)!.textContent = i.cocktail_name;
  $('[data-recipe-facts]', recipeDialog)!.textContent = '';
  if (had) drawRecipe(had, show);
  else show(h('p', { class: 'muted' }, 'Looking it up...'));
  drawRecipeGone();
  if (!recipeDialog.open) openDialog(recipeDialog);
  $('.modal__panel', recipeDialog)!.scrollTop = 0; // it stays where the last recipe was left, below this guest's note
  try {
    const c = await getCocktail(slug);
    recipes.set(slug, c);
    if (recipeItem === i.id && JSON.stringify(c) !== JSON.stringify(had)) drawRecipe(c, show);
  } catch (err) {
    if (recipeItem !== i.id || call !== recipeCalls || had) return;
    const other = recipes.get(slug); // found meanwhile, for another ticket with the same drink
    if (other) return drawRecipe(other, show);
    const gone = err instanceof ApiError && err.kind === 'not_found';
    show(h('p', { class: 'muted' }, gone ? 'This recipe is not in Bar Assistant anymore.' : friendlyError(err)),
      ...(gone ? [] : [btn('Try again', 'q-btn-md', 'recipe-again', () => void openRecipe(i))]));
  }
}

/** The box covers the ticket, so it has to say itself that nobody wants this drink anymore. */
function drawRecipeGone() {
  const found = st && recipeItem ? findItem(st, recipeItem) : null;
  const s = found?.item.status;
  const line = $('[data-recipe-gone]', recipeDialog)!;
  const text = s === 'cancelled' || s === 'declined' ? `This drink was ${s}. No need to make it.`
    : st && recipeItem && !found ? 'This drink is not in the queue anymore.' : ''; // the bar was closed on another device
  line.hidden = !text;
  if (line.textContent !== text) line.textContent = text;
}

function drawRecipe(c: Cocktail, show: (...parts: HTMLElement[]) => void) {
  $('[data-recipe-facts]', recipeDialog)!.textContent = [c.method, c.glass, c.garnish ? `Garnish: ${c.garnish}` : null].filter(Boolean).join(' - ');
  const steps = (c.instructions ?? '').split(/\n+/).filter(Boolean);
  show(
    h('ul', { class: 'q-recipe__list' }, ...c.ingredients.map(g => h('li', {},
      h('span', { class: 'q-recipe__amt' }, amount(g)),
      h('span', {}, g.name, g.optional ? h('span', { class: 'muted' }, ' (optional)') : null, g.note ? h('span', { class: 'muted' }, ` - ${g.note}`) : null)))),
    ...(steps.length ? [h('div', { class: 'q-recipe__steps' }, ...steps.map(p => h('p', {}, p)))] : []),
  );
}

function itemRow(i: Item) {
  const s = statusOf(i);
  const busy = isPending(i.id);
  const cool = isCooling(i.id);
  const next = NEXT[s];
  const out = i.cocktail_slug && st?.bar.eighty_six.includes(i.cocktail_slug);
  const isCustom = i.type === 'custom';
  const k = (a: string) => `${a}:${i.id}`;

  return h('li', {
    class: `q-item q-item--${s}${isCustom ? ' is-custom' : ''} ${ageLevel(i.created_at)}`,
    'aria-busy': busy ? 'true' : null,
    'data-item': i.id,
  },
    h('div', { class: 'q-item__main' },
      h('p', { class: 'q-item__name' }, drinkName(i)),
      i.made_name && i.made_name !== i.cocktail_name ? h('p', { class: 'q-item__sub' }, `Ordered: ${i.cocktail_name ?? 'Custom request'}`) : null,
      h('p', { class: 'q-item__meta' },
        statusBadge(s),
        h('span', { class: 'q-timer', 'data-since': i.created_at, title: `Ordered at ${clock(i.created_at)}` }, shortAge(i.created_at)),
        i.for_name ? h('span', { class: 'q-item__for' }, `for ${i.for_name}`) : null,
        isOffMenu(i) ? h('span', { class: 'q-flag q-flag--off' }, 'Off menu') : null,
      ),
      isCustom || out ? h('div', { class: 'q-item__flags' },
        isCustom ? h('span', { class: 'q-flag q-flag--custom' }, 'Custom') : null,
        out ? h('span', { class: 'q-flag q-flag--86' }, '86 tonight') : null,
      ) : null,
      i.options ? h('ul', { class: 'q-item__options' }, ...optionLines(i.options).map(t => h('li', {}, h('strong', {}, t)))) : null,
      i.notes ? h('p', { class: 'q-item__notes' }, i.notes) : null,
      customBlock(i),
      thread(i),
      s === 'needs_reply' ? h('p', { class: 'q-item__wait' }, 'Waiting for the guest to reply.') : null,
      s === 'ready' && i.ready_at ? h('p', { class: 'q-item__hint' }, `Ready ${shortAge(i.ready_at)} ago. Auto-completes after 30m.`) : null,
    ),
    h('div', { class: 'q-item__actions' },
      next ? btn(next.label, `btn--primary q-btn q-btn--next q-btn--to-${next.to}${cool ? ' is-cooling' : ''}`, k('next'), () => void changeStatus(i, next.to), {
        disabled: busy || cool, 'data-cool': i.id, 'aria-label': `${next.label}: ${drinkName(i)}${i.for_name ? ` for ${i.for_name}` : ''}`,
      }) : null,
      h('button', {
        class: 'btn q-btn q-btn--more', type: 'button', 'data-key': k('more'), 'aria-haspopup': 'dialog',
        'aria-label': `More for ${drinkName(i)}`, onclick: (() => openItemSheet(i.id)) as EventListener,
      }, 'More'),
    ),
  );
}

function roundCard(r: Round) {
  const open = r.items.filter(i => isOpen(statusOf(i)));
  const isNew = (fresh.get(r.id) ?? 0) > Date.now();
  const drinks = st ? tabCount(st, r.tab.id) : r.tab.drinks_tonight;
  const hasCustom = r.items.some(i => i.type === 'custom' && isOpen(statusOf(i)));
  const closed = r.items.filter(i => !isOpen(i.status) && !pending.has(i.id));

  // One-tap bulk action when 2+ open drinks share the same next step.
  let bulk: HTMLElement | null = null;
  for (const s of ['received', 'making', 'ready'] as ItemStatus[]) {
    const same = open.filter(i => statusOf(i) === s && !isPending(i.id));
    if (same.length >= 2) {
      const label = s === 'received' ? `Start all ${same.length}` : s === 'making' ? `All ${same.length} ready` : `All ${same.length} picked up`;
      const cool = isCooling(r.id);
      bulk = btn(label, `q-btn-md q-round__bulk${cool ? ' is-cooling' : ''}`, `bulk:${r.id}:${s}`, () => void bulkMove(r, same, NEXT[s]!.to), { disabled: isPending(r.id) || cool, 'data-cool': r.id });
      break;
    }
  }

  return h('li', { class: `q-round${r.priority ? ' is-priority' : ''}${isNew ? ' is-new' : ''}${hasCustom ? ' has-custom' : ''}`, 'data-round': r.id },
    h('header', { class: 'q-round__head' },
      h('div', { class: 'q-round__who' },
        h('h2', { class: 'q-round__name' }, r.tab.name, ' ', h('span', { class: 'q-round__code' }, `#${r.tab.code}`)),
        h('p', { class: 'q-round__meta' },
          h('span', { class: 'q-round__tonight' }, `${drinks} drink${drinks === 1 ? '' : 's'} tonight`),
          h('span', { 'aria-hidden': 'true' }, ' - '),
          h('span', {}, `round at ${clock(r.created_at)}`)),
        r.tab.kiosk ? h('p', {}, h('span', { class: 'q-flag q-flag--kiosk' }, 'Kiosk: call the name')) : null,
      ),
      h('button', {
        class: `btn q-prio${r.priority ? ' is-on' : ''}`, type: 'button', 'data-key': `prio:${r.id}`,
        'aria-pressed': r.priority ? 'true' : 'false', disabled: isPending(r.id),
        onclick: (() => void togglePriority(r)) as EventListener,
      }, r.priority ? 'Priority on' : 'Bump up'),
    ),
    bulk,
    h('ol', { class: 'q-round__items' }, ...r.items.filter(i => isOpen(i.status) || pending.has(i.id)).map(itemRow)),
    closed.length ? h('ul', { class: 'q-round__closed' }, ...closed.map(closedRow)) : null,
  );
}

/** Where Reopen puts a finished drink (the only ways back the server allows). */
const reopen = (i: Item) => void changeStatus(i, i.status === 'completed' ? 'ready' : 'received');

/** A finished drink on a ticket that still has open ones. The row keeps its height when Reopen runs out. */
function closedRow(i: Item) {
  const cool = isCooling(i.id);
  const name = `${drinkName(i)}${i.for_name ? ` for ${i.for_name}` : ''}`;
  return h('li', {},
    h('span', {}, `${name}: ${BAR_LABEL[i.status]}`),
    canReopen(i) ? btn('Reopen', `btn--sm${cool ? ' is-cooling' : ''}`, `reopen:${i.id}`, () => reopen(i), {
      disabled: isPending(i.id) || cool, 'data-cool': i.id, 'aria-label': `Reopen: ${name}`,
    }) : null,
  );
}

function doneItemRow(r: Round, i: Item) {
  const k = (a: string) => `${a}:${i.id}`;
  const busy = isPending(i.id);
  const actions: HTMLElement[] = [];
  if (canReopen(i)) actions.push(btn('Reopen', 'btn--sm', k('reopen'), () => reopen(i), { disabled: busy }));
  if (i.type === 'custom' && i.status === 'completed') {
    actions.push(btn(i.made_name ? 'Change name' : 'What I made', 'btn--sm', k('made'), () => openMade(i), { disabled: busy }));
    if (isOwner()) {
      if (i.ba_cocktail_id) actions.push(h('span', { class: 'badge badge--ok' }, 'Saved to Bar Assistant'));
      else actions.push(btn('Save to Bar Assistant', 'btn--sm', k('ba'), () => void doSaveToBa(i), { disabled: busy }));
    }
  }
  const reason = i.status_reason === 'no_show' ? 'No-show' : i.status_reason === 'auto' ? 'Auto-completed' : i.status_reason === 'bar_closed' ? 'Bar closed' : i.status_reason;
  return h('li', { class: 'q-done__row' },
    h('span', { class: 'q-done__what' }, drinkName(i), i.for_name ? h('span', { class: 'q-done__for' }, ` for ${i.for_name}`) : null),
    h('span', { class: 'q-done__who' }, `${r.tab.name} #${r.tab.code}`),
    statusBadge(i.status),
    reason ? h('span', { class: 'q-done__reason' }, reason) : null,
    actions.length ? h('span', { class: 'q-done__actions' }, ...actions) : null,
  );
}

/** The line pushes the tickets down when it comes and goes, so it waits until nobody is tapping. */
function renderLow(now = false) {
  const low = st?.bar.open && canRunQueue(role()) ? lowText(st.low) : '';
  const hide = !low || low === lowSeen;
  clearTimeout(lowTimer);
  const wait = lastTouch + CALM_MS - Date.now();
  if (hide !== lowBanner.hidden && wait > 0 && !now) { lowTimer = window.setTimeout(renderLow, wait); return; }
  lowBanner.hidden = hide;
  if (low && lowLine.textContent !== low) lowLine.textContent = low;
}

function renderBanners() {
  const live = !!st && st.bar.open && canRunQueue(role());
  pauseBanner.hidden = !live || !st!.bar.paused;
  pauseText.textContent = st?.bar.pause_message ?? '';
  renderLow();
  // Top bar: pause and 86 are one tap away, always in the same spot.
  pauseToggle.hidden = !live;
  open86Btn.hidden = !live;
  if (live) {
    const paused = st!.bar.paused;
    pauseToggle.textContent = paused ? 'Resume' : 'Pause';
    pauseToggle.classList.toggle('btn--primary', paused);
    pauseToggle.setAttribute('aria-label', paused ? 'Ordering is paused. Resume ordering' : 'Pause ordering');
    const n = st!.bar.eighty_six.length;
    count86.textContent = n ? String(n) : '';
    open86Btn.classList.toggle('has-86', n > 0);
    open86Btn.setAttribute('aria-label', n ? `86 list: ${n} out tonight` : '86 list: nothing out');
  }
  const bad = feedStatus === 'reconnecting' || feedStatus === 'offline';
  netBanner.hidden = !bad || !canRunQueue(role());
  if (bad) {
    const at = feed.lastOk();
    netText.textContent = `${feedStatus === 'offline' ? 'Offline.' : 'Reconnecting...'}${at ? ` Last update ${clock(at)}.` : ''} Changes may not show yet.`;
  }
}

function renderControls() {
  const bar = st?.bar;
  $('[data-ctl-use-kiosk]')!.hidden = onKiosk;
  $('[data-ctl-signout]')!.textContent = onKiosk ? 'Lock' : 'Sign out';
  $('[data-ctl-open-state]')!.textContent = bar?.open ? `Open since ${bar.opened_at ? clock(bar.opened_at) : 'earlier'}` : 'Closed';
  const openBtn = $<HTMLButtonElement>('[data-ctl-open]')!;
  openBtn.textContent = bar?.open ? 'Close the bar' : 'Open the bar';
  openBtn.className = `btn q-btn-md ${bar?.open ? 'btn--danger' : 'btn--primary'}`;
  $('[data-ctl-pause-row]')!.hidden = !bar?.open;
  $('[data-ctl-pause-state]')!.textContent = bar?.paused ? `Paused${bar.pause_message ? `: ${bar.pause_message}` : ''}` : 'Taking orders';
  $('[data-ctl-pause]')!.textContent = bar?.paused ? 'Resume ordering' : 'Pause ordering';
  $('[data-ctl-off-menu-section]')!.hidden = bar?.off_menu === undefined; // an older API has no such switch
  $('[data-ctl-off-menu-state]')!.textContent = bar?.off_menu ? 'On: guests can order anything the bar can make' : 'Off: tonight\'s menu only';
  const offMenuBtn = $<HTMLButtonElement>('[data-ctl-off-menu]')!;
  offMenuBtn.dataset.to = bar?.off_menu ? 'off' : 'on';
  offMenuBtn.textContent = `Switch ${offMenuBtn.dataset.to}`;
  offMenuBtn.setAttribute('aria-label', `${offMenuBtn.textContent} off-menu drinks`);
  $<HTMLAnchorElement>('[data-ctl-owner]')!.hidden = !isOwner();
  const out = bar?.eighty_six ?? [];
  $('[data-ctl-86-state]')!.textContent = out.length ? `Out: ${out.map(slugName).join(', ')}` : 'Nothing is 86';
  $<HTMLButtonElement>('[data-ctl-86]')!.disabled = !bar?.open;
  renderWake();
}

async function renderKiosks() {
  const list = $('[data-ctl-kiosks]')!;
  let rows: (HTMLElement | null)[];
  try {
    const kiosks = await listKiosks();
    rows = kiosks.length ? kiosks.map(k => h('div', { class: 'q-ctl__row' },
      h('p', { class: 'q-ctl__state' }, `${k.id === thisKiosk() ? 'This tablet, on' : 'On'} since ${since(k.created_at)}`,
        k.pin ? h('span', { class: 'q-ctl__sub' }, 'Opens the queue with its PIN') : null),
      h('button', { class: 'btn btn--danger q-btn-md', type: 'button', onclick: (() => void switchOffKiosk(k.id)) as EventListener }, 'Switch off'),
    )) : [h('p', { class: 'q-ctl__state' }, 'None on')];
  } catch (err) {
    rows = [h('p', { class: 'q-ctl__state' }, staffError(err))];
  }
  list.replaceChildren(...rows.filter(x => x !== null));
}

/** "9:10 PM" today, "Dec 28" for a kiosk that has been on for days. */
const since = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? clock(iso) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

async function switchOffKiosk(id: string) {
  const here = id === thisKiosk();
  if (!await confirmAction({
    title: here ? 'Switch this tablet\'s kiosk off?' : 'Switch the kiosk off?',
    body: `It stops taking orders at once${here ? ', and the queue closes here' : ', and its PIN stops working'}. Orders already sent stay in the queue. Turning it on again takes the staff password on the tablet.`,
    ok: 'Switch off', danger: true,
  })) return;
  try {
    await stopKiosk(id);
    if (here) return forgetKiosk();
    toast('Kiosk is off.', 'success');
  } catch (err) {
    if (errCode(err) !== 'not_found') toast(staffError(err), 'error');
  }
  void renderKiosks();
}

let found86: MenuDrink[] = []; // what the search found beyond tonight's menu
let found86For = '';
let find86State: '' | 'busy' | 'failed' = '';
let find86: AbortController | null = null;
let find86Timer: number | undefined;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'\u2018\u2019`]/g, '').toLowerCase();
/** While guests can order off the menu, the search on the 86 sheet goes through everything we can make. */
function search86() {
  clearTimeout(find86Timer);
  find86?.abort();
  if (!menuReady) void loadMenu();
  const q = $<HTMLInputElement>('[data-86-search]')!.value.trim();
  find86State = st?.bar.off_menu && q.length >= 2 ? 'busy' : '';
  if (!find86State) found86 = [];
  else find86Timer = window.setTimeout(() => {
    const ctrl = find86 = new AbortController();
    listCocktails({ q, in_stock: true }, ctrl.signal).then(p => {
      found86 = p.data.map(c => ({ slug: c.slug, name: c.name }));
      for (const d of found86) nameBySlug.set(d.slug, d.name);
      found86For = q;
      find86State = '';
    }).catch(() => { if (!ctrl.signal.aborted) find86State = 'failed'; }).finally(() => { if (!ctrl.signal.aborted) render86Menu(); });
  }, 250);
  render86Menu();
}

function render86Menu() {
  const ul = $('[data-86-menu]');
  if (!ul) return;
  const typed = ($<HTMLInputElement>('[data-86-search]')?.value ?? '').trim();
  const words = plain(typed).split(/\s+/).filter(Boolean);
  // Bar Assistant finds more than we can match here ("captains"), so what it found for these words is all shown.
  const found = new Set(found86For === typed ? found86.map(d => d.slug) : []);
  const out = new Set(st?.bar.eighty_six ?? []);
  const all = [...menuDrinks, ...found86.filter(d => !menuDrinks.some(m => m.slug === d.slug))];
  for (const slug of out) if (!all.some(d => d.slug === slug)) all.push({ slug, name: slugName(slug) });
  // Out drinks first, so bringing one back is the top row.
  const shown = all.filter(d => found.has(d.slug) || words.every(w => plain(d.name).includes(w))).sort((a, b) => Number(out.has(b.slug)) - Number(out.has(a.slug)));
  const hint = find86State === 'busy' ? 'Looking through everything we can make...'
    : find86State === 'failed' ? 'Could not look beyond tonight\'s menu. Type again to retry.'
    : shown.length ? '' : !menuReady ? 'Loading tonight\'s menu...' : typed ? 'No drink found.' : 'Nothing is on tonight\'s menu.';
  const rows = shown.map(d => {
    const id = `m86-${d.slug}`;
    const input = h('input', { type: 'checkbox', id, checked: out.has(d.slug), disabled: inflight.has(`86:${d.slug}`) || !st?.bar.open });
    input.addEventListener('change', () => void toggle86(d.slug, input.checked));
    return h('li', { class: `q-86-menu__row${out.has(d.slug) ? ' is-out' : ''}` },
      h('label', { class: 'switch', for: id }, input, h('span', {}, d.name)),
      menuReady && !menuDrinks.some(m => m.slug === d.slug) ? h('span', { class: 'q-flag q-flag--off' }, 'Off menu') : null,
      out.has(d.slug) ? h('span', { class: 'q-flag q-flag--86' }, '86') : null);
  });
  ul.replaceChildren(...rows, ...(hint ? [h('li', { class: 'q-ctl__hint', role: 'status' }, hint)] : []));
}

function render() {
  const r = role();
  const allowed = canRunQueue(r);
  controlsBtn.hidden = !allowed;
  lockBtn.hidden = !allowed || !onKiosk;
  if (!allowed) {
    countsEl.replaceChildren();
    conn.hidden = true;
    startBtn.hidden = true;
    renderBanners();
    if (onKiosk) {
      for (const d of $$<HTMLDialogElement>('dialog[open]')) d.close();
      showGate(body);
      return;
    }
    body.replaceChildren(h('div', { class: 'q-gate' },
      h('h2', { class: 'display' }, 'Bar staff only'),
      h('p', { class: 'muted' }, r ? 'This account cannot run the queue. Sign in with the staff password.' : 'Sign in with the staff or owner password to run the queue.'),
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in'),
    ));
    return;
  }
  conn.hidden = false;
  if (!started) startBtn.hidden = false;
  renderBanners();
  if ($<HTMLDialogElement>('#controls-dialog')?.open) renderControls();
  if (!st) return;

  // The actions sheet belongs to one drink: keep it up to date, and close it if that drink left the queue.
  if (sheetItem && itemDialog.open) {
    const f = findItem(st, sheetItem);
    if (!f || !isOpen(f.item.status)) itemDialog.close();
    else drawSheet();
  }
  if (recipeItem) drawRecipeGone();

  if (!st.bar.open) {
    countsEl.replaceChildren();
    leaving.clear();
    body.replaceChildren(h('div', { class: 'q-gate' },
      h('h2', { class: 'display' }, 'The bar is closed'),
      h('p', { class: 'muted' }, 'Guests can browse but not order. Opening starts a new night: the 86 list and pause are cleared.'),
      h('button', { class: 'btn btn--primary btn--lg q-btn', type: 'button', 'data-key': 'open-bar', onclick: (() => void doOpenBar()) as EventListener }, 'Open the bar'),
      st.done.length ? doneSection() : null,
    ));
    return;
  }

  const c = counts(st);
  const pill = (s: ItemStatus, n: number, label: string) =>
    h('span', { class: `q-count q-count--${s}${n ? '' : ' is-zero'}` }, h('b', {}, String(n)), ' ', label);
  countsEl.replaceChildren(
    pill('received', c.received, 'new'),
    c.needs_reply ? pill('needs_reply', c.needs_reply, 'asked') : '',
    pill('making', c.making, 'making'),
    pill('ready', c.ready, 'ready'),
  );

  // Keep focus on the same control across re-renders (keyboard and switch users).
  const focusKey = document.activeElement === document.body ? focusLater : (document.activeElement as HTMLElement | null)?.dataset?.key;

  // A round that just finished keeps its spot for a moment, so the ticket below doesn't slide under a finger.
  const now = Date.now();
  const openIds = new Set(st.open.map(x => x.id));
  const prevCards = $$<HTMLElement>('.q-rounds > li', body);
  prevCards.forEach((el, index) => {
    const id = el.dataset.round;
    if (!id || openIds.has(id) || leaving.has(id)) return;
    const gone = st!.done.find(x => x.id === id);
    if (!gone) return; // a refresh or a new night, not a finished round
    leaving.set(id, { until: now + LEAVE_MS, height: el.offsetHeight, index, label: `${gone.tab.name} #${gone.tab.code}` });
    window.setTimeout(renderSoon, LEAVE_MS + 50);
  });
  for (const [id, g] of leaving) if (g.until <= now || openIds.has(id)) leaving.delete(id);

  holdElsewhere();
  const cards: HTMLElement[] = st.open.map(roundCard);
  for (const g of [...leaving.values()].sort((a, b) => a.index - b.index)) {
    const ghost = h('li', { class: 'q-round q-round--gone', 'aria-hidden': 'true' }, h('p', {}, h('strong', {}, g.label), h('span', {}, 'Round done')));
    ghost.style.minHeight = `${g.height}px`;
    cards.splice(Math.min(g.index, cards.length), 0, ghost);
  }

  const list = cards.length
    ? h('ol', { class: 'q-rounds', 'aria-label': 'Open rounds, priority first, then oldest first' }, ...cards)
    : stateBlock('empty', 'No drinks waiting', st.bar.paused ? 'Ordering is paused. Resume when you are ready.' : 'New rounds appear here with a chime. Priority first, then oldest.');
  body.replaceChildren(list, doneSection() ?? '');

  const again = focusKey ? body.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) : null;
  again?.focus({ preventScroll: true });
  // Only after a hold, not after the bartender's own press: a held Enter key would walk the drink on.
  focusLater = again?.classList.contains('is-cooling') ? focusKey! : '';
}

function doneSection() {
  if (!st?.done.length) return null;
  const n = st.done.reduce((a, r) => a + r.items.length, 0);
  return h('details', { class: 'q-done', open: doneOpen, ontoggle: ((e: Event) => { doneOpen = (e.currentTarget as HTMLDetailsElement).open; }) as EventListener },
    h('summary', {}, `Finished tonight (${n})`),
    h('ul', {}, ...st.done.flatMap(r => r.items.map(i => doneItemRow(r, i)))));
}

/** Timers tick without a full re-render (so open panels, scroll and focus stay put). */
function tick() {
  const now = Date.now();
  for (const el of $$<HTMLElement>('.q-timer[data-since]', body)) {
    const since = el.dataset.since!;
    el.textContent = shortAge(since, now);
    const item = el.closest('.q-item');
    if (item) {
      item.classList.remove('is-aging', 'is-late');
      const lvl = ageLevel(since, now);
      if (lvl) item.classList.add(lvl);
    }
  }
  for (const [id, until] of fresh) if (until <= now) { fresh.delete(id); $(`[data-round="${CSS.escape(id)}"]`, body)?.classList.remove('is-new'); }
}
setInterval(tick, 15000);
// Full re-render every minute for the slower things (reopen windows, auto-complete hints).
setInterval(() => { if (st && !document.querySelector('dialog[open]')) renderSoon(); }, 60000);

// ---------------------------------------------------------------- item actions

function applyLocal(item: Item) {
  if (!st) return;
  const next = applyItem(st, item);
  if (next) { touchRound(item.round_id); st = next; }
  else void feed.refresh();
}

/** Handle a failed item change. Returns true if it was a conflict that we resolved locally. */
function itemFailed(err: unknown, label: string) {
  const code = errCode(err);
  if (code === 'stale' && err instanceof ApiError && err.data.item) {
    const item = err.data.item as Item;
    applyLocal(item);
    elsewhere.add(item.round_id);
    toast(`${label}: updated by someone else. Check it and try again.`, 'info');
  } else if (code === 'bad_transition' || code === 'in_progress') {
    toast(`${label}: ${staffError(err)}`, 'error');
    void feed.refreshNow();
  } else if (err instanceof ApiError && err.kind === 'not_found') {
    toast(`${label} is gone (cancelled or removed).`, 'info');
    void feed.refreshNow();
  } else {
    toast(staffError(err), 'error');
  }
}

const ACTION_LABEL: Partial<Record<ItemStatus, string>> = { making: 'Making', ready: 'Ready', completed: 'Picked up', declined: 'Declined', cancelled: 'Cancelled', received: 'Back to new' };

async function changeStatus(item: Item, to: ItemStatus, reason?: string, opts: { undo?: boolean; quiet?: boolean } = {}): Promise<Item | null> {
  if (inflight.has(item.id) || !st) return null;
  // Always work from the freshest copy we have.
  const cur = findItem(st, item.id)?.item ?? item;
  const from = cur.status;
  inflight.add(cur.id);
  pending.set(cur.id, to);
  selfChanged.set(cur.id, Date.now() + 8000);
  render();
  const label = drinkName(cur);
  try {
    const updated = await setItemStatus(cur.id, to, cur.version, reason);
    applyLocal(updated);
    coolDown(cur.id);
    const back = undoTarget(from, to);
    if (opts.undo !== false && back) {
      const what = reason === 'no_show' ? 'No-show' : ACTION_LABEL[to] ?? BAR_LABEL[to];
      pushUndo(`${label}: ${what}`, async () => { await undoItem(updated.id, to, back); }, `item:${updated.id}`);
    } else if (!opts.quiet && to === 'received' && (from === 'declined' || from === 'cancelled' || from === 'completed')) {
      toast(`${label} is back in the queue.`, 'success');
    }
    return updated;
  } catch (err) {
    itemFailed(err, label);
    return null;
  } finally {
    inflight.delete(cur.id);
    pending.delete(cur.id);
    render();
  }
}

/** Undo: send the reverse transition with the item's current version, if nobody moved it since. */
async function undoItem(itemId: string, expected: ItemStatus, back: ItemStatus, quiet = false): Promise<boolean> {
  const found = st && findItem(st, itemId);
  if (!found) { void feed.refresh(); return false; }
  if (found.item.status !== expected) {
    toast(`${drinkName(found.item)} already changed. Nothing undone.`, 'info');
    return false;
  }
  const res = await changeStatus(found.item, back, undefined, { undo: false, quiet: true });
  if (res && !quiet) toast(`Undone: ${drinkName(res)} is ${BAR_LABEL[res.status]}.`, 'success');
  return !!res;
}

async function bulkMove(r: Round, items: Item[], to: ItemStatus) {
  if (inflight.has(r.id)) return;
  inflight.add(r.id);
  const results = await Promise.all(items.map(i => changeStatus(i, to, undefined, { undo: false })));
  inflight.delete(r.id);
  coolDown(r.id);
  const done = results.filter((x): x is Item => !!x);
  if (done.length) {
    const from = items[0]!.status;
    const back = undoTarget(from, to);
    if (back) pushUndo(`${r.tab.name}: ${done.length} ${ACTION_LABEL[to]?.toLowerCase() ?? to}`, async () => {
      const n = (await Promise.all(done.map(i => undoItem(i.id, to, back, true)))).filter(Boolean).length;
      if (n) toast(`Undone: ${n} drink${n === 1 ? '' : 's'} back to ${BAR_LABEL[back].toLowerCase()}.`, 'success');
    }, `round:${r.id}`);
  }
  render();
}

/** What the guest sees for a cancel from the bar (the API keeps a reason on cancelled and declined only). */
const CANCEL_REASON = 'Cancelled by the bar';

async function cancelItem(r: Round, i: Item) {
  const ok = await confirmAction({ title: 'Cancel this drink?', body: `${drinkName(i)} for ${i.for_name ?? r.tab.name}. The guest is told it was cancelled by the bar. Use Decline instead to give them a reason.`, ok: 'Cancel drink', cancel: 'Keep it', danger: true });
  if (ok) await changeStatus(i, 'cancelled', CANCEL_REASON);
}

async function togglePriority(r: Round, value = !r.priority, undo = true) {
  if (inflight.has(r.id)) return;
  inflight.add(r.id);
  render();
  try {
    const updated = await setPriority(r.id, value);
    if (st) { touchRound(updated.id); st = placeRound(st, updated); }
    if (undo) pushUndo(`${r.tab.name}: ${value ? 'bumped to the top' : 'priority off'}`, async () => {
      const cur = st && [...st.open, ...st.done].find(x => x.id === r.id);
      if (cur) await togglePriority(cur, !value, false);
    }, `prio:${r.id}`);
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete(r.id);
    render();
  }
}

/** Show which quick-pick chip filled the text box (the box itself may stay closed on touch screens). */
function markChip(chip: HTMLElement | null, scope: Element | null = chip?.closest('dialog') ?? null) {
  if (!scope) return;
  for (const c of $$<HTMLElement>('.reason-chips .chip', scope)) c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
}

// ---- decline

const declineDialog = $<HTMLDialogElement>('#decline-dialog')!;
const declineForm = $<HTMLFormElement>('[data-decline-form]')!;
const declineInput = $<HTMLInputElement>('#decline-reason')!;
const declineWhat = $('[data-decline-what]')!;
const decline86Wrap = $('[data-decline-86-wrap]')!;
const decline86 = $<HTMLInputElement>('[data-decline-86]')!;
let declining: string | null = null;
setupDialog(declineDialog);
for (const chip of $$<HTMLButtonElement>('[data-reason]', declineDialog)) {
  chip.addEventListener('click', () => { declineInput.value = chip.dataset.reason ?? ''; markChip(chip); typeFocus(declineInput)?.focus(); });
}
declineForm.addEventListener('submit', e => {
  e.preventDefault();
  const found = declining && st ? findItem(st, declining) : null;
  declineDialog.close();
  if (!found) return;
  const slug = found.item.cocktail_slug;
  if (decline86.checked && slug && !decline86Wrap.hidden) void toggle86(slug, true, false);
  void changeStatus(found.item, 'declined', declineInput.value.trim().slice(0, 120) || undefined);
});
function openDecline(i: Item) {
  const r = st && findItem(st, i.id)?.round;
  declining = i.id;
  declineInput.value = '';
  declineWhat.textContent = `${drinkName(i)} for ${i.for_name ?? r?.tab.name ?? 'the guest'}`;
  const can86 = i.type === 'menu' && !!i.cocktail_slug && !st?.bar.eighty_six.includes(i.cocktail_slug);
  decline86Wrap.hidden = !can86;
  decline86.checked = false;
  markChip(null, declineDialog);
  openDialog(declineDialog, typeFocus(declineInput));
}

// ---- ask a question (custom only)

const askDialog = $<HTMLDialogElement>('#ask-dialog')!;
const askForm = $<HTMLFormElement>('[data-ask-form]')!;
const askInput = $<HTMLTextAreaElement>('#ask-message')!;
const askCount = $('[data-ask-count]')!;
let asking: string | null = null;
setupDialog(askDialog);
const updateAskCount = () => { askCount.textContent = `${askInput.value.length} / 200`; };
askInput.addEventListener('input', updateAskCount);
for (const chip of $$<HTMLButtonElement>('[data-ask-chip]', askDialog)) {
  chip.addEventListener('click', () => { askInput.value = chip.dataset.askChip ?? ''; updateAskCount(); markChip(chip); typeFocus(askInput)?.focus(); });
}
function openAsk(i: Item) {
  const r = st && findItem(st, i.id)?.round;
  asking = i.id;
  askInput.value = '';
  updateAskCount();
  $('[data-ask-what]', askDialog)!.textContent = `${drinkName(i)} for ${i.for_name ?? r?.tab.name ?? 'the guest'}`;
  markChip(null, askDialog);
  openDialog(askDialog, typeFocus(askInput));
}
askForm.addEventListener('submit', async e => {
  e.preventDefault();
  const msg = askInput.value.trim().slice(0, 200);
  const found = asking && st ? findItem(st, asking) : null;
  if (!msg) { askInput.focus(); return; }
  askDialog.close();
  if (!found || inflight.has(found.item.id)) return;
  const i = found.item;
  inflight.add(i.id);
  selfChanged.set(i.id, Date.now() + 8000);
  render();
  try {
    applyLocal(await askAboutItem(i.id, msg, i.version));
    toast(`Question sent to ${found.round.tab.name}.`, 'success');
  } catch (err) {
    itemFailed(err, drinkName(i));
  } finally {
    inflight.delete(i.id);
    render();
  }
});

// ---- what I made (custom, or a swap)

const madeDialog = $<HTMLDialogElement>('#made-dialog')!;
const madeForm = $<HTMLFormElement>('[data-made-form]')!;
const madeInput = $<HTMLInputElement>('#made-name')!;
const madeOptions = $('[data-made-options]')!;
const madeHint = $('[data-made-hint]')!;
const slugByName = new Map<string, string>(); // lower-cased name -> slug
let making: string | null = null;
let madeSearch: AbortController | null = null;
let madeTimer: number | undefined;
setupDialog(madeDialog);

function fillMadeOptions(extra: MenuDrink[] = []) {
  const all = new Map<string, MenuDrink>();
  for (const d of [...menuDrinks, ...extra]) { all.set(d.slug, d); slugByName.set(d.name.toLowerCase(), d.slug); }
  madeOptions.replaceChildren(...[...all.values()].map(d => h('option', { value: d.name })));
}
function updateMadeHint() {
  const slug = slugByName.get(madeInput.value.trim().toLowerCase());
  madeHint.textContent = slug ? 'Linked to the bar recipe.' : madeInput.value.trim() ? 'Saved as a custom name.' : 'Shows in the guest\'s history instead of "Custom request".';
}
madeInput.addEventListener('input', () => {
  updateMadeHint();
  clearTimeout(madeTimer);
  const q = madeInput.value.trim();
  if (q.length < 2) return;
  madeTimer = window.setTimeout(() => {
    madeSearch?.abort();
    madeSearch = new AbortController();
    listCocktails({ q }, madeSearch.signal)
      .then(p => { fillMadeOptions(p.data.map(c => ({ slug: c.slug, name: c.name }))); updateMadeHint(); })
      .catch(() => { /* search is a nicety; typing a name still works */ });
  }, 250);
});
function openMade(i: Item) {
  making = i.id;
  madeInput.value = i.made_name ?? '';
  void loadMenu().then(() => fillMadeOptions());
  fillMadeOptions();
  updateMadeHint();
  const r = st && findItem(st, i.id)?.round;
  $('[data-made-what]', madeDialog)!.textContent = `${i.type === 'custom' ? 'Custom request' : i.cocktail_name} for ${i.for_name ?? r?.tab.name ?? 'the guest'}`;
  openDialog(madeDialog, madeInput);
}
madeForm.addEventListener('submit', async e => {
  e.preventDefault();
  const value = madeInput.value.trim().slice(0, 60);
  if (!value) { madeInput.focus(); return; }
  const id = making;
  madeDialog.close();
  if (!id || inflight.has(id)) return;
  const slug = slugByName.get(value.toLowerCase());
  inflight.add(id);
  render();
  try {
    applyLocal(await setMade(id, slug ? { slug } : { name: value }));
    toast(`Saved: ${value}`, 'success');
  } catch (err) {
    itemFailed(err, value);
  } finally {
    inflight.delete(id);
    render();
  }
});

// ---- save to Bar Assistant (owner)

async function doSaveToBa(i: Item) {
  if (inflight.has(i.id)) return;
  inflight.add(i.id);
  render();
  try {
    applyLocal(await saveToBa(i.id));
    toast(`${drinkName(i)} saved to Bar Assistant (Bar Back) as a draft.`, 'success');
  } catch (err) {
    const code = errCode(err);
    const status = err instanceof ApiError ? err.status : 0;
    if (code === 'not_configured' || status === 503) toast('Saving to Bar Assistant is not set up yet: the API needs a BA write token.', 'error');
    else if (status === 501) toast(`Bar Assistant could not take this one: ${staffError(err)}`, 'error');
    else toast(staffError(err), 'error');
  } finally {
    inflight.delete(i.id);
    render();
  }
}

// ---------------------------------------------------------------- bar actions

function applyBar(bar: BarState) {
  if (!st) return;
  const nightChanged = bar.night_id !== st.bar.night_id;
  barTouchedAt = performance.now();
  setState({ ...st, bar });
  if (nightChanged) void feed.refresh();
}

async function toggle86(slug: string, out: boolean, undo = true) {
  const key = `86:${slug}`;
  if (inflight.has(key)) return;
  inflight.add(key);
  render86Menu();
  try {
    applyBar(await set86(slug, out));
    if (undo) pushUndo(`${slugName(slug)}: ${out ? '86 for tonight' : 'back on the menu'}`, () => toggle86(slug, !out, false), `86:${slug}`);
    else toast(`${slugName(slug)}: ${out ? '86 for tonight' : 'back on the menu'}`, 'success');
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete(key);
    render();
    render86Menu();
  }
}

const pauseDialog = $<HTMLDialogElement>('#pause-dialog')!;
const pauseForm = $<HTMLFormElement>('[data-pause-form]')!;
const pauseInput = $<HTMLInputElement>('#pause-message')!;
setupDialog(pauseDialog);
for (const chip of $$<HTMLButtonElement>('[data-pause-chip]', pauseDialog)) {
  chip.addEventListener('click', () => { pauseInput.value = chip.dataset.pauseChip ?? ''; markChip(chip); typeFocus(pauseInput)?.focus(); });
}
pauseForm.addEventListener('submit', e => {
  e.preventDefault();
  pauseDialog.close();
  void setPaused(true, pauseInput.value.trim().slice(0, 80) || undefined);
});
async function setPaused(paused: boolean, message?: string) {
  if (inflight.has('pause')) return;
  inflight.add('pause');
  try {
    applyBar(await pauseOrdering(paused, message));
    toast(paused ? 'Ordering paused. Open drinks keep going.' : 'Ordering is back on.', 'success');
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete('pause');
    render();
  }
}
$('[data-resume]')!.addEventListener('click', () => void setPaused(false));

let offMenuAt = 0;
$('[data-ctl-off-menu]')!.addEventListener('click', async () => {
  if (!st || inflight.has('off-menu') || Date.now() - offMenuAt < COOL_MS) return; // a double tap would switch it straight back
  const on = $('[data-ctl-off-menu]')!.dataset.to === 'on'; // what the button said, even if another device was first
  inflight.add('off-menu');
  try {
    applyBar(await setOffMenu(on));
    toast(on ? 'Guests can order anything the bar can make.' : 'Tonight\'s menu only from now on. Open drinks keep going.', 'success');
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete('off-menu');
    offMenuAt = Date.now();
    render();
  }
});
function askPause() {
  if (st?.bar.paused) { void setPaused(false); return; }
  pauseInput.value = '';
  $<HTMLDialogElement>('#controls-dialog')!.close();
  markChip(null, pauseDialog);
  openDialog(pauseDialog, typeFocus(pauseInput));
}
$('[data-ctl-pause]')!.addEventListener('click', askPause);
pauseToggle.addEventListener('click', askPause);

async function doOpenBar() {
  if (inflight.has('bar')) return;
  inflight.add('bar');
  try {
    await openBar();
    setBarOpen(true);
    seenRounds = null; // a new night: don't chime for whatever the first fetch shows
    toast('The bar is open. Guests can order.', 'success');
    await feed.refreshNow();
    void loadMenu(true);
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete('bar');
    render();
  }
}

const closeDialog = $<HTMLDialogElement>('#close-dialog')!;
setupDialog(closeDialog);
for (const b of $$<HTMLButtonElement>('[data-close-mode]', closeDialog)) {
  b.addEventListener('click', () => {
    closeDialog.close();
    void doCloseBar(b.dataset.closeMode as 'cancel' | 'complete');
  });
}
function askClose(n: number) {
  $('[data-close-what]', closeDialog)!.textContent = `${n} drink${n === 1 ? ' is' : 's are'} still open. Complete them (they go to guests' history as enjoyed) or cancel them (guests see "Bar closed").`;
  openDialog(closeDialog, $<HTMLButtonElement>('[data-close-mode="complete"]', closeDialog));
}

async function doCloseBar(mode?: 'cancel' | 'complete') {
  if (inflight.has('bar')) return;
  if (!mode) {
    const open = st ? st.open.reduce((a, r) => a + r.items.filter(i => OPEN.includes(i.status)).length, 0) : 0;
    if (open) { askClose(open); return; }
    if (!(await confirmAction({ title: 'Close the bar?', body: 'Guests will not be able to order until it opens again.', ok: 'Close the bar', danger: true }))) return;
  }
  inflight.add('bar');
  try {
    const res = await closeBarV2(mode);
    setBarOpen(false);
    toast(res.affected ? `The bar is closed. ${res.affected} open drink${res.affected === 1 ? '' : 's'} ${mode === 'cancel' ? 'cancelled' : 'completed'}.` : 'The bar is closed.', 'success');
    await feed.refreshNow();
  } catch (err) {
    if (errCode(err) === 'open_items' && err instanceof ApiError) {
      inflight.delete('bar');
      askClose(Number(err.data.count) || 1);
      void feed.refreshNow();
      return;
    }
    toast(staffError(err), 'error');
  } finally {
    inflight.delete('bar');
    render();
  }
}

// ---- controls sheet

const controlsDialog = $<HTMLDialogElement>('#controls-dialog')!;
setupDialog(controlsDialog);
controlsBtn.addEventListener('click', () => {
  renderControls();
  void loadMenu(true);
  void renderKiosks();
  openDialog(controlsDialog);
});
$('[data-ctl-open]')!.addEventListener('click', () => {
  controlsDialog.close();
  if (st?.bar.open) void doCloseBar();
  else void doOpenBar();
});
$('[data-ctl-chime]')!.addEventListener('click', () => {
  unlockAudio();
  started = true;
  startBtn.hidden = true;
  void keepAwake();
  setTimeout(() => chime('round'), 50);
});
const lock = () => toKiosk(() => inflight.size > 0);
$('[data-ctl-signout]')!.addEventListener('click', () => { controlsDialog.close(); if (onKiosk) lock(); else void signOut(); });
lockBtn.addEventListener('click', lock);
$('[data-86-search]')!.addEventListener('input', search86);

// ---- 86 sheet (one tap from the top bar)

const e86Dialog = $<HTMLDialogElement>('#e86-dialog')!;
setupDialog(e86Dialog);
function open86() {
  controlsDialog.close();
  $<HTMLInputElement>('[data-86-search]')!.value = '';
  search86();
  void loadMenu(true);
  openDialog(e86Dialog, typeFocus($<HTMLInputElement>('[data-86-search]')!));
}
open86Btn.addEventListener('click', open86);
$('[data-ctl-86]')!.addEventListener('click', open86);
$('[data-net-retry]')!.addEventListener('click', () => void feed.refresh());

// ---------------------------------------------------------------- feed

const CONN_LABEL: Record<FeedStatus, string> = { connecting: 'Connecting', live: 'Live', polling: 'Polling', reconnecting: 'Reconnecting', offline: 'Offline' };

// A poll answer can be older than live events / our own changes applied while it was in flight. Remember when
// each round (and the bar state) last changed here, so onSnapshot never rolls those back.
const touchedAt = new Map<string, number>(); // round id -> last change applied here (performance.now())
const bornAt = new Map<string, number>(); // round id -> when it first showed up here through an event / our own change
let barTouchedAt = 0;
let lastSnapAt = -Infinity; // request time of the newest snapshot applied
function touchRound(id: string | undefined) {
  if (!id) return;
  const now = performance.now();
  if (st && ![...st.open, ...st.done].some(r => r.id === id)) bornAt.set(id, now);
  touchedAt.set(id, now);
}

/** Fold what changed here since `since` into a snapshot that was requested at `since`. */
function mergeNewer(next: QueueState, cur: QueueState, since: number): QueueState {
  const curRounds = new Map([...cur.open, ...cur.done].map(r => [r.id, r] as const));
  const nextIds = new Set([...next.open, ...next.done].map(r => r.id));
  let out = next;
  for (const [id, at] of touchedAt) {
    if (at < since) continue;
    const mine = curRounds.get(id);
    if (!mine) continue;
    if (!nextIds.has(id)) {
      // Created after the poll left (socket or our own change): the snapshot cannot know it yet.
      if ((bornAt.get(id) ?? 0) >= since) out = placeRound(out, mine);
      continue;
    }
    const theirs = [...out.open, ...out.done].find(r => r.id === id)!;
    // Round fields (priority...) changed here after the poll left: ours are newer. Items: higher version wins.
    const items = theirs.items.map(i => { const m = mine.items.find(x => x.id === i.id); return m && m.version > i.version ? m : i; });
    out = placeRound(out, { ...theirs, priority: mine.priority, items });
  }
  if (barTouchedAt >= since && next.bar.night_id === cur.bar.night_id) out = { ...out, bar: cur.bar };
  return out;
}

function onSnapshot(s: Parameters<typeof fromSnapshot>[0], requestedAt = performance.now()) {
  if (!s || !s.bar || !Array.isArray(s.open)) {
    // Old API without ?v=2 support: say so rather than render nonsense.
    body.replaceChildren(stateBlock('error', 'This queue needs the new bar API', 'The server answered with the old queue format. Deploy streeter-api with POS v2.'));
    return;
  }
  // Two polls can overlap (fast + slow): one that left earlier than the snapshot we already show is older news.
  if (st && requestedAt < lastSnapAt) return;
  lastSnapAt = requestedAt;
  let next = fromSnapshot(s);
  // Keep optimistic/newer items we already hold (a poll may race a status change).
  if (st) {
    const mine = itemIndex(st);
    for (const r of [...next.open, ...next.done]) r.items = r.items.map(i => { const m = mine.get(i.id); return m && m.version > i.version ? m : i; });
    // Rounds / priority / bar changes that arrived after this poll left are not in it: keep them.
    if (next.bar.night_id === st.bar.night_id) next = mergeNewer(next, st, requestedAt);
  }
  if (st && next.bar.night_id !== st.bar.night_id && next.bar.open) void loadMenu(true);
  // Old marks can go: anything older than this snapshot's request is covered by it.
  for (const [id, at] of touchedAt) if (at < requestedAt) { touchedAt.delete(id); bornAt.delete(id); }
  setState(next);
}

function onEvent(e: FeedEvent) {
  if (!st) { void feed.refresh(); return; }
  const ev = e as { type: string; round?: { id?: string }; item?: { round_id?: string }; round_id?: string };
  if (ev.type.startsWith('round.')) touchRound(ev.round?.id);
  else if (ev.type.startsWith('item.')) touchRound(ev.round_id ?? ev.item?.round_id);
  else if (ev.type === 'bar.updated') barTouchedAt = performance.now();
  const { state, refetch } = applyEvent(st, e);
  if (refetch) void feed.refresh();
  if (state !== st) setState(state);
}

function onStatus(s: FeedStatus, err?: unknown) {
  feedStatus = s;
  conn.textContent = CONN_LABEL[s];
  conn.dataset.state = s;
  renderBanners();
  if (s === 'offline' && !st) {
    body.replaceChildren(stateBlock('error', 'Cannot reach the queue', staffError(err), { label: 'Try again', onClick: () => void feed.refresh() }));
  }
  if (!canRunQueue(role())) stopFeed();
}

function startFeed() {
  if (feedRunning) return;
  feedRunning = true;
  feed.start({ snapshot: onSnapshot, event: onEvent, status: onStatus });
  void loadMenu();
}
function stopFeed() {
  feedRunning = false;
  feed.stop();
}

onSessionChange(s => {
  st = null;
  lastSnapAt = -Infinity;
  touchedAt.clear();
  bornAt.clear();
  seenRounds = null;
  if (canRunQueue(s?.role)) {
    if (onKiosk) body.replaceChildren(stateBlock('loading', 'Loading the queue...')); // not the PIN pad until it's there
    startFeed();
  } else stopFeed();
  render();
});

setupSong($('[data-song]')!, { pollMs: 20000 });
render();
if (canRunQueue(role())) startFeed();
tellFrame('queue');
