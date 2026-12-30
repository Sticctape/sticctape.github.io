// My tab (/orders/): what is on the way right now, every night before, and the tab's settings.
import { ApiError, friendlyError, getCocktail, getMenu } from '../lib/api';
import { barState, onBar } from '../lib/bar';
import { cartItems } from '../lib/cart';
import { addToRound, startCustom } from '../lib/cart-ui';
import { $, $$, h, stateBlock, toast } from '../lib/dom';
import { cancelItem, getTabKey, rateItem, replyToItem, updateMyTab } from '../lib/pos-api';
import { isEightySixed, takesOffMenu } from '../lib/off-menu';
import { keepOffered, optionLines } from '../lib/options';
import { clockTime, customSummary, itemName, nightLabel, statusPill, stepper, tabCode } from '../lib/pos-ui';
import { OPEN_ITEM_STATUSES, type Item, type Round } from '../lib/pos-types';
import { enablePush, pushConfigured, pushEnabled, pushSupport } from '../lib/push';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { forgetTabHere } from '../lib/signout';
import { forgetGuestCancel, keepPolling, noteGuestCancel, onTab, patchItem as patchTabItem, refreshTab, setTab, tabMissing, tabState, type TabState } from '../lib/tab';
import { openTabDialog } from '../lib/tab-dialog';
import type { Cocktail, Menu } from '../lib/types';

const gate = $('[data-tab-gate]')!;
const main = $('[data-tab-main]')!;
const head = $('[data-tab-head]')!;
const nowHost = $('[data-now]')!;
const historyHost = $('[data-history]')!;
const settingsHost = $('[data-settings]')!;

let menu: Menu | null = null;
/** Unsent reply drafts, so a poll that re-renders an item does not eat what the guest is typing. */
const drafts = new Map<string, string>();
const busyItems = new Set<string>();

// ---------------------------------------------------------------- tabs (segmented control)

type Panel = 'now' | 'history' | 'settings';
function selectPanel(p: Panel, focus = false) {
  for (const b of $$<HTMLButtonElement>('[data-tab-btn]')) {
    const on = b.dataset.tabBtn === p;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  for (const s of $$('[data-panel]')) s.hidden = s.dataset.panel !== p;
  if (location.hash !== `#${p}`) history.replaceState(null, '', p === 'now' ? location.pathname : `#${p}`);
}
function setupPanels() {
  const btns = $$<HTMLButtonElement>('[data-tab-btn]');
  for (const b of btns) {
    b.addEventListener('click', () => selectPanel(b.dataset.tabBtn as Panel));
    b.addEventListener('keydown', e => {
      const i = btns.indexOf(b);
      const next = e.key === 'ArrowRight' ? btns[(i + 1) % btns.length] : e.key === 'ArrowLeft' ? btns[(i - 1 + btns.length) % btns.length] : e.key === 'Home' ? btns[0] : e.key === 'End' ? btns.at(-1) : null;
      if (next) {
        e.preventDefault();
        selectPanel(next.dataset.tabBtn as Panel, true);
      }
    });
  }
  const want = location.hash.slice(1);
  selectPanel(want === 'history' || want === 'settings' ? want : 'now');
}

// ---------------------------------------------------------------- gate

function renderGate(s: TabState) {
  const signedIn = canOrder(getSession()?.role);
  const key = getTabKey();
  let block: Node | null = null;
  if (!signedIn) {
    const name = s.tab?.name;
    block = stateBlock('empty', name ? `Welcome back, ${name}` : 'Sign in to see your tab',
      'Scan the card at the bar, or sign in with the guest password. Your tab and history come right back.',
      { label: 'Sign in', onClick: () => openSignIn() });
  } else if (s.problem === 'banned') {
    block = stateBlock('error', 'This tab has been closed', 'The bar closed this tab. Talk to the bartender if that is a mistake.');
  } else if (!key) {
    const box = stateBlock('empty', s.problem === 'missing' ? 'We could not find your tab on this phone' : 'No tab on this phone yet',
      'Your tab opens with your first order. Had one on another phone? Open it here with its code and PIN.');
    box.append(h('div', { class: 'state__actions' },
      h('a', { class: 'btn btn--primary', href: '/menu/' }, 'Order a drink'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: (() => openTabDialog({ mode: 'recover' })) as EventListener }, 'Open an existing tab'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: (() => openTabDialog({ mode: 'create', lede: 'Start a tab now. Your drinks, history and receipt live on it.' })) as EventListener }, 'Start a tab')));
    block = box;
  } else if (!s.mine && !s.loaded) {
    block = stateBlock('loading', 'Opening your tab...');
  } else if (!s.mine && s.error) {
    block = stateBlock('error', 'Could not load your tab', friendlyError(s.error), { label: 'Try again', onClick: () => void refreshTab() });
  } else if (!s.mine) {
    block = stateBlock('loading', 'Opening your tab...');
  }
  gate.replaceChildren(block ?? '');
  gate.hidden = !block;
  main.hidden = !!block;
  const t = s.mine?.tab ?? s.tab;
  head.hidden = !t || !signedIn || !key;
  if (!t || head.hidden) head.replaceChildren();
  else {
    head.replaceChildren(
      h('span', { class: 'tab-head__name' }, t.name),
      h('span', { class: 'tab-code' }, tabCode(t.code)),
      t.drinks_tonight ? h('span', { class: 'muted' }, `${t.drinks_tonight} tonight`) : '',
    );
  }
}

