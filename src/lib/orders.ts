// Guest ordering: the order dialog, "My orders" (drawer and /orders/ page), polling and Ready alerts.
import { ApiError, cancelOrder, friendlyError, myOrders, placeOrder } from './api';
import { barState } from './bar';
import { cocktailUrl } from './cards';
import { $, $$, h, PLACEHOLDER_IMG, safeUrl, stateBlock, timeAgo, toast } from './dom';
import { openDialog, setupDialog } from './dialogs';
import { canOrder, getSession, onSessionChange, rememberName, rememberedName } from './session';
import { openSignIn } from './signin';
import { OPEN_STATUSES, type Order, type OrderStatus } from './types';

const POLL_MS = 10_000;
const NOTIFY_ASKED = 'streeters.notifyAsked';

let orders: Order[] = [];
let loaded = false;
let loadError: unknown = null;
let pollTimer: number | undefined;
const lastStatus = new Map<string, OrderStatus>();

// ---------------------------------------------------------------- order dialog

interface DrinkRef {
  slug: string;
  name: string;
  image?: string | null; // the small thumb when there is one
}
let drink: DrinkRef | null = null;
let qty = 1;

function orderEls() {
  const dialog = $<HTMLDialogElement>('#order-dialog')!;
  return {
    dialog,
    form: $<HTMLFormElement>('[data-order-form]', dialog)!,
    name: $<HTMLInputElement>('#order-name', dialog)!,
    notes: $<HTMLTextAreaElement>('#order-notes', dialog)!,
    count: $<HTMLElement>('[data-notes-count]', dialog)!,
    qtyOut: $<HTMLOutputElement>('[data-qty-value]', dialog)!,
    minus: $<HTMLButtonElement>('[data-qty="-1"]', dialog)!,
    plus: $<HTMLButtonElement>('[data-qty="1"]', dialog)!,
    drinkName: $<HTMLElement>('[data-order-drink]', dialog)!,
    img: $<HTMLImageElement>('[data-order-img]', dialog)!,
    error: $<HTMLElement>('[data-error]', dialog)!,
    submit: $<HTMLButtonElement>('[data-submit]', dialog)!,
  };
}

function setQty(n: number) {
  const e = orderEls();
  qty = Math.min(4, Math.max(1, n));
  e.qtyOut.value = String(qty);
  e.qtyOut.textContent = String(qty);
  e.minus.disabled = qty <= 1;
  e.plus.disabled = qty >= 4;
}

/** Entry point for every "Order" button. Signs the guest in first if needed. */
export function startOrder(d: DrinkRef) {
  const session = getSession();
  if (!canOrder(session?.role)) {
    openSignIn({ message: 'Sign in to order. The password is on the card at the bar.', then: () => startOrder(d) });
    return;
  }
  const bar = barState();
  if (bar && !bar.open) {
    toast('The bar is closed right now. Ordering opens when the light comes on.', 'error');
    return;
  }
  drink = d;
  const e = orderEls();
  e.drinkName.textContent = d.name;
  e.img.src = safeUrl(d.image || PLACEHOLDER_IMG);
  e.error.textContent = '';
  e.name.value = rememberedName();
  e.notes.value = '';
  e.count.textContent = '0 / 120';
  setQty(1);
  openDialog(e.dialog, e.name.value ? e.notes : e.name);
}

