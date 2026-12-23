import { getMenu, friendlyError } from '../lib/api';
import { onBar } from '../lib/bar';
import { site } from '../content/site';
import { cocktailCard, plainMenuCard } from '../lib/cards';
import { $, skeletonCards, stateBlock } from '../lib/dom';
import { barState } from '../lib/bar';
import { addToRound } from '../lib/cart-ui';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import type { Menu } from '../lib/types';

const status = $('[data-live-status]');
const statusText = $('[data-live-text]');
onBar((bar, err) => {
  if (!status || !statusText) return;
  status.classList.remove('is-open', 'is-closed', 'is-unknown');
  if (!bar) {
    status.classList.add('is-unknown');
    statusText.textContent = err ? 'Bar status unavailable right now' : 'Checking the bar...';
    return;
  }
  status.classList.add(bar.open ? 'is-open' : 'is-closed');
  statusText.textContent = bar.open ? 'The bar is open - ordering is live' : 'The bar is closed - have a look around';
  renderPreview();
});

const host = $('[data-menu-preview]')!;
let menu: Menu | null = null;

function renderPreview() {
  if (!menu) return;
  $('#tonight-title')!.textContent = menu.party?.name ?? 'Tonight';
  $('[data-tonight-lede]')!.textContent = menu.party?.tagline ?? site.menu.lede;
  const items = menu.categories.flatMap(c => c.items).slice(0, 4);
  if (!items.length) {
    host.replaceChildren(stateBlock('empty', 'Nothing on the menu yet', 'Tonight\'s menu has not been set. Browse the library instead.'));
    return;
  }
  const open = document.querySelector('[data-live-status].is-open') !== null;
  const orderable = open && canOrder(getSession()?.role);
  host.replaceChildren(...items.map((item, i) =>
    item.cocktail
      ? cocktailCard(item.cocktail, {
        eager: i < 2,
        orderable,
        out: barState()?.eighty_six ? barState()!.eighty_six!.includes(item.cocktail.slug) : !!item.eighty_six,
        onOrder: d => addToRound({ ...d, image: item.cocktail?.thumb || item.cocktail?.image }),
      })
      : plainMenuCard(item.name, item.description),
  ));
}

async function load() {
  host.setAttribute('aria-busy', 'true');
  host.replaceChildren(skeletonCards(4));
  try {
    menu = await getMenu();
    renderPreview();
  } catch (err) {
    host.replaceChildren(stateBlock('error', 'Could not load tonight\'s menu', friendlyError(err), { label: 'Try again', onClick: load }));
  } finally {
    host.setAttribute('aria-busy', 'false');
  }
}

onSessionChange(() => load());
load();
