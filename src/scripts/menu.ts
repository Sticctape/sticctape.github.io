import { site } from '../content/site';
import { ApiError, friendlyError, getMenu, getPartyMenu } from '../lib/api';
import { onBar, refreshBar } from '../lib/bar';
import { cartItems, onCart } from '../lib/cart';
import { addToRound, startCustom, tweakDrink } from '../lib/cart-ui';
import { cocktailCard, plainMenuCard, updateInRound } from '../lib/cards';
import { $, h, skeletonCards, stateBlock } from '../lib/dom';
import { cardText } from '../lib/menu-text';
import { CAN_MAKE_URL, takesOffMenu } from '../lib/off-menu';
import { applyTheme, partyDates, partyIsOver, partyKey } from '../lib/party';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { setupSong } from '../lib/song';
import type { Bar, Menu } from '../lib/types';

const host = $('[data-menu]')!;
const chips = $('[data-menu-chips]')!;
const banner = $('[data-menu-banner]')!;

// /menu/?m=<slug> is one seasonal or party menu, and what its QR code opens; without it this is tonight's menu.
const wanted = new URLSearchParams(location.search).get('m');

let menu: Menu | null = null;
let bar: Bar | null = null;

/** False on a menu that isn't tonight's: it can be read but not ordered from. */
const isTonights = () => !menu?.party || menu.party.live;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

function counts() {
  const m = new Map<string, number>();
  for (const i of cartItems()) if (i.type === 'menu') m.set(i.slug, (m.get(i.slug) ?? 0) + 1);
  return m;
}

function renderHead() {
  const p = menu?.party;
  $('[data-menu-head]')!.classList.toggle('party-head', !!p);
  $('[data-menu-eyebrow]')!.textContent = p ? partyDates(p) || (p.live ? 'Tonight' : p.kind === 'season' ? 'Seasonal menu' : 'Party menu') : 'Tonight';
  $('[data-menu-title]')!.textContent = p?.name ?? site.menu.title;
  const lede = $('[data-menu-lede]')!;
  lede.textContent = p ? p.tagline : site.menu.lede;
  lede.hidden = !lede.textContent;
  document.title = `${p?.name ?? site.menu.title} | ${site.name}`;
  applyTheme(p?.theme);
}

function renderBanner() {
  const role = getSession()?.role;
  banner.hidden = false;
  if (menu && !isTonights()) {
    banner.replaceChildren(h('div', { class: 'notice' },
      menu.party?.kind === 'season'
        ? h('span', {}, h('strong', {}, 'Not on tonight. '), 'Have a look around, and order from tonight\'s menu.')
        : menu.party && partyIsOver(menu.party)
          ? h('span', {}, h('strong', {}, 'This party is over. '), 'Have a look around, and order from tonight\'s menu.')
          : h('span', {}, h('strong', {}, 'Just a preview for now. '), 'You can order from this menu once the party starts.'),
      h('a', { class: 'btn btn--sm', href: '/menu/' }, 'Tonight\'s menu')));
  } else if (bar && !bar.open) {
    banner.replaceChildren(h('div', { class: 'notice notice--warn' }, h('strong', {}, 'Closed. '), site.menu.closedNote));
  } else if (bar?.open && !canOrder(role)) {
    banner.replaceChildren(h('div', { class: 'notice' },
      h('span', {}, 'The bar is open. Scan the card at the bar or sign in to order.'),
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

/** The way from the menu to the rest of the library, while those drinks can be ordered. */
function everythingCard() {
  return h('article', { class: 'card card--custom' },
    h('div', { class: 'card__body' },
      h('p', { class: 'eyebrow' }, 'Off the menu'),
      h('h3', { class: 'card__title' }, site.menu.more.title),
      h('p', { class: 'card__desc' }, site.menu.more.text),
    ),
    h('div', { class: 'card__actions' }, h('a', { class: 'btn btn--sm', href: CAN_MAKE_URL }, site.menu.more.cta)),
  );
}

/** Below the menu: what else can be ordered. */
function renderMore(orderable: boolean) {
  const cards = [orderable ? customCard() : null, isTonights() && takesOffMenu(bar) ? everythingCard() : null].filter(c => c !== null);
  if (cards.length) host.append(h('section', { class: 'menu-section', 'aria-label': 'Off the menu' }, h('div', { class: 'grid grid--menu' }, ...cards)));
}

function render() {
  renderBanner();
  if (!menu) return;
  renderHead();
  const orderable = isTonights() && !!bar?.open && canOrder(getSession()?.role);
  const cats = menu.categories.filter(c => c.items.length);
  if (!cats.length) {
    chips.hidden = true;
    host.replaceChildren(stateBlock('empty', 'Nothing on the menu yet', site.menu.empty));
    if (takesOffMenu(bar)) renderMore(orderable);
    return;
  }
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
            out: bar?.eighty_six && isTonights() ? out.has(item.cocktail.slug) : !!item.eighty_six,
            inRound: inRound.get(item.cocktail.slug) ?? 0,
            text: cardText(menu!, item),
            onOrder: d => addToRound({ ...d, image: item.cocktail?.thumb || item.cocktail?.image }),
            onTweak: tweakDrink(item),
          })
          : plainMenuCard(item.name, item.description),
      )),
    )));
  renderMore(orderable);
}

