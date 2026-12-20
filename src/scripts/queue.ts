// Bar queue screen (POS v2) for a phone or tablet behind the bar, often inside a webview.
// Rounds of up to 6 drinks, each with its own status. Priority rounds on top, then oldest first.
import { ApiError, getMenu, listCocktails, openBar } from '../lib/api';
import { setBarOpen } from '../lib/bar';
import { $, $$, h, stateBlock, toast } from '../lib/dom';
import { openDialog, setupDialog } from '../lib/dialogs';
import { askAboutItem, closeBarV2, pauseOrdering, saveToBa, set86, setItemStatus, setMade, setPriority } from '../lib/pos-api';
import type { BarState, Item, ItemStatus, Round } from '../lib/pos-types';
import { createQueueFeed, type FeedEvent, type FeedStatus } from '../lib/queue-feed';
import {
  BAR_LABEL, CUSTOM_BASE_LABEL, NEXT, OPEN, ageLevel, applyEvent, applyItem, canReopen, counts, drinkName, findItem, fromSnapshot,
  isOpen, placeRound, shortAge, tabCount, undoTarget, type QueueState,
} from '../lib/queue-model';
import { clock, confirmAction, errCode, staffError } from '../lib/queue-ui';
import { canRunQueue, clearSession, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';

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
const banner86 = $('[data-86-banner]')!;
const list86 = $('[data-86-list]')!;

let st: QueueState | null = null;
let seenRounds: Set<string> | null = null; // null until the first load, so the backlog doesn't chime
const fresh = new Map<string, number>(); // round id -> highlight until (ms)
const inflight = new Set<string>(); // item / round ids with a request in flight (double-tap guard)
const pending = new Map<string, ItemStatus>(); // optimistic status while a request is in flight
const selfChanged = new Map<string, number>(); // item id -> until (ms): changes made on this device
const expanded = new Set<string>(); // item ids with the "More" panel open
let doneOpen = false;
let feedStatus: FeedStatus = 'connecting';
const feed = createQueueFeed();
let feedRunning = false;

const role = () => getSession()?.role ?? null;
const isOwner = () => role() === 'owner';

// ---------------------------------------------------------------- menu (for 86 + "what I made")

interface MenuDrink { slug: string; name: string }
let menuDrinks: MenuDrink[] = [];
let menuLoaded: Promise<void> | null = null;
const nameBySlug = new Map<string, string>();

function loadMenu(force = false) {
  if (menuLoaded && !force) return menuLoaded;
  menuLoaded = getMenu()
    .then(m => {
      const seen = new Set<string>();
      menuDrinks = [];
      for (const cat of m.categories) for (const it of cat.items) {
        const slug = it.cocktail?.slug ?? it.slug;
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        const name = it.cocktail?.name ?? it.name;
        menuDrinks.push({ slug, name });
        nameBySlug.set(slug, name);
      }
      render86Menu();
      renderBanners();
    })
    .catch(() => { menuLoaded = null; });
  return menuLoaded;
}
const slugName = (slug: string) => nameBySlug.get(slug) ?? slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

// ---------------------------------------------------------------- audio, vibration, wake lock

let audio: AudioContext | null = null;
let started = false;

function unlockAudio() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    audio ??= new Ctx();
    if (audio.state === 'suspended') void audio.resume();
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
// Any tap also unlocks audio, in case the start button was skipped.
document.addEventListener('pointerdown', () => { unlockAudio(); if (!started) void keepAwake(); }, { once: true });

// ---------------------------------------------------------------- undo stack

interface UndoEntry { id: number; label: string; run: () => Promise<void>; timer: number; el: HTMLElement }
const undos: UndoEntry[] = [];
let undoSeq = 0;
const UNDO_MS = 10000;

function pushUndo(label: string, run: () => Promise<void>) {
  const id = ++undoSeq;
  const btn = h('button', { class: 'btn btn--sm q-undo__btn', type: 'button' }, 'Undo');
  const el = h('div', { class: 'q-undo__item', role: 'status' },
    h('span', { class: 'q-undo__text' }, label),
    btn,
    h('span', { class: 'q-undo__bar', 'aria-hidden': 'true' }));
  const entry: UndoEntry = { id, label, run, el, timer: window.setTimeout(() => dropUndo(id), UNDO_MS) };
  btn.addEventListener('click', () => {
    dropUndo(id);
    void run();
  });
  undos.push(entry);
  undoHost.append(el);
  while (undos.length > 3) dropUndo(undos[0]!.id);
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
  notice(prev, next);
  render();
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

function itemRow(r: Round, i: Item) {
  const s = statusOf(i);
  const busy = isPending(i.id);
  const next = NEXT[s];
  const out = i.cocktail_slug && st?.bar.eighty_six.includes(i.cocktail_slug);
  const isCustom = i.type === 'custom';
  const more = expanded.has(i.id);
  const k = (a: string) => `${a}:${i.id}`;

  const extras: HTMLElement[] = [];
  if (s === 'making') extras.push(btn('Back to new', 'q-btn-md', k('back'), () => void changeStatus(i, 'received')));
  if (s === 'ready') extras.push(btn('Back to making', 'q-btn-md', k('back'), () => void changeStatus(i, 'making')));
  if (s === 'ready') extras.push(btn('No-show', 'q-btn-md', k('noshow'), () => void changeStatus(i, 'completed', 'no_show')));
  if (isCustom && (s === 'received' || s === 'making')) extras.push(btn('Ask a question', 'q-btn-md', k('ask'), () => openAsk(i)));
  if (s === 'needs_reply') extras.push(btn('Back to new', 'q-btn-md', k('back'), () => void changeStatus(i, 'received')));
  if (isCustom) extras.push(btn(i.made_name ? 'Change what I made' : 'What I made', 'q-btn-md', k('made'), () => openMade(i)));
  if (i.type === 'menu' && i.cocktail_slug && !out) extras.push(btn('86 this drink', 'q-btn-md', k('86'), () => void toggle86(i.cocktail_slug!, true)));
  if (s !== 'ready') extras.push(btn('Cancel', 'q-btn-md', k('cancel'), () => void cancelItem(r, i)));
  extras.push(btn('Decline', 'btn--danger q-btn-md', k('decline'), () => openDecline(i)));

  return h('li', {
    class: `q-item q-item--${s}${isCustom ? ' is-custom' : ''} ${ageLevel(i.created_at)}`,
    'aria-busy': busy ? 'true' : null,
    'data-item': i.id,
  },
    h('div', { class: 'q-item__head' },
      h('div', { class: 'q-item__what' },
        h('p', { class: 'q-item__name' }, drinkName(i)),
        i.made_name && i.made_name !== i.cocktail_name ? h('p', { class: 'q-item__sub' }, `Ordered: ${i.cocktail_name}`) : null,
        i.for_name ? h('p', { class: 'q-item__for' }, `for ${i.for_name}`) : null,
      ),
      h('div', { class: 'q-item__side' },
        h('span', { class: 'q-timer', 'data-since': i.created_at, title: `Ordered at ${clock(i.created_at)}` }, shortAge(i.created_at)),
        statusBadge(s),
      ),
    ),
    isCustom || out ? h('div', { class: 'q-item__flags' },
      isCustom ? h('span', { class: 'q-flag q-flag--custom' }, 'Custom') : null,
      out ? h('span', { class: 'q-flag q-flag--86' }, '86 tonight') : null,
    ) : null,
    i.notes ? h('p', { class: 'q-item__notes' }, i.notes) : null,
    customBlock(i),
    thread(i),
    s === 'needs_reply' ? h('p', { class: 'q-item__wait' }, 'Waiting for the guest to reply.') : null,
    s === 'ready' && i.ready_at ? h('p', { class: 'q-item__hint' }, `Ready ${shortAge(i.ready_at)} ago. Auto-completes after 30m.`) : null,
    h('div', { class: 'q-item__actions' },
      next ? btn(next.label, 'btn--primary q-btn', k('next'), () => void changeStatus(i, next.to), { disabled: busy }) : null,
      h('button', {
        class: 'btn q-btn q-btn--more', type: 'button', 'data-key': k('more'), 'aria-expanded': more ? 'true' : 'false',
        'aria-controls': `more-${i.id}`, onclick: (() => { if (more) expanded.delete(i.id); else expanded.add(i.id); render(); }) as EventListener,
      }, more ? 'Less' : 'More'),
    ),
    more ? h('div', { class: 'q-item__more', id: `more-${i.id}` }, ...extras.map(b => { if (busy) b.setAttribute('disabled', ''); return b; })) : null,
  );
}

function roundCard(r: Round) {
  const open = r.items.filter(i => isOpen(statusOf(i)));
  const isNew = (fresh.get(r.id) ?? 0) > Date.now();
  const drinks = st ? tabCount(st, r.tab.id) : r.tab.drinks_tonight;
  const hasCustom = r.items.some(i => i.type === 'custom' && isOpen(statusOf(i)));

  // One-tap bulk action when 2+ open drinks share the same next step.
  let bulk: HTMLElement | null = null;
  for (const s of ['received', 'making', 'ready'] as ItemStatus[]) {
    const same = open.filter(i => statusOf(i) === s && !isPending(i.id));
    if (same.length >= 2) {
      const label = s === 'received' ? `Start all ${same.length}` : s === 'making' ? `All ${same.length} ready` : `All ${same.length} picked up`;
      bulk = btn(label, 'q-btn-md q-round__bulk', `bulk:${r.id}:${s}`, () => void bulkMove(r, same, NEXT[s]!.to), { disabled: isPending(r.id) });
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
      ),
      h('button', {
        class: `btn btn--sm q-prio${r.priority ? ' is-on' : ''}`, type: 'button', 'data-key': `prio:${r.id}`,
        'aria-pressed': r.priority ? 'true' : 'false', disabled: isPending(r.id),
        onclick: (() => void togglePriority(r)) as EventListener,
      }, r.priority ? 'Priority' : 'Bump'),
    ),
    bulk,
    h('ol', { class: 'q-round__items' }, ...r.items.filter(i => isOpen(i.status) || pending.has(i.id)).map(i => itemRow(r, i))),
    r.items.some(i => !isOpen(i.status)) ? h('p', { class: 'q-round__closed' },
      r.items.filter(i => !isOpen(i.status)).map(i => `${drinkName(i)}: ${BAR_LABEL[i.status]}`).join(' - ')) : null,
  );
}

function doneItemRow(r: Round, i: Item) {
  const k = (a: string) => `${a}:${i.id}`;
  const busy = isPending(i.id);
  const actions: HTMLElement[] = [];
  if (canReopen(i)) actions.push(btn('Reopen', 'btn--sm', k('reopen'), () => void changeStatus(i, i.status === 'completed' ? 'ready' : 'received'), { disabled: busy }));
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

function renderBanners() {
  if (!st || !st.bar.open || !canRunQueue(role())) {
    pauseBanner.hidden = true;
    banner86.hidden = true;
  } else {
    pauseBanner.hidden = !st.bar.paused;
    pauseText.textContent = st.bar.pause_message ?? '';
    const out = st.bar.eighty_six;
    banner86.hidden = !out.length;
    list86.replaceChildren(...out.map(slug => h('li', {},
      h('button', { class: 'chip q-86-chip', type: 'button', 'aria-label': `${slugName(slug)} is 86. Tap to bring it back.`, onclick: (() => void toggle86(slug, false)) as EventListener },
        h('span', { class: 'q-86-chip__name' }, slugName(slug)), h('span', { class: 'q-86-chip__x', 'aria-hidden': 'true' }, 'Back on')))));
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
  $('[data-ctl-open-state]')!.textContent = bar?.open ? `Open since ${bar.opened_at ? clock(bar.opened_at) : 'earlier'}` : 'Closed';
  const openBtn = $<HTMLButtonElement>('[data-ctl-open]')!;
  openBtn.textContent = bar?.open ? 'Close the bar' : 'Open the bar';
  openBtn.className = `btn q-btn-md ${bar?.open ? 'btn--danger' : 'btn--primary'}`;
  $('[data-ctl-pause-row]')!.hidden = !bar?.open;
  $('[data-ctl-pause-state]')!.textContent = bar?.paused ? `Paused${bar.pause_message ? `: ${bar.pause_message}` : ''}` : 'Taking orders';
  $('[data-ctl-pause]')!.textContent = bar?.paused ? 'Resume ordering' : 'Pause ordering';
  $<HTMLAnchorElement>('[data-ctl-owner]')!.hidden = !isOwner();
  render86Menu();
  renderWake();
}

function render86Menu() {
  const ul = $('[data-86-menu]');
  if (!ul) return;
  const q = ($<HTMLInputElement>('[data-86-search]')?.value ?? '').trim().toLowerCase();
  const out = new Set(st?.bar.eighty_six ?? []);
  const all = [...menuDrinks];
  for (const slug of out) if (!all.some(d => d.slug === slug)) all.push({ slug, name: slugName(slug) });
  const shown = all.filter(d => !q || d.name.toLowerCase().includes(q));
  if (!menuDrinks.length && !out.size) {
    ul.replaceChildren(h('li', { class: 'q-ctl__hint' }, 'Loading tonight\'s menu...'));
    return;
  }
  ul.replaceChildren(...shown.map(d => {
    const id = `m86-${d.slug}`;
    const input = h('input', { type: 'checkbox', id, checked: out.has(d.slug), disabled: inflight.has(`86:${d.slug}`) || !st?.bar.open });
    input.addEventListener('change', () => void toggle86(d.slug, input.checked));
    return h('li', { class: `q-86-menu__row${out.has(d.slug) ? ' is-out' : ''}` },
      h('label', { class: 'switch', for: id }, input, h('span', {}, d.name)),
      out.has(d.slug) ? h('span', { class: 'q-flag q-flag--86' }, '86') : null);
  }));
}

function render() {
  const r = role();
  const allowed = canRunQueue(r);
  controlsBtn.hidden = !allowed;
  if (!allowed) {
    countsEl.textContent = '';
    conn.hidden = true;
    startBtn.hidden = true;
    renderBanners();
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

  if (!st.bar.open) {
    countsEl.textContent = '';
    body.replaceChildren(h('div', { class: 'q-gate' },
      h('h2', { class: 'display' }, 'The bar is closed'),
      h('p', { class: 'muted' }, 'Guests can browse but not order. Opening starts a new night: the 86 list and pause are cleared.'),
      h('button', { class: 'btn btn--primary btn--lg q-btn', type: 'button', 'data-key': 'open-bar', onclick: (() => void doOpenBar()) as EventListener }, 'Open the bar'),
      st.done.length ? doneSection() : null,
    ));
    return;
  }

  const c = counts(st);
  countsEl.textContent = `${c.received} new - ${c.making} making - ${c.ready} ready${c.needs_reply ? ` - ${c.needs_reply} asked` : ''}`;

  // Keep focus on the same control across re-renders (keyboard and switch users).
  const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;

  const list = st.open.length
    ? h('ol', { class: 'q-rounds', 'aria-label': 'Open rounds, priority first, then oldest first' }, ...st.open.map(roundCard))
    : stateBlock('empty', 'No drinks waiting', st.bar.paused ? 'Ordering is paused. Resume when you are ready.' : 'New rounds appear here with a chime. Priority first, then oldest.');
  body.replaceChildren(list, doneSection() ?? '');

  if (focusKey) body.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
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
setInterval(() => { if (st && !document.querySelector('dialog[open]')) render(); }, 60000);

// ---------------------------------------------------------------- item actions

function applyLocal(item: Item) {
  if (!st) return;
  const next = applyItem(st, item);
  if (next) st = next;
  else void feed.refresh();
}

/** Handle a failed item change. Returns true if it was a conflict that we resolved locally. */
function itemFailed(err: unknown, label: string) {
  const code = errCode(err);
  if (code === 'stale' && err instanceof ApiError && err.data.item) {
    applyLocal(err.data.item as Item);
    toast(`${label}: updated by someone else. Check it and try again.`, 'info');
  } else if (code === 'bad_transition' || code === 'in_progress') {
    toast(`${label}: ${staffError(err)}`, 'error');
    void feed.refresh();
  } else if (err instanceof ApiError && err.kind === 'not_found') {
    toast(`${label} is gone (cancelled or removed).`, 'info');
    void feed.refresh();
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
  expanded.delete(cur.id);
  render();
  const label = drinkName(cur);
  try {
    const updated = await setItemStatus(cur.id, to, cur.version, reason);
    applyLocal(updated);
    const back = undoTarget(from, to);
    if (opts.undo !== false && back) {
      const what = reason === 'no_show' ? 'No-show' : ACTION_LABEL[to] ?? BAR_LABEL[to];
      pushUndo(`${label}: ${what}`, async () => { await undoItem(updated.id, to, back); });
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
  const done = results.filter((x): x is Item => !!x);
  if (done.length) {
    const from = items[0]!.status;
    const back = undoTarget(from, to);
    if (back) pushUndo(`${r.tab.name}: ${done.length} ${ACTION_LABEL[to]?.toLowerCase() ?? to}`, async () => {
      const n = (await Promise.all(done.map(i => undoItem(i.id, to, back, true)))).filter(Boolean).length;
      if (n) toast(`Undone: ${n} drink${n === 1 ? '' : 's'} back to ${BAR_LABEL[back].toLowerCase()}.`, 'success');
    });
  }
  render();
}

async function cancelItem(r: Round, i: Item) {
  const ok = await confirmAction({ title: 'Cancel this drink?', body: `${drinkName(i)} for ${i.for_name ?? r.tab.name}. Use Decline instead if the guest should see a reason.`, ok: 'Cancel drink', danger: true });
  if (ok) await changeStatus(i, 'cancelled');
}

async function togglePriority(r: Round, value = !r.priority, undo = true) {
  if (inflight.has(r.id)) return;
  inflight.add(r.id);
  render();
  try {
    const updated = await setPriority(r.id, value);
    if (st) st = placeRound(st, updated);
    if (undo) pushUndo(`${r.tab.name}: ${value ? 'bumped to the top' : 'priority off'}`, async () => {
      const cur = st && [...st.open, ...st.done].find(x => x.id === r.id);
      if (cur) await togglePriority(cur, !value, false);
    });
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    inflight.delete(r.id);
    render();
  }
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
  chip.addEventListener('click', () => { declineInput.value = chip.dataset.reason ?? ''; declineInput.focus(); });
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
  openDialog(declineDialog, declineInput);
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
  chip.addEventListener('click', () => { askInput.value = chip.dataset.askChip ?? ''; updateAskCount(); askInput.focus(); });
}
function openAsk(i: Item) {
  const r = st && findItem(st, i.id)?.round;
  asking = i.id;
  askInput.value = '';
  updateAskCount();
  $('[data-ask-what]', askDialog)!.textContent = `${drinkName(i)} for ${i.for_name ?? r?.tab.name ?? 'the guest'}`;
  openDialog(askDialog, askInput);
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
  expanded.delete(i.id);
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
  st = { ...st, bar };
  if (nightChanged) void feed.refresh();
}

async function toggle86(slug: string, out: boolean, undo = true) {
  const key = `86:${slug}`;
  if (inflight.has(key)) return;
  inflight.add(key);
  render86Menu();
  try {
    applyBar(await set86(slug, out));
    if (undo) pushUndo(`${slugName(slug)}: ${out ? '86 for tonight' : 'back on the menu'}`, () => toggle86(slug, !out, false));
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
  chip.addEventListener('click', () => { pauseInput.value = chip.dataset.pauseChip ?? ''; pauseInput.focus(); });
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
$('[data-ctl-pause]')!.addEventListener('click', () => {
  if (st?.bar.paused) { void setPaused(false); return; }
  pauseInput.value = '';
  $<HTMLDialogElement>('#controls-dialog')!.close();
  openDialog(pauseDialog, pauseInput);
});

async function doOpenBar() {
  if (inflight.has('bar')) return;
  inflight.add('bar');
  try {
    await openBar();
    setBarOpen(true);
    seenRounds = null; // a new night: don't chime for whatever the first fetch shows
    toast('The bar is open. Guests can order.', 'success');
    await feed.refresh();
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
    await feed.refresh();
  } catch (err) {
    if (errCode(err) === 'open_items' && err instanceof ApiError) {
      inflight.delete('bar');
      askClose(Number(err.data.count) || 1);
      void feed.refresh();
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
  void loadMenu();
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
$('[data-ctl-signout]')!.addEventListener('click', () => { controlsDialog.close(); clearSession(); });
$('[data-86-search]')!.addEventListener('input', render86Menu);
$('[data-net-retry]')!.addEventListener('click', () => void feed.refresh());

// ---------------------------------------------------------------- feed

const CONN_LABEL: Record<FeedStatus, string> = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };

function onSnapshot(s: Parameters<typeof fromSnapshot>[0]) {
  if (!s || !s.bar || !Array.isArray(s.open)) {
    // Old API without ?v=2 support: say so rather than render nonsense.
    body.replaceChildren(stateBlock('error', 'This queue needs the new bar API', 'The server answered with the old queue format. Deploy streeter-api with POS v2.'));
    return;
  }
  const next = fromSnapshot(s);
  // Keep optimistic/newer items we already hold (a poll may race a status change).
  if (st) {
    const mine = itemIndex(st);
    for (const r of [...next.open, ...next.done]) r.items = r.items.map(i => { const m = mine.get(i.id); return m && m.version > i.version ? m : i; });
  }
  if (st && next.bar.night_id !== st.bar.night_id && next.bar.open) void loadMenu(true);
  setState(next);
}

function onEvent(e: FeedEvent) {
  if (!st) { void feed.refresh(); return; }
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
  seenRounds = null;
  if (canRunQueue(s?.role)) startFeed();
  else stopFeed();
  render();
});

render();
if (canRunQueue(role())) startFeed();
