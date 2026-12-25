// /next-bottle/: the owner sees which bottles add the most cocktails; friends and staff get a short "what to bring" list.
import { ApiError, friendlyError } from '../lib/api';
import { cocktailUrl } from '../lib/cards';
import { $, $$, drinkMedia, h, stateBlock, timeAgo, toast } from '../lib/dom';
import { canSeeSpecs, getSession, onSessionChange } from '../lib/session';
import { addLine, getShopping, type SectionId } from '../lib/shopping';
import { openSignIn } from '../lib/signin';
import {
  getBringList, getUnlocks, setHidden, whatIf, type Bottle, type BottleType, type Source, type Unlocks, type UnlockedDrink, type WhatIfSide,
} from '../lib/unlocks-api';

type View = 'singles' | 'pairs' | 'three';

const gate = $('[data-nb-gate]')!;
const owner = $('[data-nb-owner]')!;
const friend = $('[data-nb-friend]')!;
const list = $('[data-nb-list]')!;
const hiddenBox = $('[data-nb-hidden]')!;
const live = $('[data-nb-live]')!;
const form = $<HTMLFormElement>('[data-nb-whatif]')!;
const input = $<HTMLInputElement>('#nb-bottle')!;
const check = $<HTMLButtonElement>('[data-nb-check]')!;
const answer = $('[data-nb-answer]')!;
const groceries = $<HTMLInputElement>('[data-nb-groceries]')!;
const tabs = $$<HTMLButtonElement>('[data-nb-view]');

const on = (fn: () => void) => fn as EventListener;
const drinksWord = (n: number) => `${n} ${n === 1 ? 'drink' : 'drinks'}`;
const TYPE: Record<BottleType, string> = { spirit: 'Spirit', liqueur: 'Liqueur', wine: 'Wine or vermouth', bitters: 'Bitters', other: 'Not a bottle' };

let view: View = 'singles';
let data: Unlocks | null = null;
let ctl: AbortController | null = null;
let askCtl: AbortController | null = null;

const picked = (name: string) => $<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
const source = () => picked('nb-source') as Source;

// ---------------------------------------------------------------- pieces

const andList = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** ": X and Y" when that is all of them, ", like X, Y and Z" when there are more. */
const examples = (b: { unlocks: number; drinks: { name: string }[] }) => (b.drinks.length ? `${b.unlocks > b.drinks.length ? ', like' : ':'} ${andList(b.drinks.map(d => d.name))}` : '');

/** What else this drink takes, so the number is never a surprise at the bar. */
const extras = (d: UnlockedDrink) => [
  d.make?.length ? `Make first: ${d.make.join(', ')}` : '',
  d.pick_up.length ? `Pick up: ${d.pick_up.join(', ')}` : '',
].filter(Boolean).join('. ');

function drinkRow(d: UnlockedDrink) {
  const more = extras(d);
  const text = h('div', { class: 'nb-drink__text' },
    d.slug ? h('a', { href: cocktailUrl(d.slug), class: 'nb-drink__name' }, d.name) : h('span', { class: 'nb-drink__name' }, d.name),
    d.citation ? h('span', { class: 'nb-drink__src' }, d.citation) : null,
    more ? h('span', { class: 'nb-drink__more' }, more) : null);
  return h('li', { class: 'nb-drink' }, d.slug ? drinkMedia('nb-drink__photo', { src: d.thumb ?? null, placeholder: d.placeholder }, '') : null, text);
}
const drinkList = (drinks: UnlockedDrink[]) => h('ul', { class: `nb-drinks${drinks[0]?.slug ? ' nb-drinks--photos' : ''}` }, ...drinks.map(drinkRow));

const similarNote = (b: Bottle) => (b.similar
  ? h('p', { class: 'nb-similar' }, `You already have ${b.similar}. If that is the same thing, use one name for both in Salt Rim and these drinks open up without buying anything.`)
  : null);

const unreadNote = (n = 0) => (n > 0
  ? h('p', { class: 'muted' }, `Still reading ${n} of our recipes, so some counts may be a little low. Open this page again in a moment.`)
  : null);

// What is on the shopping list, by name and by ingredient, so a suggestion can say so.
const listed = new Set<string>();
const SECTION: Partial<Record<BottleType, SectionId>> = { spirit: 'spirits', liqueur: 'liqueurs', wine: 'wine', bitters: 'bitters' };
const names = (from: Source, b: Bottle) => [b.label.toLowerCase(), ...(from === 'ours' ? [`#${b.key}`] : [])];