let latest = 0; // a scan signs in while the first load is still running: only the newest answer counts

/** `quiet` keeps the current menu on screen while the new one loads, and if it can't be loaded. */
async function load(quiet = false) {
  const run = ++latest;
  host.setAttribute('aria-busy', 'true');
  if (!quiet) host.replaceChildren(h('div', { class: 'grid grid--menu' }, skeletonCards(6)));
  try {
    const answer = await (wanted ? getPartyMenu(wanted) : getMenu());
    if (run !== latest) return;
    menu = answer;
    render();
  } catch (err) {
    if (run !== latest) return;
    const gone = wanted && err instanceof ApiError && err.kind === 'not_found';
    if (quiet && !gone) return;
    menu = null;
    chips.hidden = true;
    renderHead();
    renderBanner();
    if (gone) {
      host.replaceChildren(stateBlock('empty', 'This menu isn\'t up', 'It may be over, or it hasn\'t been announced yet.',
        { label: 'See tonight\'s menu', onClick: () => location.assign('/menu/') }));
      return;
    }
    host.replaceChildren(stateBlock('error', 'Could not load tonight\'s menu', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    if (run === latest) host.setAttribute('aria-busy', 'false');
  }
}

// Re-render only when something that changes the cards changed (open, paused, off-menu orders, the 86 list).
const barKey = (b: Bar | null) => (b ? `${b.open}|${b.paused ? 1 : 0}|${b.off_menu ? 1 : 0}|${b.pause_message ?? ''}|${(b.eighty_six ?? []).join(',')}` : '');
/** Tonight's menu according to /bar no longer matches the one on screen: another one was switched on, or it was edited. */
function menuIsStale(b: Bar | null) {
  if (!b || b.party === undefined || host.getAttribute('aria-busy') === 'true') return false;
  if (!wanted) return !!menu && partyKey(menu.party) !== partyKey(b.party);
  const live = b.party?.slug === wanted ? b.party : null;
  return live ? partyKey(menu?.party) !== partyKey(live) || !menu?.party?.live : !!menu?.party?.live;
}

onBar(b => {
  const changed = barKey(bar) !== barKey(b);
  bar = b;
  if (changed) render();
  if (menuIsStale(b)) void load(true);
});
setupSong($('[data-song]')!);
onCart(() => updateInRound(counts(), host));
onSessionChange(s => {
  if (!s || !menu) return void load();
  render(); // can order now, even if the menu for this sign-in takes a while
  void load(true);
});
// Tonight's 86 list and pause change during the night: check more often than the header does.
window.setInterval(() => {
  if (document.visibilityState === 'visible') void refreshBar();
}, 20000);
load();
