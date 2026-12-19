// Bar queue screen for a phone or tablet at the bar (often inside a webview).
import { closeBar, friendlyError, openBar, setOrderStatus } from '../lib/api';
import { setBarOpen } from '../lib/bar';
import { $, $$, h, minutesSince, stateBlock, timeAgo, toast } from '../lib/dom';
import { openDialog, setupDialog } from '../lib/dialogs';
import { statusBadge } from '../lib/orders';
import { createQueueFeed, type FeedStatus } from '../lib/queue-feed';
import { canRunQueue, clearSession, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Order, OrderStatus, QueueSnapshot } from '../lib/types';

const body = $('[data-q-body]')!;
const counts = $('[data-counts]')!;
const conn = $('[data-conn]')!;
const openWrap = $('[data-open-wrap]')!;
const openToggle = $<HTMLInputElement>('[data-open-toggle]')!;
const openLabel = $('[data-open-label]')!;
const startBtn = $<HTMLButtonElement>('[data-start]')!;
const signOut = $<HTMLButtonElement>('[data-q-signout]')!;

let snapshot: QueueSnapshot | null = null;
let seen: Set<string> | null = null; // order ids already on screen; null until the first load
const pending = new Map<string, OrderStatus>(); // optimistic status while a request is in flight
const feed = createQueueFeed();
let feedRunning = false;
let doneOpen = false;

// ---------------------------------------------------------------- audio + wake lock

let audio: AudioContext | null = null;
let started = false;

function unlockAudio() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  audio ??= new Ctx();
  if (audio.state === 'suspended') void audio.resume();
}

function chime() {
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime;
  // Two soft bell tones, like a service bell.
  for (const [freq, at] of [[880, 0], [1318.5, 0.14]] as const) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(0.35, t + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.1);
    osc.connect(gain).connect(audio.destination);
    osc.start(t + at);
    osc.stop(t + at + 1.2);
  }
  navigator.vibrate?.(200);
}

let wakeLock: WakeLockSentinel | null = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch {
    /* not allowed (e.g. low battery or webview without permission) */
  }
}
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
  toast('Queue started. New orders will chime.', 'success');
});
// Any tap also unlocks audio, in case the start overlay was skipped.
document.addEventListener('pointerdown', unlockAudio, { once: true });

// ---------------------------------------------------------------- rendering

const NEXT: Partial<Record<OrderStatus, { to: Exclude<OrderStatus, 'Cancelled'>; label: string }>> = {
  Received: { to: 'Making', label: 'Start making' },
  Making: { to: 'Ready', label: 'Ready' },
  Ready: { to: 'Picked Up', label: 'Picked up' },
};
const BACK: Partial<Record<OrderStatus, Exclude<OrderStatus, 'Cancelled'>>> = { Making: 'Received', Ready: 'Making' };

function ageClass(o: Order) {
  const m = minutesSince(o.created_at);
  return m >= 15 ? 'is-late' : m >= 8 ? 'is-aging' : '';
}

function orderCard(o: Order) {
  const status = pending.get(o.id) ?? o.status;
  const next = NEXT[status];
  const back = BACK[status];
  const busy = pending.has(o.id);
  return h('li', { class: `q-card q-card--${status.toLowerCase().replace(/\s+/g, '-')} ${ageClass(o)}`, 'aria-busy': busy ? 'true' : null },
    h('div', { class: 'q-card__top' },
      h('span', { class: 'q-card__time' }, timeAgo(o.created_at)),
      statusBadge(status),
    ),
    h('p', { class: 'q-card__drink' },
      o.qty > 1 ? h('span', { class: 'q-card__qty' }, `${o.qty} x `) : null,
      o.cocktail_name),
    h('p', { class: 'q-card__guest' }, o.guest_name),
    o.notes ? h('p', { class: 'q-card__notes' }, o.notes) : null,
    h('div', { class: 'q-card__actions' },
      next ? h('button', { class: 'btn btn--primary q-btn', type: 'button', disabled: busy, onclick: (() => move(o, next.to)) as EventListener }, next.label) : null,
      back ? h('button', { class: 'btn q-btn q-btn--small', type: 'button', disabled: busy, 'aria-label': `Move back to ${back}`, onclick: (() => move(o, back)) as EventListener }, 'Back') : null,
      h('button', { class: 'btn btn--danger q-btn q-btn--small', type: 'button', disabled: busy, onclick: (() => askDecline(o)) as EventListener }, 'Decline'),
    ),
  );
}

function doneRow(o: Order) {
  return h('li', { class: 'q-done__row' },
    h('span', { class: 'q-done__what' }, `${o.qty > 1 ? `${o.qty} x ` : ''}${o.cocktail_name}`),
    h('span', { class: 'q-done__who' }, o.guest_name),
    statusBadge(o.status),
    o.status_reason ? h('span', { class: 'q-done__reason' }, o.status_reason) : null,
  );
}

