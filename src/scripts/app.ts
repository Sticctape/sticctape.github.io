// Runs on every page: header (account menu, bar status), sign in, ordering and "My orders".
import { onBar, startBarPolling } from '../lib/bar';
import { $, $$ } from '../lib/dom';
import { setupOrders } from '../lib/orders';
import { ROLE_LABEL, canOrder, canRunQueue, clearSession, getSession, onSessionChange, type Session } from '../lib/session';
import { openSignIn, setupSignIn } from '../lib/signin';
import { toast } from '../lib/dom';

function renderAccount(s: Session | null) {
  const signin = $('[data-signin]');
  const account = $('[data-account]');
  if (signin) signin.hidden = !!s;
  if (account) account.hidden = !s;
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
  for (const el of $$('[data-role-owner]')) el.hidden = s.role !== 'owner';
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
    clearSession();
    toast('Signed out.');
  });
}

function setupBarPill() {
  const pill = $('[data-bar-status]');
  if (!pill) return;
  onBar(bar => {
    if (!bar) return;
    pill.hidden = false;
    pill.classList.toggle('is-open', bar.open);
    pill.textContent = bar.open ? 'Bar open' : 'Bar closed';
  });
}

function init() {
  setupSignIn();
  setupAccountMenu();
  setupOrders();
  setupBarPill();
  startBarPolling();

  renderAccount(getSession());
  onSessionChange(s => {
    if (!s) delete document.documentElement.dataset.role;
    renderAccount(s);
  });
  document.addEventListener('streeters:expired', () => {
    if (!document.querySelector('dialog[open]')) openSignIn({ message: 'Your session has ended. Please sign in again.' });
  });
  for (const b of $$('[data-signin]')) b.addEventListener('click', () => openSignIn());

  // Party QR codes link to e.g. https://streeter.cc/menu/?signin so the password prompt opens straight away.
  const params = new URLSearchParams(location.search);
  if ((params.has('signin') || location.hash === '#signin') && !getSession()) openSignIn();
}

init();
