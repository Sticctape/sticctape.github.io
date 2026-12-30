// Runs on every page: header (account menu, bar status), sign in, the round (cart), the guest's tab.
import { onBar, startBarPolling } from '../lib/bar';
import { $, $$ } from '../lib/dom';
import { setupCart } from '../lib/cart-ui';
import { setupCustomDialog } from '../lib/custom-dialog';
import { dropGuestCode, takeGuestCode } from '../lib/guest-link';
import { getKioskKey } from '../lib/kiosk-api';
import { setupOptionsDialog } from '../lib/options-dialog';
import { rebindPush } from '../lib/push';
import { onTab, setupTab } from '../lib/tab';
import { setupTabDialog } from '../lib/tab-dialog';
import { ROLE_LABEL, canOrder, canRunQueue, canSeeSpecs, getSession, onSessionChange, type Session } from '../lib/session';
import { signOut } from '../lib/signout';
import { openSignIn, setupSignIn, signInWithCode } from '../lib/signin';

function renderAccount(s: Session | null) {
  const signin = $('[data-signin]');
  const account = $('[data-account]');
  if (signin) signin.hidden = !!s;
  if (account) account.hidden = !s;
  for (const el of $$('[data-signed-in]')) el.hidden = !s;
  if (!s) return;
  const label = $('[data-account-label]');
  if (label) label.textContent = s.role === 'customer' ? 'Guest' : ROLE_LABEL[s.role].split(' ')[0]!;
  const role = $('[data-account-role]');
  if (role) role.textContent = ROLE_LABEL[s.role];
  const detail = $('[data-account-detail]');
  if (detail) {
    detail.textContent = s.role === 'customer' ? 'You can order tonight' : s.role === 'friend' ? 'Full specs unlocked' : 'You can run the bar queue';
  }
  for (const el of $$('[data-role-order]')) el.hidden = !canOrder(s.role);
  for (const el of $$('[data-role-queue]')) el.hidden = !canRunQueue(s.role);
  for (const el of $$('[data-role-review]')) el.hidden = s.role !== 'owner';
  for (const el of $$('[data-role-owner]')) el.hidden = s.role !== 'owner';
  const bottle = $('[data-nextbottle-link]');
  if (bottle) {
    bottle.hidden = !canSeeSpecs(s.role);
    bottle.textContent = s.role === 'owner' ? 'Best next bottle' : 'What to bring';
  }
  document.documentElement.dataset.role = s.role;
}

function setupAccountMenu() {
  const toggle = $<HTMLButtonElement>('[data-account-toggle]');
  const menu = $('#account-menu');
  if (!toggle || !menu) return;
  const set = (open: boolean) => {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => set(menu.hasAttribute('hidden')));
  document.addEventListener('click', e => {
    if (!menu.hasAttribute('hidden') && !(e.target as Element).closest('[data-account]')) set(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hasAttribute('hidden')) {
      set(false);
      toggle.focus();
    }
  });
  $('[data-signout]')?.addEventListener('click', () => {
    set(false);
    void signOut();
  });
}

function setupBarPill() {
  const pill = $('[data-bar-status]');
  if (!pill) return;
  onBar(bar => {
    if (!bar) return;
    pill.hidden = false;
    pill.classList.toggle('is-open', bar.open);
    pill.classList.toggle('is-paused', bar.open && !!bar.paused);
    pill.textContent = bar.open ? (bar.paused ? 'Orders paused' : 'Bar open') : 'Bar closed';
  });
}

// A tablet in kiosk mode only ever shows the kiosk, also when somebody finds the Back button (pageshow). And the bar
// queue, which is locked there (src/lib/kiosk-gate.ts).
function stayOnKiosk() {
  if (getKioskKey() && !/^\/(kiosk|queue)\/?$/.test(location.pathname)) location.replace('/kiosk/');
}

/** Opened from a card's QR code, e.g. https://streeter.cc/menu/?signin#g=<code>: signs the phone in, or asks for the password. */
function fromCard() {
  const asked = /^#(g=|signin$)/.test(location.hash) || new URLSearchParams(location.search).has('signin');
  const code = takeGuestCode();
  // Whoever is signed in stays who they are. And not on a kiosk: a password the tablet remembers would sign a guest in as staff.
  if (getSession() || getKioskKey()) return dropGuestCode();
  if (code) void signInWithCode(code, asked);
  else if (asked) openSignIn();
}

function init() {
  stayOnKiosk();
  addEventListener('pageshow', stayOnKiosk);
  setupSignIn();
  setupAccountMenu();
  setupTabDialog();
  setupCustomDialog();
  setupOptionsDialog();
  setupCart();
  setupTab();
  let tabId: string | null = null;
  onTab(t => {
    // A new or recovered tab on this device: point this phone's alerts at it.
    if (t.tab && t.tab.id !== tabId) {
      if (tabId !== null || t.loaded) void rebindPush();
      tabId = t.tab.id;
    }
  });
  setupBarPill();
  startBarPolling();

  renderAccount(getSession());
  onSessionChange(s => {
    if (!s) delete document.documentElement.dataset.role;
    renderAccount(s);
  });
  document.addEventListener('streeters:expired', e => {
    if ((e as CustomEvent<{ quiet?: boolean } | null>).detail?.quiet) return;
    if (!document.querySelector('dialog[open]') && !getKioskKey()) openSignIn({ message: 'Your session has ended. Please sign in again.' });
  });
  for (const b of $$('[data-signin]')) b.addEventListener('click', () => openSignIn());

  fromCard();
  // Scanned again with the menu still open: some browsers stay on the page and only change the part behind the #.
  addEventListener('hashchange', () => { if (location.hash.startsWith('#g=')) fromCard(); });
}

init();