function render() {
  const role = getSession()?.role;
  signOut.hidden = !role;
  if (!canRunQueue(role)) {
    openWrap.hidden = true;
    counts.textContent = '';
    conn.hidden = true;
    startBtn.hidden = true;
    body.replaceChildren(h('div', { class: 'q-gate' },
      h('h2', { class: 'display' }, 'Bar staff only'),
      h('p', { class: 'muted' }, role ? 'This account cannot run the queue. Sign in with the staff password.' : 'Sign in with the staff or owner password to run the queue.'),
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in'),
    ));
    return;
  }
  conn.hidden = false;
  openWrap.hidden = false;
  if (!started) startBtn.hidden = false;
  if (!snapshot) return;

  openToggle.checked = snapshot.open;
  openLabel.textContent = snapshot.open ? 'Bar open' : 'Bar closed';
  openWrap.classList.toggle('is-open', snapshot.open);

  if (!snapshot.open) {
    counts.textContent = '';
    body.replaceChildren(h('div', { class: 'q-gate' },
      h('h2', { class: 'display' }, 'The bar is closed'),
      h('p', { class: 'muted' }, 'Guests can browse but not order. Open the bar to start taking orders.'),
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: (() => toggleBar(true)) as EventListener }, 'Open the bar'),
    ));
    return;
  }

  const open = snapshot.orders.open;
  const by = (s: OrderStatus) => open.filter(o => (pending.get(o.id) ?? o.status) === s).length;
  counts.textContent = `${by('Received')} waiting - ${by('Making')} making - ${by('Ready')} ready`;

  const list = open.length
    ? h('ol', { class: 'q-grid', 'aria-label': 'Open orders, oldest first' }, ...open.map(orderCard))
    : stateBlock('empty', 'No orders right now', 'New orders appear here with a chime. Oldest first.');

  const done = snapshot.orders.done;
  const finished = done.length
    ? h('details', { class: 'q-done', open: doneOpen, ontoggle: ((e: Event) => { doneOpen = (e.currentTarget as HTMLDetailsElement).open; }) as EventListener },
      h('summary', {}, `Finished tonight (${done.length})`),
      h('ul', {}, ...done.map(doneRow)))
    : null;

  body.replaceChildren(list, finished ?? '');
}

// ---------------------------------------------------------------- actions

async function move(o: Order, to: Exclude<OrderStatus, 'Cancelled'>, reason?: string) {
  pending.set(o.id, to);
  render();
  try {
    const updated = await setOrderStatus(o.id, to, reason);
    if (snapshot) {
      const stillOpen = ['Received', 'Making', 'Ready'].includes(updated.status);
      snapshot.orders.open = stillOpen
        ? snapshot.orders.open.map(x => (x.id === o.id ? updated : x))
        : snapshot.orders.open.filter(x => x.id !== o.id);
      if (!stillOpen) snapshot.orders.done = [updated, ...snapshot.orders.done.filter(x => x.id !== o.id)].slice(0, 20);
    }
  } catch (err) {
    toast(friendlyError(err), 'error');
  } finally {
    pending.delete(o.id);
    render();
    void feed.refresh();
  }
}

const declineDialog = $<HTMLDialogElement>('#decline-dialog')!;
const declineForm = $<HTMLFormElement>('[data-decline-form]')!;
const declineInput = $<HTMLInputElement>('#decline-reason')!;
const declineWhat = $('[data-decline-what]')!;
let declining: Order | null = null;
setupDialog(declineDialog);
for (const chip of $$<HTMLButtonElement>('[data-reason]', declineDialog)) {
  chip.addEventListener('click', () => {
    declineInput.value = chip.dataset.reason ?? '';
    declineInput.focus();
  });
}
declineForm.addEventListener('submit', e => {
  e.preventDefault();
  const o = declining;
  declineDialog.close();
  if (o) void move(o, 'Declined', declineInput.value.trim().slice(0, 120) || undefined);
});

function askDecline(o: Order) {
  declining = o;
  declineInput.value = '';
  declineWhat.textContent = `${o.qty > 1 ? `${o.qty} x ` : ''}${o.cocktail_name} for ${o.guest_name}`;
  openDialog(declineDialog, declineInput);
}

async function toggleBar(open: boolean) {
  if (!open && snapshot?.orders.open.length && !confirm(`Close the bar? ${snapshot.orders.open.length} order(s) are still open.`)) {
    openToggle.checked = true;
    return;
  }
  openToggle.disabled = true;
  try {
    await (open ? openBar() : closeBar());
    setBarOpen(open);
    toast(open ? 'The bar is open. Guests can order.' : 'The bar is closed.', 'success');
    if (snapshot) snapshot.open = open;
    await feed.refresh();
  } catch (err) {
    toast(friendlyError(err), 'error');
  } finally {
    openToggle.disabled = false;
    render();
  }
}
openToggle.addEventListener('change', () => toggleBar(openToggle.checked));
signOut.addEventListener('click', () => clearSession());

// ---------------------------------------------------------------- feed

const CONN_LABEL: Record<FeedStatus, string> = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };

function onSnapshot(s: QueueSnapshot) {
  const ids = new Set(s.orders.open.map(o => o.id));
  if (seen) {
    const fresh = s.orders.open.filter(o => !seen!.has(o.id) && o.status === 'Received');
    if (fresh.length) {
      chime();
      toast(fresh.length === 1 ? `New order: ${fresh[0]!.cocktail_name} for ${fresh[0]!.guest_name}` : `${fresh.length} new orders`, 'info');
    }
  }
  seen = new Set([...(seen ?? []), ...ids]);
  snapshot = s;
  render();
}

function onStatus(s: FeedStatus, err?: unknown) {
  conn.textContent = CONN_LABEL[s];
  conn.dataset.state = s;
  if (s === 'offline' && !snapshot) {
    body.replaceChildren(stateBlock('error', 'Cannot reach the queue', friendlyError(err), { label: 'Try again', onClick: () => feed.refresh() }));
  }
  if (!canRunQueue(getSession()?.role)) stopFeed();
}

function startFeed() {
  if (feedRunning) return;
  feedRunning = true;
  feed.start(onSnapshot, onStatus);
}
function stopFeed() {
  feedRunning = false;
  feed.stop();
}

// Re-render every 30 s so "3 min ago" and aging colors stay current.
setInterval(() => { if (snapshot) render(); }, 30000);

onSessionChange(s => {
  snapshot = null;
  seen = null;
  if (canRunQueue(s?.role)) startFeed();
  else stopFeed();
  render();
});

render();
if (canRunQueue(getSession()?.role)) startFeed();
