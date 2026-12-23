import { site } from '../content/site';
import { ApiError, friendlyError, getCocktail, getMenu } from '../lib/api';
import { onBar } from '../lib/bar';
import { batchSection } from '../lib/batch-ui';
import { tagList } from '../lib/cards';
import { $, drinkMedia, h, stateBlock, toast } from '../lib/dom';
import { cartItems, onCart } from '../lib/cart';
import { addToRound, tweakDrink } from '../lib/cart-ui';
import { canOrder, canSeeSpecs, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Bar, Cocktail, Ingredient, MenuItem } from '../lib/types';

const host = $('[data-detail]')!;
const crumb = $('[data-crumb]')!;
const slug = (new URLSearchParams(location.search).get('s') ?? '').trim().toLowerCase();
const SLUG_RE = /^[a-z0-9-]{1,120}$/;

let cocktail: Cocktail | null = null;
let batch: HTMLElement | null = null; // built once per load, so a bar status change does not reset it
let onMenu: MenuItem | null = null;
let bar: Bar | null = null;

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.33': '⅓', '0.5': '½', '0.66': '⅔', '0.67': '⅔', '0.75': '¾' };
function qty(n: number, units: string | null | undefined) {
  if (units && /^oz$/i.test(units)) {
    const whole = Math.floor(n);
    const frac = FRACTIONS[(n - whole).toFixed(2).replace(/0$/, '')] ?? FRACTIONS[(n - whole).toFixed(2)];
    if (frac) return `${whole ? `${whole} ` : ''}${frac}`;
  }
  return String(Math.round(n * 100) / 100);
}
function amount(i: Ingredient) {
  if (i.amount == null) return '';
  const a = qty(i.amount, i.units);
  const max = i.amount_max != null ? `-${qty(i.amount_max, i.units)}` : '';
  return `${a}${max}${i.units ? ` ${i.units}` : ''}`;
}

function setMeta(c: Cocktail) {
  document.title = `${c.name} | ${site.name}`;
  const desc = c.description || `${c.name}: ${c.ingredients.map(i => i.name).join(', ')}.`;
  document.querySelector('meta[name="description"]')?.setAttribute('content', desc);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', c.name);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', desc);
  document.querySelector('meta[property="og:url"]')?.setAttribute('content', `${site.url}/cocktail/?s=${encodeURIComponent(c.slug)}`);
  document.querySelector('link[rel="canonical"]')?.setAttribute('href', `${site.url}/cocktail/?s=${encodeURIComponent(c.slug)}`);
  crumb.textContent = c.name;
}

