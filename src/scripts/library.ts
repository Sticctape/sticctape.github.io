import { site } from '../content/site';
import { friendlyError, listCocktails, type CocktailQuery } from '../lib/api';
import { onBar } from '../lib/bar';
import { cartItems, onCart } from '../lib/cart';
import { addToRound } from '../lib/cart-ui';
import { cocktailCard, updateInRound } from '../lib/cards';
import { $, h, skeletonCards, stateBlock } from '../lib/dom';
import { allergyNote } from '../lib/menu-text';
import { isEightySixed, takesOffMenu } from '../lib/off-menu';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Bar, Cocktail } from '../lib/types';

const form = $<HTMLFormElement>('[data-filters]')!;
const results = $('[data-results]')!;
const meta = $('[data-results-meta]')!;
const pager = $('[data-pager]')!;
const prev = $<HTMLButtonElement>('[data-prev]')!;
const next = $<HTMLButtonElement>('[data-next]')!;
const pageLabel = $('[data-page-label]')!;
const note = $('[data-library-note]')!;
const fields = {
  q: form.elements.namedItem('q') as HTMLInputElement,
  ingredient: form.elements.namedItem('ingredient') as HTMLInputElement,
  in_stock: form.elements.namedItem('in_stock') as HTMLInputElement,
  sort: form.elements.namedItem('sort') as HTMLSelectElement,
};

const SORTS = new Set([...fields.sort.options].map(o => o.value));
let query: CocktailQuery = readUrl();
let ctrl: AbortController | null = null;
let shown: Cocktail[] = []; // the cards on screen
let bar: Bar | null = null;

function readUrl(): CocktailQuery {
  const p = new URLSearchParams(location.search);
  const sort = p.get('sort') ?? 'name';
  return {
    q: (p.get('q') ?? '').slice(0, 80),
    ingredient: (p.get('ingredient') ?? '').slice(0, 80),
    in_stock: p.get('in_stock') === '1',
    sort: SORTS.has(sort) ? sort : 'name',
    page: Math.max(1, Number.parseInt(p.get('page') ?? '1', 10) || 1),
  };
}