function listButton(from: Source, b: Bottle, gain: number, along: Bottle[] = []) {
  const note = `${along.length ? `With ${andList(along.map(x => x.label))}: ` : ''}+${drinksWord(gain)}`;
  const there = () => h('a', { class: 'btn btn--ghost btn--sm', href: '/shopping/' }, `${b.label} is on the shopping list`);
  if (names(from, b).some(n => listed.has(n))) return there();
  const el: HTMLButtonElement = h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => {
    el.disabled = true;
    addLine({ label: b.label.slice(0, 60), note: gain ? note : undefined, section: b.type ? SECTION[b.type] : undefined, ingredient_id: from === 'ours' ? Number(b.key) : undefined }).then(() => {
      for (const n of names(from, b)) listed.add(n);
      const link = there();
      el.replaceWith(link);
      link.focus({ preventScroll: true });
      live.textContent = link.textContent;
    }, err => { el.disabled = false; toast(friendlyError(err), 'error'); });
  }) }, `Add ${b.label} to the shopping list`);
  return el;
}

const hideButton = (b: Bottle) => h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: on(() => void hide(b, true)) }, `Stop suggesting ${b.label}`);

/** One expandable suggestion. The first one starts open, so the page never looks like a bare list of numbers. */
function row(o: { source: Source; rank: number; title: string; sub: string; gain: number; note?: string; drinks: UnlockedDrink[]; bottles: Bottle[] }) {
  const el = h('details', { class: 'nb-row' },
    h('summary', {},
      h('span', { class: 'nb-row__rank' }, o.rank),
      h('span', { class: 'nb-row__main' }, h('strong', { class: 'nb-row__title' }, o.title), h('span', { class: 'nb-row__sub' }, o.sub)),
      h('span', { class: 'nb-row__gain' }, h('b', {}, `+${o.gain}`), h('span', {}, o.gain === 1 ? 'drink' : 'drinks'))));
  const fill = () => {
    if (el.childElementCount > 1) return;
    el.append(h('div', { class: 'nb-row__body' },
      ...o.bottles.map(similarNote),
      o.note ? h('p', { class: 'muted' }, o.note) : null,
      o.drinks.length ? drinkList(o.drinks) : null,
      h('div', { class: 'nb-row__actions' },
        ...o.bottles.map(b => listButton(o.source, b, o.gain, o.bottles.filter(x => x !== b))),
        ...o.bottles.map(hideButton))));
  };
  // Built when opened: a book bottle can list 50 drinks, times 25 bottles.
  el.addEventListener('toggle', () => { if (el.open) fill(); });
  if (o.rank === 1) { fill(); el.open = true; }
  return el;
}

const typeLabel = (b: Bottle) => (b.type ? TYPE[b.type] : '');

function rows(d: Unlocks): Node[] {
  if (view === 'pairs') {
    return d.pairs.map((p, i) => row({
      source: d.source, rank: i + 1, title: p.bottles.map(b => b.label).join(' + '), sub: p.only_together ? `${drinksWord(p.only_together)} only with both` : 'Each adds its own drinks',
      gain: p.unlocks, drinks: p.drinks, bottles: p.bottles,
    }));
  }
  if (view === 'three') {
    return d.next_three.map((s, i) => row({
      source: d.source, rank: i + 1, title: s.label, sub: `${d.makeable_now + s.running_total} drinks in total after this one`,
      gain: s.unlocks, note: s.unlocks ? undefined : 'Adds nothing yet. It sets up the next one.', drinks: s.drinks, bottles: [s],
    }));
  }
  return d.singles.map((b, i) => row({ source: d.source, rank: i + 1, title: b.label, sub: typeLabel(b), gain: b.unlocks, drinks: b.drinks, bottles: [b] }));
}

function headline(d: Unlocks) {
  const book = d.source === 'books' ? ' in the books' : ' of our own recipes';
  const best = view === 'three' ? d.next_three.at(-1)?.running_total : null;
  return h('p', { class: 'nb-headline' },
    `You can make ${d.makeable_now} of ${d.drinks_total} drinks${book} right now.`,
    best ? ` These three, bought in this order, take it to ${d.makeable_now + best}.` : '');
}

