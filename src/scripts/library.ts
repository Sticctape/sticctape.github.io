import { friendlyError, listCocktails, type CocktailQuery } from '../lib/api';
import { cocktailCard } from '../lib/cards';
import { $, skeletonCards, stateBlock } from '../lib/dom';
import { onSessionChange } from '../lib/session';

const form = $<HTMLFormElement>('[data-filters]')!;
const results = $('[data-results]')!;
const meta = $('[data-results-meta]')!;
const pager = $('[data-pager]')!;
const prev = $<HTMLButtonElement>('[data-prev]')!;
const next = $<HTMLButtonElement>('[data-next]')!;
const pageLabel = $('[data-page-label]')!;
const fields = {
  q: form.elements.namedItem('q') as HTMLInputElement,
  ingredient: form.elements.namedItem('ingredient') as HTMLInputElement,
  in_stock: form.elements.namedItem('in_stock') as HTMLInputElement,
  sort: form.elements.namedItem('sort') as HTMLSelectElement,
};

const SORTS = new Set([...fields.sort.options].map(o => o.value));
let query: CocktailQuery = readUrl();
let ctrl: AbortController | null = null;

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

async function load(scroll = false) {
  ctrl?.abort();
  ctrl = new AbortController();
  const signal = ctrl.signal;
  writeUrl();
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
    results.replaceChildren(...page.data.map((c, i) => cocktailCard(c, { eager: i < 4, showStock: true })));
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

onSessionChange(() => load());
syncForm();
load();
