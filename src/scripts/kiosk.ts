// The kiosk: a shared tablet by the bar. Staff switch it on, then guests order one after the other. Everything a guest
// picks or types lives in memory only and is gone after they send it, tap Start over, or walk away.
import { site } from '../content/site';
import { ApiError, friendlyError, getMenu } from '../lib/api';
import { plainMenuCard, ingredientLine, tagList } from '../lib/cards';
import { MAX_ROUND, clearCart, uuid } from '../lib/cart';
import { openDialog, setupDialog } from '../lib/dialogs';
import { $, $$, drinkMedia, h, skeletonCards, stateBlock, toast } from '../lib/dom';
import { clearKioskKey, getKioskKey, isPin, leaveKiosk, pollKiosk, sendKioskRound, setKioskKey, siteAnswers, startKiosk, tellFrame } from '../lib/kiosk-api';
import { IDLE_CLEAR_MS, findDrink, fitToMenu, idleStep, listNames, toItems, type KioskItem } from '../lib/kiosk-order';
import { cardText } from '../lib/menu-text';
import { openOptionsDialog } from '../lib/options-dialog';
import { optionLines, type DrinkOptions } from '../lib/options';
import { applyTheme, partyKey } from '../lib/party';
import { getTabKey } from '../lib/pos-api';
import type { BarState } from '../lib/pos-types';
import { canRunQueue, clearSession, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { forgetTabHere } from '../lib/signout';
import type { Menu, MenuItem } from '../lib/types';

const POLL_MS = 15_000;
const MENU_MS = 5 * 60_000;
const THANKS_MS = 8_000;
const UNSURE_MS = 15_000; // "check with the bartender" stays up a little longer
/** Waits between the tries of one send. They share an Idempotency-Key, so the bar gets the round once. */
const RETRY_MS = [1_500, 4_000];

type View = 'setup' | 'menu' | 'thanks';
let view: View = 'setup';
let wasOff = false;

let menu: Menu | null = null;
let bar: BarState | null = null;
let missedPolls = 0;
/** This tablet has a PIN for the bar queue. */
let hasPin = false;
let menuAt = 0;

let items: KioskItem[] = [];
let sendKey = uuid();
let sending = false;
/** A send got no answer, so the bar may have it. Until that is settled the order can't change, only be sent again. */
let unsure = false;
let touchedAt = Date.now();
let thanksTimer: number | undefined;
/** Goes up when the order is cleared, so an answer that arrives later doesn't land on the next guest. */
let guest = 0;

const host = $('[data-menu]')!;
const chips = $('[data-chips]')!;
const banner = $('[data-banner]')!;
const orderDialog = $<HTMLDialogElement>('#kiosk-order')!;
const idleDialog = $<HTMLDialogElement>('#kiosk-idle')!;
const staffDialog = $<HTMLDialogElement>('#kiosk-staff')!;
const who = $<HTMLInputElement>('[data-who]')!;
const notes = $<HTMLInputElement>('[data-notes]')!;
const code = $<HTMLInputElement>('[data-code]')!;
const orderError = $('[data-order-error]')!;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function show(next: View) {
  view = next;
  for (const el of $$<HTMLElement>('[data-view]')) el.hidden = el.dataset.view !== next;
  scrollTo(0, 0);
}

// ---------------------------------------------------------------- setup (staff)

const setupError = $('[data-setup-error]')!;
const setupGo = $<HTMLButtonElement>('[data-setup-go]')!;
const setupPin = $<HTMLInputElement>('[data-pin]')!;

function renderSetup() {
  const role = getSession()?.role;
  const staff = canRunQueue(role);
  $('[data-setup-title]')!.textContent = staff ? 'Use this tablet as a kiosk' : wasOff ? 'This kiosk is off' : 'Kiosk';
  $('[data-setup-lede]')!.textContent = staff ? 'Guests order on it one after the other. They can send orders and nothing else.'
    : role ? 'Setting up a kiosk takes the staff password.'
      : wasOff ? 'You can still order at the bar or from your phone.' : 'Bar staff can sign in to set this tablet up for orders.';
  $('[data-setup-tips]')!.hidden = !staff;
  $('[data-setup-queue]')!.hidden = !staff;
  $('[data-setup-pin]')!.hidden = !staff;
  setupGo.textContent = staff ? 'Start the kiosk' : 'Staff sign in';
}

function showSetup() {
  resetOrder();
  stopWake();
  applyTheme(null);
  renderSetup();
  show('setup');
}

setupGo.addEventListener('click', async () => {
  if (!canRunQueue(getSession()?.role)) { openSignIn(); return; }
  const pin = setupPin.value.trim();
  setupError.textContent = '';
  if (pin && !isPin(pin)) {
    setupError.textContent = 'The PIN has to be 4 digits. Leave it empty for a kiosk without one.';
    setupPin.focus();
    return;
  }
  setupGo.disabled = true;
  try {
    const { kiosk, kiosk_key } = await startKiosk(pin);
    // Whoever used this tablet before leaves nothing on it: their tab, their round, and the staff login.
    if (getTabKey()) await forgetTabHere();
    clearCart();
    setKioskKey(kiosk_key);
    hasPin = kiosk.pin;
    startKioskView();
  } catch (err) {
    setupError.textContent = friendlyError(err);
  } finally {
    setupGo.disabled = false;
  }
});
onSessionChange(() => { if (view === 'setup') renderSetup(); });

/** The kiosk was switched off, here or from the queue, or its time is up. */
function kioskOff() {
  clearKioskKey();
  hasPin = false;
  wasOff = true;
  bar = null;
  menu = null;
  showSetup();
}

const isOff = (err: unknown) => err instanceof ApiError && err.code === 'kiosk_off';
const noAnswer = (err: unknown) => !(err instanceof ApiError) || err.kind === 'network' || err.kind === 'server';

// ---------------------------------------------------------------- the menu

const ordering = () => !!bar?.open && !bar.paused;
const isOut = (i: MenuItem) => (bar ? bar.eighty_six.includes(i.cocktail!.slug) : !!i.eighty_six);

function startKioskView() {
  wasOff = false;
  if (getSession()) clearSession();
  resetOrder();
  setupPin.value = '';
  show('menu');
  host.replaceChildren(h('div', { class: 'grid k-grid' }, skeletonCards(8)));
  void keepAwake();
  void poll();
}

function drinkCard(i: MenuItem) {
  const c = i.cocktail!;
  const out = isOut(i);
  const id = `k-${c.slug}`;
  const text = cardText(menu!, i);
  const full = items.length >= MAX_ROUND;
  return h('article', { class: `card k-card${out ? ' card--out' : ''}`, 'aria-labelledby': id },
    drinkMedia('card__media', { src: c.thumb || c.image, placeholder: c.placeholder }, ''),
    h('div', { class: 'card__body' },
      h('h3', { class: 'card__title', id }, c.name),
      out ? h('span', { class: 'badge badge--out' }, 'Out tonight') : null,
      tagList(c.tags),
      text.line ? h('p', { class: 'card__desc' }, text.line) : null,
      c.ingredients.length ? h('p', { class: 'card__ingredients' }, ingredientLine(c)) : null,
      text.allergy ? h('p', { class: 'card__allergy' }, text.allergy) : null,
    ),
    out || !ordering() ? null : h('div', { class: 'k-card__actions' },
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', 'data-add': true, disabled: full, 'aria-label': `Add ${c.name}`, onclick: (() => add(i, null)) as EventListener }, 'Add'),
      i.options ? h('button', { class: 'btn btn--ghost btn--lg', type: 'button', 'data-add': true, disabled: full, 'aria-label': `Make it yours: change the ${c.name}`,
        onclick: (() => openOptionsDialog({ name: c.name, offer: i.options!, submit: 'Add to my order', then: o => add(i, o) })) as EventListener }, 'Make it yours') : null,
    ),
  );
}

function renderBanner() {
  const text = missedPolls >= 2 ? ['No connection. ', 'We can\'t reach the bar from here right now. Please order at the bar.']
    : bar && !bar.open ? ['The bar is closed. ', 'Have a look at the menu, and come back when it opens.']
      : bar?.paused ? ['Orders are paused. ', bar.pause_message || 'The bartender is catching up. Give it a few minutes.'] : null;
  banner.hidden = !text;
  if (text) banner.replaceChildren(h('strong', {}, text[0]!), text[1]!);
}

function renderMenu() {
  if (!menu) return;
  const p = menu.party;
  applyTheme(p?.theme);
  $('[data-title]')!.textContent = p?.name ?? 'What are you drinking?';
  $('[data-lede]')!.textContent = p?.tagline || 'Pick your drinks, tell us your name, and we\'ll call you when they\'re ready.';
  const cats = menu.categories.filter(c => c.items.length);
  chips.hidden = cats.length < 2;
  const sections = cats.map(c => h('section', { class: 'k-section', 'aria-label': c.name },
    h('h2', { class: 'k-section__title' }, c.name),
    h('div', { class: 'grid k-grid' }, ...c.items.map(i => (i.cocktail ? drinkCard(i) : plainMenuCard(i.name, i.description))))));
  // Buttons, not links: a link would leave every section a guest looked at in the tablet's history.
  chips.replaceChildren(...cats.map((c, n) => h('button', { class: 'chip', type: 'button', onclick: (() => sections[n]!.scrollIntoView({ behavior: 'smooth' })) as EventListener }, c.name)));
  host.replaceChildren(...(sections.length ? sections : [stateBlock('empty', 'Nothing on the menu yet', site.menu.empty)]));
  host.setAttribute('aria-busy', 'false');
}

async function loadMenu() {
  menuAt = Date.now();
  try {
    const next = await getMenu();
    if (!getKioskKey()) return;
    menu = next;
    if (!sending && !unsure) fitOrder();
    renderMenu();
    render();
  } catch (err) {
    menuAt = 0; // the next poll tries again
    host.setAttribute('aria-busy', 'false');
    if (!menu) host.replaceChildren(stateBlock('error', 'Could not load tonight\'s menu', friendlyError(err), { label: 'Try again', onClick: () => void loadMenu() }));
  }
}

/** Drops what the menu doesn't have anymore, and says so when that changed something. */
function fitOrder() {
  if (!menu || !items.length) return;
  const fit = fitToMenu(items, menu);
  if (!fit.gone.length && !fit.reset.length) return;
  changeOrder(fit.items);
  tell([
    fit.gone.length ? `${listNames(fit.gone)} just left the menu, so we took it off your order.` : '',
    fit.reset.length ? `We can't change the ${listNames(fit.reset)} like that anymore, so it's back to the way we make it. Send it again if that's fine.` : '',
  ].filter(Boolean).join(' '));
}

function tell(text: string) {
  orderError.textContent = text;
  if (!orderDialog.open) toast(text);
}

const barKey = (b: BarState | null) => (b ? `${b.open}|${b.paused}|${b.eighty_six.join()}` : '');

let polling = false;
async function poll() {
  if (polling || view === 'setup') return;
  if (!getKioskKey()) return kioskOff(); // switched off in another frame or tab of this browser
  polling = true;
  try {
    const before = barKey(bar);
    const night = bar?.night_id;
    const fresh = await pollKiosk();
    if (!getKioskKey()) return;
    missedPolls = 0;
    hasPin = fresh.kiosk.pin;
    void keepAwake(); // the tablet may have let go of the lock without the page being hidden
    const partyChanged = !!menu && fresh.bar.party !== undefined && partyKey(menu.party) !== partyKey(fresh.bar.party);
    bar = fresh.bar;
    // While somebody is ordering only a real change reloads the menu; the quiet refresh waits for them to finish.
    if (!menu || partyChanged || night !== bar.night_id || (Date.now() - menuAt > MENU_MS && !inUse())) await loadMenu();
    else if (barKey(bar) !== before) { renderMenu(); render(); }
  } catch (err) {
    if (isOff(err)) kioskOff();
    else {
      missedPolls++;
      if (!menu) void loadMenu();
    }
  } finally {
    polling = false;
    renderBanner();
  }
}
setInterval(() => void poll(), POLL_MS);

// ---------------------------------------------------------------- one guest's order

function changeOrder(next: KioskItem[]) {
  items = next;
  sendKey = uuid();
  render();
}

function add(i: MenuItem, options: DrinkOptions | null) {
  if (items.length >= MAX_ROUND || !ordering()) return;
  orderError.textContent = '';
  changeOrder([...items, { slug: i.cocktail!.slug, name: i.cocktail!.name, options }]);
}

function edit(at: number) {
  const it = items[at]!;
  const offer = offerOf(it.slug);
  if (!offer) return;
  openOptionsDialog({ name: it.name, offer, chosen: it.options, editing: true, then: options => changeOrder(items.map(x => (x === it ? { ...it, options } : x))) });
}

function resetOrder() {
  guest++;
  items = [];
  sendKey = uuid();
  unsure = false;
  sending = false;
  clearTimeout(thanksTimer);
  for (const f of [who, notes, code]) f.value = '';
  who.removeAttribute('aria-invalid');
  orderError.textContent = '';
  $('[data-staff-error]')!.textContent = '';
  $('[data-thanks-title]')!.textContent = '';
  $('[data-thanks-list]')!.replaceChildren();
  for (const d of $$<HTMLDialogElement>('dialog[open]')) d.close('reset');
  for (const t of $$('.toasts')) t.replaceChildren(); // a message for the last guest is not for the next one
  touchedAt = Date.now();
  render();
}

function nextGuest() {
  // Leaving an order that got no answer: it may have reached the bar after all, so don't just wipe it.
  const lost = unsure;
  resetOrder();
  if (lost) {
    showNote('Check with the bartender', 'We\'re not sure your last order reached the bar. Ask the bartender before you order again.', UNSURE_MS);
    return;
  }
  show('menu');
}

function render() {
  const n = items.length;
  const locked = sending || unsure;
  $('[data-bar]')!.hidden = !n;
  $('[data-bar-what]')!.textContent = n ? `${n} drink${n === 1 ? '' : 's'}${n >= MAX_ROUND ? ' (that\'s the most for one order)' : ''}: ${items.map(i => i.name).join(', ')}` : '';
  for (const b of $$<HTMLButtonElement>('[data-add]')) b.disabled = n >= MAX_ROUND || locked;
  $('[data-order-items]')!.replaceChildren(...items.map((i, at) => h('li', { class: 'k-order__item' },
    h('div', {},
      h('p', { class: 'k-order__name' }, i.name),
      i.options ? h('p', { class: 'cart-item__options' }, optionLines(i.options).join(', ')) : null),
    h('div', { class: 'k-order__buttons' },
      offerOf(i.slug) ? h('button', { class: 'btn', type: 'button', disabled: locked, 'aria-label': `Change the ${i.name}`, onclick: (() => edit(at)) as EventListener }, 'Change') : null,
      h('button', { class: 'btn', type: 'button', disabled: locked, 'aria-label': `Take the ${i.name} off`, onclick: (() => { changeOrder(items.filter(x => x !== i)); if (!items.length) orderDialog.close(); }) as EventListener }, 'Remove')),
  )));
  who.disabled = notes.disabled = locked;
  const send = $<HTMLButtonElement>('[data-send]')!;
  send.disabled = sending || !n;
  send.textContent = sending ? 'Sending...' : unsure ? 'Try again' : 'Send to the bar';
  for (const b of $$<HTMLButtonElement>('[data-start-over]')) b.disabled = sending;
}
const offerOf = (slug: string) => (menu ? findDrink(menu, slug)?.options : null);

$('[data-review]')!.addEventListener('click', () => openDialog(orderDialog, who.value ? null : who));
for (const b of $$('[data-start-over]')) b.addEventListener('click', nextGuest);
for (const f of [who, notes]) f.addEventListener('input', () => { sendKey = uuid(); orderError.textContent = ''; who.removeAttribute('aria-invalid'); });

/** Sends with a couple of quiet retries. Only throws "no answer" after all of them. */
async function sendWithRetries(body: Parameters<typeof sendKioskRound>[0], key: string, me: number) {
  for (let n = 0; ; n++) {
    try {
      return await sendKioskRound(body, key);
    } catch (err) {
      if (!noAnswer(err) || n >= RETRY_MS.length) throw err;
      await sleep(RETRY_MS[n]!);
      // The screen was cleared or the kiosk switched off meanwhile: this order is nobody's anymore.
      if (me !== guest) throw err;
    }
  }
}

async function send() {
  if (sending || !items.length) return;
  const name = who.value.trim();
  if (!name) {
    who.setAttribute('aria-invalid', 'true');
    orderError.textContent = 'Tell us your name so we can call you.';
    who.focus();
    return;
  }
  const me = guest;
  sending = true;
  orderError.textContent = '';
  render();
  try {
    const sent = [...items];
    await sendWithRetries({ name, items: toItems(sent, notes.value.trim()) }, sendKey, me);
    if (me !== guest) return;
    showThanks(name, sent);
  } catch (err) {
    if (me !== guest) return;
    sending = false;
    unsure = noAnswer(err);
    if (isOff(err)) { kioskOff(); return; }
    // A clear no: the bar doesn't have it, so the next try is a new round.
    if (!unsure) sendKey = uuid();
    refused(err);
    render();
    if (!orderDialog.open) openDialog(orderDialog);
  } finally {
    touchedAt = Date.now();
  }
}

function refused(err: unknown) {
  const e = err instanceof ApiError ? err : null;
  if (unsure) {
    orderError.textContent = 'We couldn\'t reach the bar. Tap Try again: it won\'t be sent twice. Still no luck? Tell the bartender.';
  } else if (e?.code === 'unavailable') {
    const at = Array.isArray(e.data.items) ? e.data.items as number[] : [];
    const gone = items.filter((_, i) => at.includes(i)).map(i => i.name);
    changeOrder(items.filter((_, i) => !at.includes(i)));
    orderError.textContent = gone.length ? `We just ran out of ${listNames(gone)}, so we took it off your order.${items.length ? ' Send the rest?' : ''}` : e.message;
    void poll();
  } else if (e?.code === 'option_unavailable') {
    orderError.textContent = 'One of your changes isn\'t available anymore. Check your drinks and send again.';
    void loadMenu();
  } else if (e?.code === 'closed') {
    orderError.textContent = 'The bar just closed, so this didn\'t go through.';
    void poll();
  } else if (e?.code === 'paused') {
    orderError.textContent = `${typeof e.data.message === 'string' && e.data.message ? e.data.message : 'The bartender paused orders for a moment.'} Try again in a few minutes.`;
    void poll();
  } else {
    orderError.textContent = friendlyError(err);
  }
}

$('[data-order-form]')!.addEventListener('submit', e => { e.preventDefault(); void send(); });

function showThanks(name: string, sent: KioskItem[]) {
  resetOrder();
  $('[data-thanks-list]')!.replaceChildren(...sent.map(i => h('li', {}, i.name, i.options ? h('span', {}, optionLines(i.options).join(', ')) : null)));
  showNote(`Thanks, ${name}`, 'Your order is in. We\'ll call your name when it\'s ready.', THANKS_MS);
}

/** The full-screen message between two guests. Call resetOrder() first. */
function showNote(title: string, lede: string, ms: number) {
  $('[data-thanks-title]')!.textContent = title;
  $('[data-thanks-lede]')!.textContent = lede;
  show('thanks');
  $<HTMLElement>('[data-thanks-title]')!.focus({ preventScroll: true });
  thanksTimer = window.setTimeout(nextGuest, ms);
}
$('[data-thanks-done]')!.addEventListener('click', nextGuest);

// ---------------------------------------------------------------- walking away

/** Something on screen belongs to a guest (or hides the menu from the next one). */
const inUse = () => items.length > 0 || !!who.value || !!notes.value || !!code.value || !!$('dialog[open]');

for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) {
  document.addEventListener(type, () => { touchedAt = Date.now(); }, { capture: true, passive: true });
}