function render() {
  if (!data) return;
  const items = rows(data);
  const unread = unreadNote(data.recipes_unread);
  list.replaceChildren(
    ...(data.stale ? [h('div', { class: 'notice notice--warn' },
      `The book list can't be reached, so this is the last answer it gave${data.as_of ? ` (${timeAgo(data.as_of)})` : ''}.`)] : []),
    headline(data),
    ...(unread ? [unread] : []),
    items.length ? h('div', { class: 'nb-rows' }, ...items) : emptyBlock(data));
  renderHidden(data);
}

function emptyBlock(d: Unlocks) {
  if (view === 'pairs') return stateBlock('empty', 'No pair adds a drink', 'Try a different kind of bottle, or count drinks that need a grocery run.');
  if (d.source === 'ours') {
    return stateBlock('empty', 'No single bottle adds one of our drinks', 'What is missing needs two or more things. Look at Best pair, or see what the books say.',
      { label: 'Try the books', onClick: () => { $<HTMLInputElement>('input[name="nb-source"][value="books"]')!.checked = true; void load(); } });
  }
  return stateBlock('empty', 'Nothing to suggest here', 'Try a different kind of bottle.');
}

function renderHidden(d: Unlocks) {
  hiddenBox.replaceChildren(...(d.hidden.length ? [h('details', { class: 'nb-hidden' },
    h('summary', {}, `Not suggested (${d.hidden.length})`),
    h('ul', {}, ...d.hidden.map(b => h('li', {}, h('span', {}, b.label),
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', 'aria-label': `Suggest ${b.label} again`, onclick: on(() => void hide(b, false)) }, 'Suggest again')))))] : []));
}

// ---------------------------------------------------------------- owner

async function load(quiet = false) {
  ctl?.abort();
  const mine = ctl = new AbortController();
  if (!quiet) list.replaceChildren(stateBlock('loading', source() === 'books' ? 'Going through the books...' : 'Checking the shelf...'));
  list.setAttribute('aria-busy', 'true');
  try {
    const [d] = await Promise.all([getUnlocks({ source: source(), types: picked('nb-types').split(',') as BottleType[], groceries: groceries.checked }, mine.signal), loadListed()]);
    if (mine.signal.aborted) return;
    data = d;
    if (d.bottles.length) $('#nb-bottles')!.replaceChildren(...d.bottles.map(b => h('option', { value: b })));
    render();
    live.textContent = `${d.singles.length} bottles suggested.`;
  } catch (err) {
    if (mine.signal.aborted) return;
    data = null;
    hiddenBox.replaceChildren();
    const books = err instanceof ApiError && err.code === 'books_offline';
    list.replaceChildren(stateBlock('error', books ? "The books can't be reached" : 'Could not work out the list',
      books ? 'They live on the home server. Our own recipes still work.' : friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    if (ctl === mine) list.removeAttribute('aria-busy');
  }
}

/** Only for the buttons' wording, so a failure doesn't matter: adding something twice does nothing. */
async function loadListed() {
  const lines = await getShopping().then(s => s.lines, () => []);
  listed.clear();
  for (const l of lines) { listed.add(l.label.toLowerCase()); if (l.ingredient_id) listed.add(`#${l.ingredient_id}`); }
}

async function hide(b: { key: string; label: string }, hidden: boolean) {
  try {
    await setHidden(source(), b, hidden);
    toast(hidden ? `${b.label} won't be suggested in this list` : `${b.label} can be suggested again`);
    await load(true);
    list.setAttribute('tabindex', '-1');
    list.focus({ preventScroll: true });
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

function answerSide(from: Source, title: string, side: WhatIfSide | null, missing: string, unread?: number) {
  const body = !side ? h('p', { class: 'muted' }, missing)
    : side.on_shelf ? h('p', {}, `${side.label} is already on the shelf.`)
      : !side.unlocks ? h('p', {}, `${side.label} doesn't add a drink by itself.`)
        : h('details', { class: 'nb-side' }, h('summary', {}, h('b', {}, `+${drinksWord(side.unlocks)}`), ` with ${side.label}`), drinkList(side.drinks));
  return h('div', { class: 'nb-answer__side' }, h('h3', { class: 'cr-label' }, title), side && !side.on_shelf ? similarNote(side) : null, body,
    side && !side.on_shelf ? unreadNote(unread) : null,
    side && !side.on_shelf ? h('div', {}, listButton(from, side, side.unlocks)) : null);
}

async function ask() {
  const bottle = input.value.trim();
  if (bottle.length < 2) { answer.replaceChildren(h('p', { class: 'form-error' }, 'Type the name of a bottle.')); input.focus(); return; }
  askCtl?.abort();
  const mine = askCtl = new AbortController();
  check.disabled = true;
  answer.replaceChildren(h('p', { class: 'muted' }, 'Checking...'));
  try {
    const r = await whatIf(bottle, groceries.checked, mine.signal);
    if (mine.signal.aborted) return;
    answer.replaceChildren(h('div', { class: 'nb-answer' },
      answerSide('ours', 'Our recipes', r.ours, `Bar Assistant has no ingredient called "${r.asked}", so none of our recipes ask for it.`, r.recipes_unread),
      answerSide('books', 'The bar books', r.books, r.books_offline ? "The books can't be reached right now." : `No book recipe asks for "${r.asked}".`)));
  } catch (err) {
    if (!mine.signal.aborted) answer.replaceChildren(h('p', { class: 'form-error' }, friendlyError(err)));
  } finally {
    if (askCtl === mine) check.disabled = false;
  }
}

function select(next: View, focus = false) {
  view = next;
  for (const t of tabs) {
    const yes = t.dataset.nbView === next;
    t.setAttribute('aria-selected', String(yes));
    t.tabIndex = yes ? 0 : -1;
    if (yes) { list.setAttribute('aria-labelledby', t.id); if (focus) t.focus(); }
  }
  render();
}

// ---------------------------------------------------------------- friends

async function loadFriend() {
  ctl?.abort();
  const mine = ctl = new AbortController();
  friend.replaceChildren(stateBlock('loading', 'Checking the shelf...'));
  try {
    const items = await getBringList(mine.signal);
    if (mine.signal.aborted) return;
    friend.replaceChildren(items.length
      ? h('ol', { class: 'nb-bring' }, ...items.map((b, i) => h('li', { class: 'nb-bring__item' },
        h('span', { class: 'nb-row__rank' }, i + 1),
        h('div', { class: 'nb-row__main' },
          h('strong', { class: 'nb-row__title' }, b.label),
          h('span', { class: 'nb-row__sub' }, `Opens up ${drinksWord(b.unlocks)}${b.source === 'books' ? ' from the bar books' : ' on our list'}${examples(b)}.`)))))
      : stateBlock('empty', 'The shelf is in good shape', 'Nothing obvious is missing. Just bring yourself.'));
  } catch (err) {
    if (!mine.signal.aborted) friend.replaceChildren(stateBlock('error', 'Could not load the list', friendlyError(err), { label: 'Try again', onClick: () => void loadFriend() }));
  }
}

// ---------------------------------------------------------------- start

function start() {
  const role = getSession()?.role;
  const isOwner = role === 'owner';
  const isFriend = !isOwner && canSeeSpecs(role);
  ctl?.abort();
  askCtl?.abort();
  owner.hidden = !isOwner;
  friend.hidden = !isFriend;
  gate.replaceChildren();
  if (!isOwner) { data = null; for (const box of [list, hiddenBox, answer, $('#nb-bottles')!, live]) box.replaceChildren(); }
  if (!isFriend) friend.replaceChildren();
  $('[data-nb-title]')!.textContent = isFriend ? 'What to bring' : 'Best next bottle';
  $('[data-nb-lede]')!.textContent = isFriend ? 'Coming over and want to bring a bottle? These open up the most drinks. Check with us first so two people don\'t bring the same one.'
    : 'Which bottle adds the most cocktails, given what is already on the shelf.';
  if (isOwner) void load();
  else if (isFriend) void loadFriend();
  else {
    gate.replaceChildren(stateBlock('empty', role ? 'This one is for friends of the bar' : 'Sign in to see the list',
      role ? 'Sign in with the friend password to see what to bring.' : 'Use your friend or owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
  }
}

for (const r of $$<HTMLInputElement>('input[name="nb-source"], input[name="nb-types"]')) r.addEventListener('change', () => void load());
groceries.addEventListener('change', () => { void load(); if (answer.childElementCount) void ask(); });
form.addEventListener('submit', e => { e.preventDefault(); void ask(); });
input.addEventListener('input', () => { if (!input.value) { askCtl?.abort(); check.disabled = false; answer.replaceChildren(); } });
for (const t of tabs) {
  t.addEventListener('click', () => select(t.dataset.nbView as View));
  t.addEventListener('keydown', e => {
    const i = tabs.indexOf(t);
    const next = e.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : e.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length]
      : e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs.at(-1) : null;
    if (next) { e.preventDefault(); select(next.dataset.nbView as View, true); }
  });
}
onSessionChange(() => start());
start();
