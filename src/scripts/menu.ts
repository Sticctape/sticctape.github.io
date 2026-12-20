import { site } from '../content/site';
import { friendlyError, getMenu } from '../lib/api';
import { onBar, refreshBar } from '../lib/bar';
import { cartItems, onCart } from '../lib/cart';
import { addToRound, startCustom } from '../lib/cart-ui';
import { cocktailCard, plainMenuCard, updateInRound } from '../lib/cards';
import { $, h, skeletonCards, stateBlock } from '../lib/dom';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Bar, Menu } from '../lib/types';

const host = $('[data-menu]')!;
const chips = $('[data-menu-chips]')!;
const banner = $('[data-menu-banner]')!;

let menu: Menu | null = null;
let bar: Bar | null = null;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

function counts() {
  const m = new Map<string, number>();
  for (const i of cartItems()) if (i.type === 'menu') m.set(i.slug, (m.get(i.slug) ?? 0) + 1);
  return m;
}

function renderBanner() {
  const role = getSession()?.role;
  banner.hidden = false;
  if (bar && !bar.open) {
    banner.replaceChildren(h('div', { class: 'notice notice--warn' }, h('strong', {}, 'Closed. '), site.menu.closedNote));
  } else if (bar?.open && !canOrder(role)) {
    banner.replaceChildren(h('div', { class: 'notice' },
      h('span', {}, 'The bar is open. Sign in with the password from the card at the bar to order.'),
      h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in to order'),
    ));
  } else if (bar?.open && bar.paused) {
    banner.replaceChildren(h('div', { class: 'notice notice--warn', role: 'status' },
      h('strong', {}, 'Orders are paused. '),
      bar.pause_message || 'The bartender is catching up. Build your round and send it in a few minutes.'));
  } else {
    banner.hidden = true;
  }
}

/** Off-menu request card, shown to people who can order while the bar is open. */
function customCard() {
  return h('article', { class: 'card card--custom' },
    h('div', { class: 'card__body' },
      h('p', { class: 'eyebrow' }, 'Off the menu'),
      h('h3', { class: 'card__title' }, 'Something custom'),
      h('p', { class: 'card__desc' }, 'Pick a spirit and a vibe, or let the bartender surprise you. Alcohol-free works too.'),
    ),
    h('div', { class: 'card__actions' },
      h('button', { class: 'btn btn--sm', type: 'button', onclick: (() => startCustom()) as EventListener }, 'Request a custom drink')),
  );
}

function render() {
  renderBanner();
  if (!menu) return;
  const cats = menu.categories.filter(c => c.items.length);
  if (!cats.length) {
    chips.hidden = true;
    host.replaceChildren(stateBlock('empty', 'Nothing on the menu yet', site.menu.empty));
    return;
  }
  const orderable = !!bar?.open && canOrder(getSession()?.role);
  const out = new Set(bar?.eighty_six ?? []);
  const inRound = counts();
  chips.hidden = cats.length < 2;
  chips.replaceChildren(h('ul', {}, ...cats.map(c => h('li', {}, h('a', { class: 'chip', href: `#${slugify(c.name)}` }, c.name)))));
  let n = 0;
  host.replaceChildren(...cats.map(cat =>
    h('section', { class: 'menu-section', id: slugify(cat.name), 'aria-labelledby': `${slugify(cat.name)}-t` },
      h('h2', { class: 'menu-section__title', id: `${slugify(cat.name)}-t` }, cat.name),
      h('div', { class: 'grid grid--menu' }, ...cat.items.map(item =>
        item.cocktail
          ? cocktailCard(item.cocktail, {
            eager: n++ < 2,
            orderable,
            // /bar is polled, /menu is not: once /bar has a list it wins (so an un-86 shows up too).
            out: bar?.eighty_six ? out.has(item.cocktail.slug) : !!item.eighty_six,
            inRound: inRound.get(item.cocktail.slug) ?? 0,
            description: item.description ?? item.cocktail.description,
            onOrder: d => addToRound({ ...d, image: item.cocktail?.thumb || item.cocktail?.image }),
          })
          : plainMenuCard(item.name, item.description),
      )),
    )));
  if (orderable) {
    host.append(h('section', { class: 'menu-section', 'aria-label': 'Custom request' }, h('div', { class: 'grid grid--menu' }, customCard())));
  }
}

async function load() {
  host.setAttribute('aria-busy', 'true');
  host.replaceChildren(h('div', { class: 'grid grid--menu' }, skeletonCards(6)));
  try {
    menu = await getMenu();
    render();
  } catch (err) {
    chips.hidden = true;
    host.replaceChildren(stateBlock('error', 'Could not load tonight\'s menu', friendlyError(err), { label: 'Try again', onClick: load }));
  } finally {
    host.setAttribute('aria-busy', 'false');
  }
}

// Re-render only when something that changes the cards changed (open, paused, the 86 list).
const barKey = (b: Bar | null) => (b ? `${b.open}|${b.paused ? 1 : 0}|${b.pause_message ?? ''}|${(b.eighty_six ?? []).join(',')}` : '');
onBar(b => {
  const changed = barKey(bar) !== barKey(b);
  bar = b;
  if (changed) render();
});
onCart(() => updateInRound(counts(), host));
onSessionChange(() => load());
// Tonight's 86 list and pause change during the night: check more often than the header does.
window.setInterval(() => {
  if (document.visibilityState === 'visible') void refreshBar();
}, 20000);
load();