// ---------------------------------------------------------------- Now

function nowNotice() {
  const bar = barState();
  const host = $('[data-now-notice]')!;
  if (bar && !bar.open) host.replaceChildren(h('p', { class: 'notice' }, 'The bar is closed right now. Your history is below in History.'));
  else if (bar?.paused) host.replaceChildren(h('p', { class: 'notice notice--warn' }, h('strong', {}, 'Orders are paused. '), bar.pause_message || 'Drinks already sent are still coming.'));
  else host.replaceChildren();
}

async function renderPush() {
  const host = $('[data-push]')!;
  const support = pushSupport();
  if (support === 'unsupported') return host.replaceChildren();
  // The API answers 503 on /push/key when alerts are not set up: offer nothing rather than a button that fails.
  if (!(await pushConfigured())) return host.replaceChildren();
  if (support === 'ios-home-screen') {
    return host.replaceChildren(h('p', { class: 'notice push-cta' },
      h('span', {}, 'Keep this page open: it chimes when your drink is ready. For a buzz with the page closed, set a PIN under Tab Options, add this site to your Home Screen, then sign in there and open your tab with its code and PIN.')));
  }
  if (support === 'denied') return host.replaceChildren();
  if (await pushEnabled()) return host.replaceChildren(h('p', { class: 'push-on' }, 'Alerts are on for this phone.'));
  const btn = h('button', { class: 'btn btn--sm', type: 'button' }, 'Turn on alerts');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const r = await enablePush();
    toast(r.message, r.ok ? 'success' : 'info');
    void renderPush();
  });
  host.replaceChildren(h('div', { class: 'notice push-cta' }, h('span', {}, 'Get a buzz on this phone when your drink is ready, even with this page closed.'), btn));
}

function messageThread(i: Item) {
  if (!i.messages.length) return null;
  return h('ol', { class: 'thread', 'aria-label': 'Messages with the bartender' }, ...i.messages.map(m =>
    h('li', { class: `thread__msg thread__msg--${m.from}` },
      h('span', { class: 'thread__who' }, m.from === 'bar' ? 'Bartender' : 'You'),
      h('span', { class: 'thread__body' }, m.body),
      h('time', { class: 'thread__at', datetime: m.at }, clockTime(m.at)))));
}

