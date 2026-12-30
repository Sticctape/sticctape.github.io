// The lock on the bar queue while this tablet is a kiosk. Guests hold the tablet, so /queue/ opens here with the tablet's
// own PIN (or the staff password, which also sets a new PIN) and locks again by itself. The login that opens it lives in
// this page's memory only: src/lib/session.ts, keepSessionInPage().
import { ApiError, friendlyError } from './api';
import { h, stateBlock } from './dom';
import { PIN_LENGTH, clearKioskKey, isPin, pollKiosk, setKioskPin, siteAnswers, unlockQueue } from './kiosk-api';
import { clearSession, getSession, setSession } from './session';

/** Nobody types a PIN: the tablet goes back to the guests. */
const GATE_IDLE_MS = 60_000;
/** Nobody touches the open queue: whoever worked on it walked away. */
const QUEUE_IDLE_MS = 15 * 60_000;
/** A tap right before Lock gets this long to reach the bar. The page is locked meanwhile. */
const LAST_TAP_MS = 3_000;

let kioskId: string | null = null;
/** This tablet's own kiosk, for the list in Bar controls. Known once the lock has been on screen. */
export const thisKiosk = () => kioskId;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Back to the menu for guests. Locks at once, and changes the page as soon as the site answers. */
export function toKiosk(pending: () => boolean = () => false) {
  if (leaving) return;
  leaving = true;
  drawPad = null;
  clearSession();
  host?.replaceChildren(stateBlock('loading', 'One moment'));
  void (async () => {
    for (const end = Date.now() + LAST_TAP_MS; pending() && Date.now() < end;) await sleep(100);
    while (!await siteAnswers('/kiosk/')) await sleep(2_000);
    location.replace('/kiosk/');
  })();
}
export function forgetKiosk() {
  clearKioskKey();
  toKiosk();
}

let host: HTMLElement | null = null;
let leaving = false;
let busy = false;
let typed = '';
let say: (text: string) => void = () => {};
let drawPad: (() => void) | null = null; // only while the PIN pad is up

const quiet = (text: string, onclick: () => void) => h('button', { class: 'btn btn--ghost q-btn-md', type: 'button', onclick: onclick as EventListener }, text);
function panel(parts: Node[], other: Node | null = null) {
  host!.replaceChildren(h('section', { class: 'pin-gate', 'aria-label': 'Bar queue, locked' }, h('h2', { class: 'display' }, 'Bar queue'), ...parts,
    h('div', { class: 'pin-gate__other' }, quiet('Back to the menu', () => toKiosk()), other)));
}

/** Puts the lock in `el`. Called on every redraw of the page, so it leaves one that is up alone. */
export function showGate(el: HTMLElement) {
  if (leaving || el.querySelector('.pin-gate')) return;
  host = el;
  busy = false;
  load();
}

function load() {
  panel([stateBlock('loading', 'One moment')]);
  void check();
}

async function check() {
  try {
    const { kiosk } = await pollKiosk();
    if (leaving) return;
    kioskId = kiosk.id;
    if (getSession()) return;
    if (kiosk.pin) askPin();
    else askPassword('Choose a PIN for this tablet. From then on the PIN opens the queue here, so you type the staff password only this once.');
  } catch (err) {
    if (leaving) return;
    if (isOff(err)) return forgetKiosk();
    if (!getSession()) panel([stateBlock('error', 'Could not reach the bar', friendlyError(err), { label: 'Try again', onClick: load })]);
  }
}

const isOff = (err: unknown) => err instanceof ApiError && err.code === 'kiosk_off';

/** One request at a time. A right answer signs this page in, and the page draws the queue over the lock. */
async function open(ask: () => ReturnType<typeof unlockQueue>, failed: (err: unknown) => void) {
  if (busy) return;
  busy = true;
  say('');
  drawPad?.();
  try {
    const { role, token } = await ask();
    if (leaving) return;
    drawPad = null;
    setSession(role, token);
  } catch (err) {
    if (leaving) return;
    if (isOff(err)) return forgetKiosk();
    busy = false;
    failed(err);
  } finally {
    busy = false;
  }
}

// ---------------------------------------------------------------- the PIN