function writeUrl() {
  const p = new URLSearchParams();
  if (query.q) p.set('q', query.q);
  if (query.ingredient) p.set('ingredient', query.ingredient);
  if (query.in_stock) p.set('in_stock', '1');
  if (query.sort && query.sort !== 'name') p.set('sort', query.sort);
  if (query.page && query.page > 1) p.set('page', String(query.page));
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

function syncForm() {
  fields.q.value = query.q ?? '';
  fields.ingredient.value = query.ingredient ?? '';
  fields.in_stock.checked = !!query.in_stock;
  fields.sort.value = query.sort ?? 'name';
}

function inRound() {
  const m = new Map<string, number>();
  for (const i of cartItems()) if (i.type === 'menu') m.set(i.slug, (m.get(i.slug) ?? 0) + 1);
  return m;
}

/** With off-menu orders on, every drink we can make has an "Add to round". Otherwise this page is only for reading. */
function renderCards() {
  const taking = takesOffMenu(bar);
  const orderable = taking && canOrder(getSession()?.role);
  const n = inRound();
  results.replaceChildren(...shown.map((c, i) => cocktailCard(c, {
    eager: i < 4,
    showStock: true,
    orderable: orderable && c.in_stock,
    out: taking && c.in_stock && isEightySixed(bar, c.slug),
    inRound: n.get(c.slug) ?? 0,
    text: { line: null, allergy: allergyNote(c.description) },
    onOrder: d => addToRound({ ...d, image: c.thumb || c.image }),
  })));
}

function renderNote() {
  note.hidden = !takesOffMenu(bar);
  if (note.hidden) return;
  const toMenu = h('a', { class: 'btn btn--sm', href: '/menu/' }, 'Tonight\'s menu');
  if (!canOrder(getSession()?.role)) {
    note.replaceChildren(h('div', { class: 'notice' }, h('span', {}, site.library.signIn),
      h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in to order'), toMenu));
  } else if (bar!.paused) {
    note.replaceChildren(h('div', { class: 'notice notice--warn', role: 'status' }, h('strong', {}, 'Orders are paused. '),
      bar!.pause_message || 'The bartender is catching up. Build your round and send it in a few minutes.'));
  } else {
    note.replaceChildren(h('div', { class: 'notice' }, h('span', {}, site.library.ordering), toMenu));
  }
}

async function load(scroll = false) {
  ctrl?.abort();
  ctrl = new AbortController();
  const signal = ctrl.signal;
  writeUrl();
  shown = [];
  results.setAttribute('aria-busy', 'true');
  results.replaceChildren(skeletonCards(8));
  meta.textContent = 'Loading...';
  try {
    const page = await listCocktails(query, signal);
    if (signal.aborted) return;
    const total = page.meta.total ?? page.data.length;
    const filtered = !!(query.q || query.ingredient || query.in_stock);
    if (!page.data.length) {
      meta.textContent = '';
      results.replaceChildren(stateBlock('empty', 'No cocktails match', filtered ? 'Try a different name or ingredient, or turn off "In stock only".' : 'The library is empty for now.', filtered ? { label: 'Clear filters', onClick: clearFilters } : undefined));
      pager.hidden = true;
      return;
    }
    meta.textContent = `${total} cocktail${total === 1 ? '' : 's'}${filtered ? ' found' : ''}`;
    shown = page.data;
    renderCards();
    pager.hidden = page.meta.last_page <= 1;
    prev.disabled = page.meta.page <= 1;
    next.disabled = page.meta.page >= page.meta.last_page;
    pageLabel.textContent = `Page ${page.meta.page} of ${page.meta.last_page}`;
    query.page = page.meta.page;
    if (scroll) results.scrollIntoView({ block: 'start' });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    meta.textContent = '';
    pager.hidden = true;
    results.replaceChildren(stateBlock('error', 'Could not load the library', friendlyError(err), { label: 'Try again', onClick: () => load() }));
  } finally {
    if (!signal.aborted) results.setAttribute('aria-busy', 'false');
  }
}

function clearFilters() {
  query = { sort: query.sort, page: 1 };
  syncForm();
  load();
}

let debounce: number | undefined;
form.addEventListener('input', e => {
  const t = e.target as HTMLElement;
  query = {
    q: fields.q.value.trim(),
    ingredient: fields.ingredient.value.trim(),
    in_stock: fields.in_stock.checked,
    sort: fields.sort.value,
    page: 1,
  };
  clearTimeout(debounce);
  // Typing waits a moment; toggles and the sort menu apply straight away.
  debounce = window.setTimeout(() => load(), t instanceof HTMLInputElement && t.type === 'search' ? 300 : 0);
});
form.addEventListener('submit', e => {
  e.preventDefault();
  clearTimeout(debounce);
  load();
});
prev.addEventListener('click', () => { query.page = Math.max(1, (query.page ?? 1) - 1); load(true); });
next.addEventListener('click', () => { query.page = (query.page ?? 1) + 1; load(true); });

// Only redraw what changed: a new card under a finger loses the tap.
const noteKey = (b: Bar | null) => (takesOffMenu(b) ? `${b!.paused ? 1 : 0}|${b!.pause_message ?? ''}` : '');
const cardsKey = (b: Bar | null) => (takesOffMenu(b) ? `on|${shown.filter(c => isEightySixed(b, c.slug)).map(c => c.slug).join()}` : '');
onBar(b => {
  const old = bar;
  bar = b;
  if (noteKey(old) !== noteKey(b)) renderNote();
  if (shown.length && cardsKey(old) !== cardsKey(b)) renderCards();
});
onCart(() => updateInRound(inRound(), results));
onSessionChange(() => { renderNote(); void load(); });
syncForm();
load();