function replyForm(i: Item) {
  const id = `reply-${i.id}`;
  const ta = h('textarea', { class: 'textarea textarea--sm', id, maxlength: 200, rows: 2, placeholder: 'Tequila is great, thanks!', required: true });
  ta.value = drafts.get(i.id) ?? '';
  const count = h('span', { class: 'hint' }, `${ta.value.length} / 200`);
  ta.addEventListener('input', () => {
    drafts.set(i.id, ta.value);
    count.textContent = `${ta.value.length} / 200`;
  });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const send = h('button', { class: 'btn btn--primary btn--sm', type: 'submit' }, 'Send answer');
  const form = h('form', { class: 'reply', novalidate: true },
    h('label', { for: id }, 'Your answer'), ta, h('div', { class: 'reply__row' }, count, send), err);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const msg = ta.value.trim();
    if (!msg) {
      err.textContent = 'Type an answer first.';
      return ta.focus();
    }
    send.disabled = true;
    send.textContent = 'Sending...';
    busyItems.add(i.id);
    let sentOk = false;
    try {
      const item = await replyToItem(i.id, msg.slice(0, 200));
      drafts.delete(i.id);
      busyItems.delete(i.id);
      sentOk = true;
      patchTabItem(item);
      toast('Answer sent. Your drink is back in the queue.', 'success');
    } catch (x) {
      err.textContent = x instanceof ApiError && x.code === 'bad_transition'
        ? 'The bartender already moved on with this one.'
        : x instanceof ApiError && x.code === 'tab_required' ? (tabMissing(), 'Your tab is not on this phone any more.') : friendlyError(x);
      void refreshTab();
    } finally {
      busyItems.delete(i.id);
      send.disabled = false;
      send.textContent = 'Send answer';
      // Polls skip an item while it is busy, and the answer may equal what a poll already brought: redraw it from
      // the latest data now, so a reply form that no longer applies never lingers.
      rerenderItem(i.id, sentOk);
    }
  });
  return form;
}

function cancelButton(i: Item) {
  const btn = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, 'Cancel');
  let armed = false;
  let t: number | undefined;
  btn.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      btn.textContent = 'Tap again to cancel';
      btn.classList.add('btn--danger');
      t = window.setTimeout(() => {
        armed = false;
        btn.textContent = 'Cancel';
        btn.classList.remove('btn--danger');
      }, 4000);
      return;
    }
    clearTimeout(t);
    btn.disabled = true;
    busyItems.add(i.id);
    noteGuestCancel(i.id);
    try {
      const item = await cancelItem(i.id);
      busyItems.delete(i.id);
      patchTabItem(item);
      toast(`${itemName(i)} cancelled.`);
    } catch (x) {
      // Refused for sure (e.g. already being made): a later cancel is the bar's. A lost answer may still have worked.
      if (x instanceof ApiError && x.kind !== 'network' && x.kind !== 'server') forgetGuestCancel(i.id);
      toast(x instanceof ApiError && x.code === 'in_progress' ? 'Too late - the bartender is already making it.' : friendlyError(x), 'error');
      void refreshTab();
    } finally {
      busyItems.delete(i.id);
      btn.disabled = false;
      rerenderItem(i.id);
    }
  });
  return btn;
}

function itemDetails(i: Item) {
  return [
    i.options ? h('p', { class: 'tab-item__sub' }, optionLines(i.options).join(', ')) : null,
    i.type === 'custom' && i.custom ? h('p', { class: 'tab-item__sub' }, i.made_name ? `Custom request: ${customSummary(i.custom)}` : customSummary(i.custom)) : null,
    i.type === 'custom' && i.custom?.description ? h('p', { class: 'tab-item__note' }, `"${i.custom.description}"`) : null,
    i.type === 'custom' && i.custom?.avoid ? h('p', { class: 'tab-item__avoid' }, `Avoid: ${i.custom.avoid}`) : null,
    i.type === 'menu' && i.made_name && i.made_name !== i.cocktail_name ? h('p', { class: 'tab-item__sub' }, `You asked for ${i.cocktail_name}`) : null,
    i.notes ? h('p', { class: 'tab-item__note' }, `"${i.notes}"`) : null,
  ];
}