async function askNotificationPermission() {
  // Must run inside the click handler (user gesture) on iOS / Safari.
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  if (localStorage.getItem(NOTIFY_ASKED)) return;
  localStorage.setItem(NOTIFY_ASKED, '1');
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') registerServiceWorker();
  } catch {
    /* older Safari: callback form only; skip */
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

export function setupOrderDialog() {
  const e = orderEls();
  setupDialog(e.dialog);
  e.img.addEventListener('error', () => {
    if (e.img.getAttribute('src') !== PLACEHOLDER_IMG) e.img.src = PLACEHOLDER_IMG;
  });
  e.minus.addEventListener('click', () => setQty(qty - 1));
  e.plus.addEventListener('click', () => setQty(qty + 1));
  e.notes.addEventListener('input', () => {
    e.count.textContent = `${e.notes.value.length} / 120`;
  });
  e.form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!drink) return;
    const name = e.name.value.trim().slice(0, 40);
    if (!name) {
      e.error.textContent = 'Add your name so we know who to call.';
      e.name.setAttribute('aria-invalid', 'true');
      e.name.focus();
      return;
    }
    e.name.removeAttribute('aria-invalid');
    void askNotificationPermission();
    e.submit.disabled = true;
    e.submit.textContent = 'Sending...';
    e.error.textContent = '';
    try {
      const order = await placeOrder({ name, cocktail: drink.slug, qty, notes: e.notes.value.trim().slice(0, 120) });
      rememberName(name);
      e.dialog.close('ok');
      upsert(order);
      openOrdersDrawer();
      toast(`${order.cocktail_name} is in the queue. We will let you know when it is ready.`, 'success');
      startPolling();
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'unauthorized') {
        e.dialog.close();
        const d = drink;
        openSignIn({ message: 'Your session ended. Sign in again to send your order.', then: () => startOrder(d) });
        return;
      }
      e.error.textContent = friendlyError(err);
    } finally {
      e.submit.disabled = false;
      e.submit.textContent = 'Send to the bar';
    }
  });
}

// ---------------------------------------------------------------- tracking

function upsert(o: Order) {
  orders = [o, ...orders.filter(x => x.id !== o.id)];
  lastStatus.set(o.id, o.status);
  render();
}

const hasOpen = () => orders.some(o => OPEN_STATUSES.includes(o.status));

export async function refreshOrders() {
  if (!canOrder(getSession()?.role)) {
    orders = [];
    loaded = true;
    render();
    return;
  }
  try {
    const { orders: fresh } = await myOrders();
    for (const o of fresh) {
      const prev = lastStatus.get(o.id);
      if (prev && prev !== o.status) announce(o);
      lastStatus.set(o.id, o.status);
    }
    orders = fresh;
    loadError = null;
  } catch (err) {
    loadError = err;
  } finally {
    loaded = true;
    render();
  }
}

function announce(o: Order) {
  if (o.status === 'Ready') {
    const msg = `${o.qty > 1 ? `${o.qty} x ` : ''}${o.cocktail_name} is ready at the bar.`;
    toast(msg, 'success');
    navigator.vibrate?.([120, 80, 120]);
    notify('Your drink is ready', msg);
  } else if (o.status === 'Making') {
    toast(`The bartender is making your ${o.cocktail_name}.`);
  } else if (o.status === 'Declined') {
    toast(`Sorry, your ${o.cocktail_name} was declined${o.status_reason ? `: ${o.status_reason}` : '.'}`, 'error');
  }
}

async function notify(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts: NotificationOptions = { body, icon: '/brand/icon-192.png', badge: '/brand/favicon-32.png', tag: 'streeters-order' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void reg.showNotification(title, opts);
    new Notification(title, opts);
  } catch {
    /* Android Chrome requires the service worker path; nothing else to do */
  }
}

export function startPolling() {
  clearTimeout(pollTimer);
  const tick = async () => {
    if (document.visibilityState === 'visible') await refreshOrders();
    // Keep polling while something is on the way or the list is on screen.
    if (hasOpen() || isListVisible()) pollTimer = window.setTimeout(tick, POLL_MS);
  };
  pollTimer = window.setTimeout(tick, POLL_MS);
}

function isListVisible() {
  return !!$('#orders-drawer[open]') || !!$('[data-orders-page]');
}

// ---------------------------------------------------------------- rendering

const STATUS_COPY: Record<OrderStatus, string> = {
  Received: 'Received',
  Making: 'Making',
  Ready: 'Ready',
  'Picked Up': 'Picked up',
  Declined: 'Declined',
  Cancelled: 'Cancelled',
};
const STEP: Partial<Record<OrderStatus, number>> = { Received: 1, Making: 2, Ready: 3 };

export function statusBadge(s: OrderStatus) {
  return h('span', { class: `status status--${s.toLowerCase().replace(/\s+/g, '-')}` }, STATUS_COPY[s] ?? s);
}

