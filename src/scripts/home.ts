import { getMenu, friendlyError } from '../lib/api';
import { onBar } from '../lib/bar';
import { site } from '../content/site';
import { cocktailCard, plainMenuCard } from '../lib/cards';
import { $, skeletonCards, stateBlock } from '../lib/dom';
import { barState } from '../lib/bar';
import { addToRound, tweakDrink } from '../lib/cart-ui';
import { getFeatured, type Featured } from '../lib/featured';
import { renderFeatured } from '../lib/featured-ui';
import { allergyText } from '../lib/menu-text';
import { partyKey } from '../lib/party';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import type { Menu } from '../lib/types';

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
        text: allergyText(menu!, item),
        onOrder: d => addToRound({ ...d, image: item.cocktail?.thumb || item.cocktail?.image }),
        onTweak: tweakDrink(item),
      })
      : plainMenuCard(item.name, item.description),
  ));
}

// ---- drink of the week ----
const spot = $('[data-featured]')!;
let featured: Featured | null = null;
let spotKey = '';

function renderSpot() {
  const c = featured?.cocktail;
  const bar = barState();
  const canAdd = !!c && !!bar?.open && canOrder(getSession()?.role) && !bar.eighty_six?.includes(c.slug)
    && !!menu?.categories.some(cat => cat.items.some(i => i.cocktail?.slug === c.slug));
  // Redrawn only when something changed, so the bar check every minute doesn't take focus off its buttons.
  const key = JSON.stringify([featured, canAdd]);
  if (key === spotKey) return;
  spotKey = key;
  renderFeatured(spot, featured, canAdd ? () => addToRound({ slug: c.slug, name: c.name, image: c.thumb || c.image }) : null);
}

async function loadSpot() {
  // Extra, not essential: on any error the spot just stays as it is (hidden at first).
  featured = await getFeatured().catch(() => featured);
  renderSpot();
}

/** `quiet` keeps the current menu on screen while the new one loads, and if it can't be loaded. */
async function load(quiet = false) {
  host.setAttribute('aria-busy', 'true');
  if (!quiet) host.replaceChildren(skeletonCards(4));
  try {
    menu = await getMenu();
    renderPreview();
    renderSpot();
  } catch (err) {
    if (quiet) return;
    host.replaceChildren(stateBlock('error', 'Could not load tonight\'s menu', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    host.setAttribute('aria-busy', 'false');
  }
}

// After everything above exists: it runs right away when another script already asked about the bar.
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
  renderSpot();
  // Another menu was switched on, or tonight's was edited, since the menu was read.
  const loading = host.getAttribute('aria-busy') === 'true';
  if (menu && !loading && bar.party !== undefined && partyKey(menu.party) !== partyKey(bar.party)) void load(true);
});

onSessionChange(() => { load(); loadSpot(); });
load();
loadSpot();