function openItem(i: Item) {
  const open = OPEN_ITEM_STATUSES.includes(i.status);
  const li = h('li', { class: `tab-item tab-item--${i.status.replace('_', '-')}`, 'data-item': i.id },
    h('div', { class: 'tab-item__top' },
      h('div', {},
        h('p', { class: 'tab-item__name' }, itemName(i)),
        i.for_name ? h('p', { class: 'tab-item__for' }, `For ${i.for_name}`) : null),
      statusPill(i.status)),
    ...itemDetails(i),
    open ? stepper(i) : null,
  );
  if (i.status === 'ready') li.append(h('p', { class: 'tab-item__callout' }, 'Ready - come grab it at the bar.'));
  if (i.status === 'needs_reply') li.append(h('p', { class: 'tab-item__callout tab-item__callout--question' }, 'The bartender has a question'));
  li.append(messageThread(i) ?? '');
  if (i.status === 'needs_reply') li.append(replyForm(i));
  if ((i.status === 'declined' || i.status === 'cancelled') && i.status_reason && !/guest/i.test(i.status_reason)) {
    li.append(h('p', { class: 'tab-item__reason' }, i.status_reason));
  }
  if (i.status === 'received' || i.status === 'needs_reply') li.append(h('div', { class: 'tab-item__actions' }, cancelButton(i)));
  return li;
}

/** Redraw one open item from the latest tab data (always with `force`, else only if it changed meanwhile). */
function rerenderItem(id: string, force = false) {
  const el = [...nowHost.querySelectorAll<HTMLElement>('[data-item]')].find(x => x.dataset.item === id);
  const i = (tabState().mine?.open ?? []).flatMap(r => r.items).find(x => x.id === id);
  if (!el || !i || (!force && el.dataset.sig === itemSig(i))) return;
  const hadFocus = el.contains(document.activeElement);
  const fresh = openItem(i);
  fresh.dataset.sig = itemSig(i);
  el.replaceWith(fresh);
  if (hadFocus) {
    // Keep keyboard and screen-reader users on the drink they were answering.
    fresh.tabIndex = -1;
    fresh.focus();
  }
}

const itemSig = (i: Item) => `${i.status}|${i.version}|${i.messages.length}|${i.made_name ?? ''}|${i.status_reason ?? ''}|${i.rating}`;
let nowSig = '';

function renderNow(s: TabState) {
  const rounds = s.mine?.open ?? [];
  const count = rounds.flatMap(r => r.items).filter(i => OPEN_ITEM_STATUSES.includes(i.status)).length;
  const badge = $('[data-now-count]');
  if (badge) {
    badge.textContent = String(count);
    badge.hidden = !count;
  }
  // With nothing on the way the block talks about the bar, so it changes when the bar opens or closes.
  const sig = rounds.length ? rounds.map(r => `${r.id}:${r.items.map(itemSig).join(',')}`).join(';') : `none ${barState()?.open ?? '?'}`;
  if (sig === nowSig && nowHost.childElementCount) return;
  const structure = (x: string) => x.split(';').map(r => r.split(':')[0] + r.split(':')[1]?.split(',').length).join();
  const sameShape = rounds.length && nowSig && structure(sig) === structure(nowSig);
  nowSig = sig;
  if (!rounds.length) {
    const bar = barState();
    nowHost.replaceChildren(stateBlock('empty', 'Nothing on the way', bar && !bar.open ? 'The bar is closed. See you next time.' : 'Pick something from tonight\'s menu, or ask for something custom.'),
      bar?.open ? h('div', { class: 'now-actions' },
        h('a', { class: 'btn btn--primary', href: '/menu/' }, 'See tonight\'s menu'),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: (() => startCustom()) as EventListener }, 'Custom request')) : '');
    return;
  }
  if (sameShape) {
    // Same rounds and items: swap only the items that changed, so focus and typing elsewhere survive.
    for (const r of rounds) for (const i of r.items) {
      const el = nowHost.querySelector<HTMLElement>(`[data-item="${i.id}"]`);
      if (el && el.dataset.sig !== itemSig(i) && !busyItems.has(i.id)) {
        const fresh = openItem(i);
        fresh.dataset.sig = itemSig(i);
        el.replaceWith(fresh);
      }
    }
    return;
  }
  nowHost.replaceChildren(h('ol', { class: 'round-list' }, ...rounds.map(roundCard)));
}

