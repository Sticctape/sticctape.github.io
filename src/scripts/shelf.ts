// /shelf/: the bottles behind the bar, for anyone signed in.
import { site } from '../content/site';
import { friendlyError } from '../lib/api';
import { bottleImage } from '../lib/bottle-ui';
import { byKind, getShelf, type ShelfBottle } from '../lib/bottles';
import { $, h, stateBlock } from '../lib/dom';
import { canRunQueue, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';

const host = $('[data-shelf]')!;
const chips = $('[data-shelf-chips]')!;
const stockLink = $('[data-shelf-stock]')!;

function bottle(b: ShelfBottle, eager: boolean) {
  return h('li', { class: 'niche' },
    h('div', { class: 'niche__light' }, bottleImage(b.photo, eager)),
    h('div', { class: 'niche__label' },
      b.brand && !b.name.toLowerCase().startsWith(b.brand.toLowerCase()) ? h('p', { class: 'niche__brand' }, b.brand) : null,
      h('p', { class: 'niche__name' }, b.name),
      h('p', { class: 'niche__meta' }, [b.style, b.abv ? `${b.abv}%` : null].filter(Boolean).join(' · '))));
}

const LOOK_AGAIN_MS = 30_000;
let latest = 0;
let readAt = 0;
let drawn = ''; // what is on the page now

/** Quiet: somebody is looking at it already, so nothing moves unless a bottle came or went. */
async function load(quiet = false) {
  const run = ++latest; // signing in or out while this one waits starts a new one, and then this one must not draw
  if (quiet) {
    const bottles = await getShelf().catch(() => null);
    if (run === latest && bottles) draw(bottles);
    return;
  }
  drawn = '';
  chips.hidden = true;
  stockLink.hidden = !canRunQueue(getSession()?.role);
  if (!getSession()) {
    host.setAttribute('aria-busy', 'false');
    host.replaceChildren(stateBlock('empty', 'Sign in to see the shelf', site.shelf.signIn, { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  host.setAttribute('aria-busy', 'true');
  host.replaceChildren(stateBlock('loading', 'Dusting off the bottles...'));
  try {
    const bottles = await getShelf();
    if (run !== latest) return;
    draw(bottles);
    // The sections did not exist yet when the browser looked for the one in the address.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (err) {
    if (run !== latest) return;
    host.replaceChildren(stateBlock('error', 'Could not load the shelf', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    if (run === latest) host.setAttribute('aria-busy', 'false');
  }
}

function draw(bottles: ShelfBottle[]) {
  readAt = Date.now();
  const now = JSON.stringify(bottles);
  if (now === drawn) return;
  drawn = now;
  const kinds = byKind(bottles);
  chips.hidden = kinds.length < 2;
  chips.replaceChildren(h('ul', {}, ...kinds.map(k => h('li', {}, h('a', { class: 'chip', href: `#${k.id}` }, k.label)))));
  let n = 0;
  host.replaceChildren(kinds.length
    ? h('div', { class: 'shelf-row' }, ...kinds.map(k => h('section', { class: 'shelf-kind', id: k.id, 'aria-labelledby': `${k.id}-t` },
      h('h2', { id: `${k.id}-t` }, k.label),
      h('ul', { class: 'niches' }, ...k.bottles.map(b => bottle(b, n++ < 4))))))
    : stateBlock('empty', 'Nothing here yet', site.shelf.empty));
}

// Back from the stock page the browser shows this one as it was left, and a phone in a pocket keeps it for hours.
window.addEventListener('pageshow', e => { if (e.persisted && drawn) void load(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && drawn && Date.now() - readAt > LOOK_AGAIN_MS) void load(true); });
onSessionChange(() => void load());
void load();