function checkIdle() {
  if (view !== 'menu' || sending) return;
  const ms = Date.now() - touchedAt;
  const step = idleStep(ms);
  if (step === 'clear') {
    if (inUse()) nextGuest();
    else if (scrollY > 0) scrollTo(0, 0);
  } else if (step === 'warn' && inUse()) {
    $('[data-idle-left]')!.textContent = String(Math.max(1, Math.ceil((IDLE_CLEAR_MS - ms) / 1000)));
    if (!idleDialog.open) openDialog(idleDialog, $<HTMLElement>('[data-close]', idleDialog));
  } else if (idleDialog.open) {
    idleDialog.close();
  }
}
setInterval(checkIdle, 500);

// ---------------------------------------------------------------- staff: the bar queue, or leaving

let going = false;
/** It asks for the PIN there: src/lib/kiosk-gate.ts */
async function toQueue() {
  if (going) return;
  going = true;
  const up = await siteAnswers('/queue/');
  going = false;
  if (up) location.replace('/queue/');
  else toast('No connection. Try again in a moment.', 'error');
}
$('[data-staff-queue]')!.addEventListener('click', () => void toQueue());
$('[data-staff]')!.addEventListener('click', () => {
  if (hasPin && !items.length) { void toQueue(); return; }
  $('[data-staff-lost]')!.hidden = !items.length;
  code.value = '';
  $('[data-staff-error]')!.textContent = '';
  openDialog(staffDialog, $('[data-staff-queue]')); // not the password: that would bring the keyboard up
});
staffDialog.addEventListener('close', () => { code.value = ''; });
$('[data-staff-form]')!.addEventListener('submit', async e => {
  e.preventDefault();
  const go = $<HTMLButtonElement>('[data-staff-go]')!;
  const error = $('[data-staff-error]')!;
  if (!code.value || go.disabled) return;
  go.disabled = true;
  error.textContent = '';
  try {
    await leaveKiosk(code.value.trim());
    kioskOff();
  } catch (err) {
    if (isOff(err)) kioskOff();
    else {
      error.textContent = err instanceof ApiError && err.code === 'bad_password' ? 'That password did not work.' : friendlyError(err);
      code.select();
    }
  } finally {
    go.disabled = false;
  }
});

// ---------------------------------------------------------------- the tablet itself

let wake: WakeLockSentinel | null = null;
let waking = false;
async function keepAwake() {
  if (!('wakeLock' in navigator) || wake || waking || view === 'setup' || document.visibilityState !== 'visible') return;
  waking = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { if (wake === lock) wake = null; });
    wake = lock;
  } catch { /* not allowed here: the auto-lock tip on the setup screen covers it */ } finally {
    waking = false;
  }
}
function stopWake() {
  void wake?.release().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  // Timers stall while a tablet sleeps, so clear before anyone sees the last guest's order or their thank-you.
  if (view === 'thanks') nextGuest();
  checkIdle();
  void keepAwake();
  void poll();
});

// A page the browser keeps for the Back button must not come back with somebody's order on it.
window.addEventListener('pagehide', () => {
  if (view === 'setup') return;
  resetOrder();
  show('menu');
});

for (const d of [orderDialog, idleDialog, staffDialog]) setupDialog(d);
if (getKioskKey()) startKioskView();
else showSetup();
tellFrame('kiosk');