function roundCard(r: Round) {
  const n = r.items.length;
  return h('li', { class: 'round' },
    h('p', { class: 'round__head' }, h('span', {}, `Round sent ${clockTime(r.created_at)}`), h('span', { class: 'muted' }, `${n} drink${n === 1 ? '' : 's'}`)),
    h('ul', { class: 'tab-items' }, ...r.items.map(i => {
      const el = openItem(i);
      el.dataset.sig = itemSig(i);
      return el;
    })));
}

// ---------------------------------------------------------------- History

/** The drink on tonight's menu, when it can be ordered right now. */
function onTonightsMenu(slug: string | null) {
  if (!slug || !menu) return null;
  const bar = barState();
  if (!bar?.open) return null;
  const item = menu.categories.flatMap(c => c.items).find(x => x.slug === slug);
  if (!item?.cocktail) return null;
  return (bar.eighty_six ? bar.eighty_six.includes(slug) : item.eighty_six) ? null : item;
}

const checking = new Set<string>(); // drinks "Order again" is asking about, because the list can be redrawn meanwhile
const againBtn = (id: string) => {
  const busy = checking.has(id); // a slow homelab can take a while
  // aria-disabled, because a button that is really disabled loses the keyboard's place.
  return h('button', { class: 'btn btn--sm', type: 'button', 'data-again': id, 'aria-disabled': String(busy) }, busy ? 'Checking...' : 'Order again');
};
/** "Order again" for a drink that isn't on tonight's menu. Whether we can make it is only asked on the tap. */
async function againOffMenu(id: string, slug: string, name: string, extra: { for_name: string; notes: string }) {
  const redraw = () => {
    const b = $<HTMLButtonElement>(`[data-again="${CSS.escape(id)}"]`, historyHost);
    if (!b) return;
    b.setAttribute('aria-disabled', String(checking.has(id)));
    b.textContent = checking.has(id) ? 'Checking...' : 'Order again';
  };
  if (checking.has(id)) return;
  checking.add(id);
  redraw();
  let c: Cocktail | null = null;
  let gone = false;
  try {
    c = await getCocktail(slug);
  } catch (err) {
    gone = err instanceof ApiError && err.kind === 'not_found'; // on any other trouble the bar has the last word when it is sent
  }
  checking.delete(id);
  redraw();
  if (gone || c?.in_stock === false) return toast(`We can't make a ${name} right now. Try something else.`, 'error');
  addToRound({ slug, name: c?.name ?? name, image: c?.thumb || c?.image }, extra);
}

