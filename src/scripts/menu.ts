import { site } from '../content/site';
import { friendlyError, getMenu } from '../lib/api';
import { onBar } from '../lib/bar';
import { cocktailCard, plainMenuCard } from '../lib/cards';
import { $, h, skeletonCards, stateBlock } from '../lib/dom';
import { startOrder } from '../lib/orders';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Bar, Menu } from '../lib/types';

const host = $('[data-menu]')!;
const chips = $('[data-menu-chips]')!;
const banner = $('[data-menu-banner]')!;

let menu: Menu | null = null;
let bar: Bar | null = null;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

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
  } else {
    banner.hidden = true;
  }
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
            description: item.description ?? item.cocktail.description,
            onOrder: d => startOrder({ ...d, image: item.cocktail?.thumb || item.cocktail?.image }),
          })
          : plainMenuCard(item.name, item.description),
      )),
    )));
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

onBar(b => {
  const changed = !bar || !b || bar.open !== b.open;
  bar = b;
  if (changed) render();
});
onSessionChange(() => load());
load();