async function share(c: Cocktail) {
  const url = `${location.origin}/cocktail/?s=${encodeURIComponent(c.slug)}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: `${c.name} at ${site.name}`, url });
    } else {
      await navigator.clipboard.writeText(url);
      toast('Link copied.', 'success');
    }
  } catch {
    /* share sheet dismissed */
  }
}

let out86 = false;

function orderArea(c: Cocktail) {
  if (!onMenu) return null;
  const role = getSession()?.role;
  const wrap = h('div', { class: 'detail__order' });
  const add = () => addToRound({ slug: c.slug, name: c.name, image: c.thumb || c.image });
  const out = bar?.eighty_six ? bar.eighty_six.includes(c.slug) : out86;
  if (bar && !bar.open) {
    wrap.append(h('span', { class: 'badge badge--muted' }, 'On tonight\'s menu'), h('span', { class: 'muted' }, 'Ordering opens when the bar does.'));
  } else if (out) {
    wrap.append(h('span', { class: 'badge badge--out' }, 'Out tonight'), h('span', { class: 'muted' }, 'We ran out of something for this one. Try another drink from tonight\'s menu.'));
  } else if (!canOrder(role)) {
    wrap.append(h('span', { class: 'badge badge--ok' }, 'On tonight\'s menu'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: (() => openSignIn({ then: add })) as EventListener }, 'Sign in to order'));
  } else {
    const n = cartItems().filter(i => i.type === 'menu' && i.slug === c.slug).length;
    wrap.append(h('span', { class: 'badge badge--ok' }, 'On tonight\'s menu'),
      h('span', { class: 'card__inround', 'data-inround': c.slug, hidden: !n }, `${n} in your round`),
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: add as EventListener }, 'Add to round'));
    const tweak = tweakDrink(onMenu);
    if (tweak) wrap.append(h('button', { class: 'btn btn--ghost btn--lg', type: 'button', onclick: tweak as EventListener }, 'Make it yours'));
  }
  return wrap;
}

function render() {
  const c = cocktail;
  if (!c) return;
  const specs = canSeeSpecs(getSession()?.role);
  const facts = specs
    ? ([['Method', c.method], ['Glass', c.glass], ['Garnish', c.garnish], ['ABV', c.abv != null ? `${c.abv}%` : null]] as const).filter(([, v]) => v)
    : [];

  const ingredients = h('ul', { class: `spec${specs ? ' spec--full' : ''}` },
    ...c.ingredients.map(i => h('li', {},
      specs ? h('span', { class: 'spec__amt' }, amount(i)) : null,
      h('span', { class: 'spec__name' }, i.name, i.optional ? h('span', { class: 'muted' }, ' (optional)') : null,
        specs && i.note ? h('span', { class: 'spec__note' }, ` - ${i.note}`) : null),
    )));

  const body = h('div', { class: 'detail__body' },
    tagList(c.tags, 6),
    h('h1', { class: 'detail__title' }, c.name),
    c.description ? h('p', { class: 'detail__desc' }, c.description) : null,
    orderArea(c),
    facts.length ? h('dl', { class: 'facts facts--inline' }, ...facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v))))) : null,
    h('section', { class: 'detail__section', 'aria-labelledby': 'ing-title' },
      h('h2', { id: 'ing-title', class: 'eyebrow' }, 'Ingredients'),
      ingredients),
    specs && c.instructions
      ? h('section', { class: 'detail__section', 'aria-labelledby': 'method-title' },
        h('h2', { id: 'method-title', class: 'eyebrow' }, 'Method'),
        h('div', { class: 'detail__method' }, ...c.instructions.split(/\n{2,}|\n/).filter(Boolean).map(p => h('p', {}, p))))
      : null,
    specs ? batch : null,
    !specs
      ? h('div', { class: 'spec-hint' },
        h('p', {}, site.specHint),
        h('button', { class: 'btn btn--sm', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in'))
      : null,
    h('div', { class: 'detail__actions' },
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: (() => share(c)) as EventListener }, 'Share'),
      h('a', { class: 'btn btn--ghost btn--sm', href: '/cocktails/' }, 'Back to the library')),
  );

  host.replaceChildren(h('article', { class: 'detail' },
    // Full-size photo on wide screens, the ~400px thumb on phones (the box is at most 26rem there).
    // On wide screens the thumb (usually cached from the cards) paints first over the ThumbHash blur.
    drinkMedia('detail__media', { src: c.image || c.thumb, small: c.thumb, placeholder: c.placeholder, preview: c.thumb }, c.name, { eager: true }),
    body,
  ));
}

async function load() {
  if (!SLUG_RE.test(slug)) {
    host.replaceChildren(stateBlock('empty', 'Pick a cocktail', 'Choose a drink from the library to see it here.', { label: 'Open the library', onClick: () => location.assign('/cocktails/') }));
    host.setAttribute('aria-busy', 'false');
    return;
  }
  try {
    const [c, menu] = await Promise.all([getCocktail(slug), getMenu().catch(() => null)]);
    cocktail = c;
    batch = canSeeSpecs(getSession()?.role) ? batchSection(c) : null;
    const entry = menu?.categories.flatMap(cat => cat.items).find(i => i.slug === c.slug);
    onMenu = entry ?? null;
    out86 = !!entry?.eighty_six;
    setMeta(c);
    render();
  } catch (err) {
    const notFound = err instanceof ApiError && err.kind === 'not_found';
    crumb.textContent = notFound ? 'Not found' : 'Cocktail';
    host.replaceChildren(notFound
      ? stateBlock('empty', 'We could not find that cocktail', 'It may have been renamed or removed from the library.', { label: 'Open the library', onClick: () => location.assign('/cocktails/') })
      : stateBlock('error', 'Could not load this cocktail', friendlyError(err), { label: 'Try again', onClick: load }));
  } finally {
    host.setAttribute('aria-busy', 'false');
  }
}

onCart(() => {
  const n = cartItems().filter(i => i.type === 'menu' && i.slug === cocktail?.slug).length;
  for (const el of document.querySelectorAll<HTMLElement>('[data-inround]')) {
    el.hidden = !n;
    el.textContent = `${n} in your round`;
  }
});
onBar(b => {
  const changed = bar?.open !== b?.open || bar?.paused !== b?.paused || (bar?.eighty_six ?? []).join() !== (b?.eighty_six ?? []).join();
  bar = b;
  if (changed) render();
});
onSessionChange(() => load());
load();