function thumbs(i: Item) {
  const make = (value: 1 | -1, label: string, path: string) => {
    const on = i.rating === value;
    const b = h('button', { class: `thumb${on ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(on), 'aria-label': `${label}: ${itemName(i)}` });
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('viewBox', '0 0 24 24');
    svgEl.setAttribute('aria-hidden', 'true');
    svgEl.setAttribute('fill', 'none');
    svgEl.setAttribute('stroke', 'currentColor');
    svgEl.setAttribute('stroke-width', '1.7');
    svgEl.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', path);
    svgEl.append(p);
    b.append(svgEl);
    b.addEventListener('click', async () => {
      const next = (i.rating === value ? 0 : value) as -1 | 0 | 1;
      const before = i.rating;
      patchTabItem({ ...i, rating: next });
      try {
        patchTabItem(await rateItem(i.id, next));
      } catch (x) {
        patchTabItem({ ...i, rating: before });
        toast(friendlyError(x), 'error');
      }
    });
    return b;
  };
  return h('div', { class: 'thumbs', role: 'group', 'aria-label': 'How was it?' },
    make(1, 'Loved it', 'M7 11v9H4v-9h3Zm0 0 4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7'),
    make(-1, 'Not for me', 'M7 13V4H4v9h3Zm0 0 4 7a2 2 0 0 0 3-2l-1-4h5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7'));
}

function historyItem(i: Item) {
  const done = i.status === 'completed';
  const slug = i.made_slug || i.cocktail_slug;
  // What to avoid and "no alcohol" are only on the request. "Order again" would order the drink without them, so that one is "Request again".
  const again = done && !i.custom?.avoid && !i.custom?.no_alcohol ? onTonightsMenu(slug) : null;
  const bar = barState();
  const offMenu = done && !again && i.type === 'menu' && !!menu && !!slug && takesOffMenu(bar) && !isEightySixed(bar, slug);
  const name = i.made_slug ? (i.made_name ?? i.cocktail_name) : i.cocktail_name;
  const said = { for_name: i.for_name ?? '', notes: i.notes ?? '' }; // a note can be about an allergy
  const li = h('li', { class: `hist-item${done ? '' : ' is-muted'}` },
    h('div', { class: 'hist-item__main' },
      h('p', { class: 'hist-item__name' }, itemName(i), i.for_name ? h('span', { class: 'muted' }, ` for ${i.for_name}`) : null),
      i.options ? h('p', { class: 'hist-item__sub' }, optionLines(i.options).join(', ')) : null,
      i.type === 'custom' && i.custom ? h('p', { class: 'hist-item__sub' }, i.made_name ? `What the bartender made for your request: ${customSummary(i.custom)}` : customSummary(i.custom)) : null,
      !done ? h('p', { class: 'hist-item__sub' }, `${i.status === 'declined' ? 'Declined' : 'Cancelled'}${i.status_reason && !/guest/i.test(i.status_reason) ? ` - ${i.status_reason}` : ''}`) : null,
      done && i.status_reason === 'auto' ? h('p', { class: 'hist-item__sub' }, 'Marked enjoyed after 30 minutes at the bar') : null,
    ),
  );
  if (done) {
    const actions = h('div', { class: 'hist-item__actions' }, thumbs(i));
    if (again && slug) {
      actions.append(h('button', {
        class: 'btn btn--sm', type: 'button',
        onclick: (() => addToRound({ slug, name }, {
          ...said, options: i.made_slug && i.made_slug !== i.cocktail_slug ? null : keepOffered(i.options ?? null, again.options),
        })) as EventListener,
      }, 'Order again'));
    } else if (offMenu) {
      const btn = againBtn(i.id);
      btn.addEventListener('click', () => void againOffMenu(i.id, slug, name, said));
      actions.append(btn);
    } else if (i.type === 'custom' && i.custom && barState()?.open) {
      const spec = { ...i.custom, description: `Again please: ${i.made_name || customSummary(i.custom)}. ${i.custom.description}`.trim().slice(0, 280) };
      actions.append(h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: (() => startCustom(spec, said)) as EventListener }, 'Request again'));
    }
    li.append(actions);
  }
  return li;
}

let historySig = '';
function renderHistory(s: TabState) {
  const nights = s.mine?.history ?? [];
  const sig = `${JSON.stringify(nights.map(n => [n.night_id, n.rounds.map(r => r.items.map(itemSig))]))}|${barState()?.open}|${(barState()?.eighty_six ?? []).join()}|${!!menu}|${!!barState()?.off_menu}`;
  if (sig === historySig) return;
  const hadFocus = historyHost.contains(document.activeElement) ? (document.activeElement as HTMLElement).getAttribute('aria-label') : null;
  historySig = sig;
  if (!nights.length) {
    historyHost.replaceChildren(stateBlock('empty', 'No history yet', 'Drinks you have enjoyed show up here, night by night.'));
    return;
  }
  historyHost.replaceChildren(
    h('p', { class: 'hist-receipt' }, h('a', { class: 'btn btn--sm btn--ghost', href: '/tab/receipt/?night=all' }, 'All-time receipt')),
    ...nights.map(n => {
      const items = n.rounds.flatMap(r => r.items).filter(i => !OPEN_ITEM_STATUSES.includes(i.status));
      const enjoyed = items.filter(i => i.status === 'completed').length;
      return h('section', { class: 'night', 'aria-label': nightLabel(n.opened_at) },
        h('div', { class: 'night__head' },
          h('h2', { class: 'night__title' }, nightLabel(n.opened_at)),
          h('span', { class: 'muted' }, `${enjoyed} enjoyed`),
          enjoyed ? h('a', { class: 'night__receipt', href: `/tab/receipt/?night=${encodeURIComponent(n.night_id)}` }, 'Receipt') : null),
        h('ul', { class: 'hist-list' }, ...items.map(historyItem)));
    }));
  if (hadFocus) $<HTMLElement>(`[aria-label="${CSS.escape(hadFocus)}"]`, historyHost)?.focus();
}

// ---------------------------------------------------------------- Settings

let settingsFor = '';
function renderSettings(s: TabState) {
  const t = s.mine?.tab ?? s.tab;
  if (!t) return settingsHost.replaceChildren();
  const sig = `${t.id}|${t.name}|${t.has_pin}|${barState()?.night_id ?? ''}`;
  if (sig === settingsFor && settingsHost.childElementCount) return;
  settingsFor = sig;

  const card = (title: string, ...kids: (Node | null)[]) => h('section', { class: 'settings-card' }, h('h2', { class: 'settings-card__title' }, title), ...kids);

  // Code
  const copy = h('button', { class: 'btn btn--sm btn--ghost', type: 'button' }, 'Copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(tabCode(t.code));
      toast('Tab code copied.', 'success');
    } catch {
      toast(`Your tab code is ${tabCode(t.code)}.`);
    }
  });
  const codeCard = card('Your tab code',
    h('div', { class: 'code-row' }, h('span', { class: 'tab-code tab-code--big' }, tabCode(t.code)), copy),
    h('p', { class: 'muted' }, t.has_pin
      ? 'To open this tab on another phone, tap "Open an existing tab" there and enter this code and your PIN.'
      : 'Set a PIN below so you can open this tab on another phone. Without one it lives on this phone only.'));

  // Name
  const nameInput = h('input', { class: 'input', id: 'set-name', type: 'text', maxlength: 40, autocomplete: 'given-name', value: t.name, required: true });
  const nameErr = h('p', { class: 'form-error', role: 'alert' });
  const nameForm = h('form', { class: 'settings-form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'set-name' }, 'Name on your tab'), nameInput),
    nameErr, h('button', { class: 'btn btn--sm', type: 'submit' }, 'Save name'));
  nameForm.addEventListener('submit', async e => {
    e.preventDefault();
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    if (!name) {
      nameErr.textContent = 'Your name cannot be empty.';
      return nameInput.focus();
    }
    try {
      setTab(await updateMyTab({ name }));
      nameErr.textContent = '';
      toast('Name updated. New drinks show the new name.', 'success');
      void refreshTab();
    } catch (x) {
      nameErr.textContent = friendlyError(x);
    }
  });

  // PIN
  const pinInput = h('input', { class: 'input input--pin', id: 'set-pin', type: 'password', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', pattern: '[0-9]{4}' });
  pinInput.addEventListener('input', () => { pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 4); });
  const pinErr = h('p', { class: 'form-error', role: 'alert' });
  const pinForm = h('form', { class: 'settings-form', novalidate: true },
    h('p', { class: 'muted' }, t.has_pin ? 'This tab has a PIN.' : 'No PIN yet.'),
    h('div', { class: 'field' }, h('label', { for: 'set-pin' }, t.has_pin ? 'New 4 digit PIN' : '4 digit PIN'), pinInput),
    pinErr,
    h('div', { class: 'settings-form__row' },
      h('button', { class: 'btn btn--sm', type: 'submit' }, t.has_pin ? 'Change PIN' : 'Set PIN'),
      t.has_pin ? h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'data-clear-pin': true }, 'Remove PIN') : null));
  pinForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput.value)) {
      pinErr.textContent = 'A PIN is exactly 4 digits.';
      return pinInput.focus();
    }
    try {
      setTab(await updateMyTab({ pin: pinInput.value }));
      toast('PIN saved. Use it with your tab code on another phone.', 'success');
      void refreshTab();
    } catch (x) {
      pinErr.textContent = friendlyError(x);
    }
  });
  $('[data-clear-pin]', pinForm)?.addEventListener('click', async () => {
    try {
      setTab(await updateMyTab({ pin: null }));
      toast('PIN removed. This tab now lives on this phone only.');
      void refreshTab();
    } catch (x) {
      pinErr.textContent = friendlyError(x);
    }
  });

  // Receipts
  const nightId = barState()?.open ? barState()?.night_id : null;
  const receipts = card('Receipts',
    h('p', { class: 'muted' }, 'A souvenir of every drink. Nothing to pay - it is on the house.'),
    h('div', { class: 'settings-form__row' },
      nightId ? h('a', { class: 'btn btn--sm', href: `/tab/receipt/?night=${encodeURIComponent(nightId)}` }, 'Tonight') : null,
      h('a', { class: 'btn btn--sm', href: '/tab/receipt/?night=all' }, 'All time')));

  // Device
  const forget = h('button', { class: 'btn btn--sm btn--danger', type: 'button' }, 'Forget this phone');
  let armed = false;
  forget.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      forget.textContent = t.has_pin ? 'Tap again to forget this phone' : 'No PIN - this tab will be gone. Tap again';
      window.setTimeout(() => { armed = false; forget.textContent = 'Forget this phone'; }, 5000);
      return;
    }
    forget.disabled = true;
    const unsent = cartItems().length > 0;
    await forgetTabHere();
    void renderPush();
    toast(`This phone has forgotten your tab${unsent ? ' and the round you had not sent' : ''}.`);
    renderAll(tabState());
  });
  const device = card('This phone',
    h('p', { class: 'muted' }, 'Sharing this phone, or done for the night? Forget it here. Your tab stays on the bar\'s side.'),
    h('div', { class: 'settings-form__row' },
      forget,
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: (() => openTabDialog({ mode: 'recover' })) as EventListener }, 'Switch to another tab')));

  settingsHost.replaceChildren(codeCard, card('Name', nameForm), card('PIN', pinForm), receipts, device);
}

// ---------------------------------------------------------------- wiring

function renderAll(s: TabState) {
  renderGate(s);
  if (main.hidden) {
    nowSig = '';
    historySig = '';
    settingsFor = '';
    // Not just out of sight: the phone may go to the next guest.
    for (const box of [nowHost, historyHost, settingsHost, $('[data-now-count]')!]) box.replaceChildren();
    return;
  }
  nowNotice();
  renderNow(s);
  renderHistory(s);
  renderSettings(s);
}

setupPanels();
keepPolling(true);
onTab(s => renderAll(s));
onBar(() => {
  if (!main.hidden) renderAll(tabState());
});
onSessionChange(() => renderAll(tabState()));
void renderPush();
getMenu().then(m => {
  menu = m;
  historySig = '';
  if (!main.hidden) renderHistory(tabState());
}).catch(() => { /* no "Order again" without the menu */ });
// Fresh data straight away when the page opens.
if (getTabKey()) void refreshTab();