function askPin() {
  typed = '';
  const dots = h('div', { class: 'pin-dots', role: 'img' });
  const hint = h('p', { class: 'muted' }, 'Type the PIN of this tablet.');
  const message = h('p', { class: 'pin-gate__say', role: 'alert' });
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(k => (k
    ? h('button', { class: `btn pin-key${k === 'del' ? ' pin-key--del' : ''}`, type: 'button', 'aria-label': k === 'del' ? 'Delete the last digit' : null, onclick: (() => press(k)) as EventListener }, k === 'del' ? 'Delete' : k)
    : h('span', {})));
  say = text => { message.textContent = text; hint.hidden = !!text; }; // one line for both: no gap above the keys
  drawPad = () => {
    dots.setAttribute('aria-label', `${typed.length} of ${PIN_LENGTH} digits typed`);
    dots.replaceChildren(...Array.from({ length: PIN_LENGTH }, (_, i) => h('span', { class: i < typed.length ? 'is-on' : '' })));
    for (const b of keys) if (b instanceof HTMLButtonElement) b.disabled = busy;
  };
  panel([h('div', { class: 'pin-gate__line' }, hint, message), dots, h('div', { class: 'pin-keys' }, ...keys)],
    quiet('Forgot the PIN?', () => askPassword('Type the staff password and choose a new PIN for this tablet.')));
  drawPad();
}

function press(key: string) {
  if (busy || !drawPad) return;
  typed = key === 'del' ? typed.slice(0, -1) : typed + key;
  say('');
  drawPad();
  if (typed.length < PIN_LENGTH) return;
  const pin = typed;
  void open(() => unlockQueue(pin), err => {
    typed = '';
    if (err instanceof ApiError && err.code === 'pin_off') return askPassword('The PIN is off, because of too many wrong tries or a new staff password. Type the staff password and choose a PIN again.');
    drawPad?.();
    say(err instanceof ApiError && err.code === 'bad_pin' ? 'Wrong PIN. Try again.' : friendlyError(err));
  });
}

document.addEventListener('keydown', e => {
  if (!drawPad || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('del');
});

// ---------------------------------------------------------------- the staff password, with a (new) PIN

function askPassword(why: string) {
  drawPad = null;
  const message = h('p', { class: 'pin-gate__say', id: 'pin-gate-say', role: 'alert' });
  say = text => { message.textContent = text; };
  const field = (id: string, label: string, attrs: Record<string, string>) => {
    const input = h('input', { class: 'input', id, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-describedby': 'pin-gate-say', ...attrs });
    return { input, el: h('div', { class: 'field' }, h('label', { for: id }, label), input) };
  };
  // new-password: the browser must not offer to fill it in, or to save it, on a tablet that guests hold.
  const password = field('gate-password', 'Staff password', { type: 'password', autocomplete: 'new-password' });
  const pin = field('gate-pin', 'PIN for this tablet (4 digits)', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: String(PIN_LENGTH) });
  const go = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit' }, 'Save the PIN and open the queue');
  const form = h('form', { class: 'pin-form', autocomplete: 'off', novalidate: true }, password.el, pin.el, message, go);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const [secret, digits] = [password.input.value.trim(), pin.input.value.trim()];
    if (!secret || !isPin(digits)) {
      say(secret ? 'The PIN has to be 4 digits.' : 'Type the staff password.');
      (secret ? pin : password).input.focus();
      return;
    }
    go.disabled = true;
    void open(() => setKioskPin(secret, digits), err => {
      say(err instanceof ApiError && err.code === 'bad_password' ? 'That password did not work.' : friendlyError(err));
      (err instanceof ApiError && err.code === 'bad_password' ? password : pin).input.select();
    }).finally(() => { go.disabled = false; });
  });
  panel([h('p', { class: 'muted pin-gate__why' }, why), form]);
}

// ---------------------------------------------------------------- locking by itself

/** Call once, on a kiosk tablet. */
export function lockWhenLeft() {
  let touchedAt = Date.now();
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) {
    document.addEventListener(type, () => { touchedAt = Date.now(); }, { capture: true, passive: true });
  }
  const look = () => { if (!busy && Date.now() - touchedAt > (getSession() ? QUEUE_IDLE_MS : GATE_IDLE_MS)) toKiosk(); };
  setInterval(look, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
  // A page the browser keeps for the Back button must not come back open, or with half a password typed on it.
  addEventListener('pagehide', () => {
    leaving = true;
    host?.replaceChildren();
    clearSession();
  });
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
}