function orderItem(o: Order) {
  const step = STEP[o.status] ?? 0;
  const li = h('li', { class: `order-item${o.status === 'Ready' ? ' is-ready' : ''}` },
    h('div', { class: 'order-item__top' },
      h('div', {},
        h('a', { class: 'order-item__name card__link-plain', href: cocktailUrl(o.cocktail_slug) }, `${o.qty > 1 ? `${o.qty} x ` : ''}${o.cocktail_name}`),
        h('p', { class: 'order-item__meta' }, `For ${o.guest_name} - ${timeAgo(o.created_at)}`),
      ),
      statusBadge(o.status),
    ),
  );
  if (step) {
    li.append(h('div', { class: `progress${o.status === 'Ready' ? ' is-ready' : ''}`, role: 'img', 'aria-label': `Step ${step} of 3` },
      ...[1, 2, 3].map(i => h('span', { class: i <= step ? 'is-on' : '' }))));
  }
  if (o.status === 'Ready') li.append(h('p', { class: 'order-item__note' }, 'Come grab it from the bar.'));
  if (o.notes) li.append(h('p', { class: 'order-item__note' }, `"${o.notes}"`));
  if (o.status === 'Declined' && o.status_reason) li.append(h('p', { class: 'order-item__reason' }, o.status_reason));
  if (o.status === 'Received') {
    li.append(h('div', {}, h('button', {
      class: 'btn btn--ghost btn--sm',
      type: 'button',
      onclick: (async (ev: Event) => {
        const btn = ev.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        try {
          upsert(await cancelOrder(o.id));
          toast('Order cancelled.');
        } catch (err) {
          toast(friendlyError(err), 'error');
          refreshOrders();
        } finally {
          btn.disabled = false;
        }
      }) as EventListener,
    }, 'Cancel order')));
  }
  return li;
}

function render() {
  const open = orders.filter(o => OPEN_STATUSES.includes(o.status)).length;
  for (const badge of $$('[data-orders-count]')) {
    badge.textContent = String(open);
    badge.hidden = open === 0;
  }
  const signedIn = canOrder(getSession()?.role);
  for (const btn of $$('[data-open-orders]')) btn.hidden = !signedIn;

  for (const host of $$('[data-orders-list]')) {
    let content: Node;
    if (!signedIn) {
      content = stateBlock('empty', 'Sign in to see your orders', 'Orders are tied to this phone and your sign-in.', { label: 'Sign in', onClick: () => openSignIn() });
    } else if (!loaded) {
      content = stateBlock('loading', 'Loading your orders...');
    } else if (loadError && !orders.length) {
      content = stateBlock('error', 'Could not load your orders', friendlyError(loadError), { label: 'Try again', onClick: () => refreshOrders() });
    } else if (!orders.length) {
      content = stateBlock('empty', 'No orders yet', 'Pick something from tonight\'s menu and it will show up here.');
    } else {
      content = h('ul', { class: 'order-list' }, ...orders.map(orderItem));
    }
    host.replaceChildren(content);
  }
}

export function openOrdersDrawer() {
  const d = $<HTMLDialogElement>('#orders-drawer')!;
  openDialog(d);
  if (!loaded) refreshOrders();
  startPolling();
}

export function setupOrders() {
  setupOrderDialog();
  const drawer = $<HTMLDialogElement>('#orders-drawer');
  if (drawer) setupDialog(drawer);
  for (const btn of $$('[data-open-orders]')) btn.addEventListener('click', openOrdersDrawer);
  onSessionChange(s => {
    orders = [];
    lastStatus.clear();
    loaded = !canOrder(s?.role);
    render();
    if (canOrder(s?.role)) refreshOrders().then(() => hasOpen() && startPolling());
  });
  render();
  if (canOrder(getSession()?.role)) {
    refreshOrders().then(() => {
      if (hasOpen() || isListVisible()) startPolling();
    });
    if ('Notification' in window && Notification.permission === 'granted') registerServiceWorker();
  }
}
