// /stock/ (owner and staff): everything Bar Assistant knows, with a switch each. The owner can add what isn't there.
import { ApiError } from '../lib/api';
import { bottleImage } from '../lib/bottle-ui';
import { KINDS, leftText, shrinkPhoto, type BottleKind } from '../lib/bottles';
import { openDialog, setupDialog } from '../lib/dialogs';
import { $, $$, h, stateBlock, toast } from '../lib/dom';
import { errCode, staffError } from '../lib/queue-ui';
import { canRunQueue, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { addItem, countsAs, getStock, groups, headings, kindFromName, markItem, plain, showItem, type Stock, type StockBottle, type StockItem } from '../lib/stock';

const gate = $('[data-st-gate]')!;
const page = $('[data-st]')!;
const list = $('[data-st-list]')!;
const notes = $('[data-st-notes]')!;
const live = $('[data-st-live]')!;
const search = $<HTMLInputElement>('#st-q')!;
const group = $<HTMLSelectElement>('#st-group')!;
const addBtn = $<HTMLButtonElement>('[data-st-add]')!;
const on = (fn: () => void) => fn as EventListener;
const RELOAD_AFTER_MS = 20_000;
const LOOK_EVERY_MS = 5 * 60_000; // rarely: every look has Bar Assistant send its whole list

let stock: Stock | null = null;
let ctl: AbortController | null = null;
let loading = false;
let readAt = 0;
/** A list was thrown away because of a tap: read it again once every tap is through. */
let missed = false;
/** Tapped, and Bar Assistant hasn't answered yet. */
const want = new Map<number, boolean>();
let sending: number | null = null;
let opened: number | null = null; // the row with its details open
const rows = new Map<number, HTMLElement>();

const show = () => $<HTMLInputElement>('[name="st-show"]:checked')!.value as 'all' | 'in' | 'out';
const isIn = (i: StockItem) => want.get(i.id) ?? i.in_stock;
const find = (id: number) => stock?.items.find(i => i.id === id);

// ---------------------------------------------------------------- loading

async function load(quiet = false) {
  if (!canRunQueue(getSession()?.role)) {
    ctl?.abort();
    stock = null;
    page.hidden = true;
    gate.replaceChildren(stateBlock('empty', 'Owner and staff only', 'Sign in with the owner or staff password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  ctl?.abort();
  const { signal } = (ctl = new AbortController());
  loading = true;
  if (!stock) gate.replaceChildren(stateBlock('loading', 'Counting bottles...'));
  try {
    const fresh = await getStock(signal);
    if (signal.aborted) return;
    readAt = Date.now();
    const same = stock && JSON.stringify(stock) === JSON.stringify(fresh);
    const first = !stock;
    stock = fresh;
    if (first) resume();
    gate.replaceChildren();
    page.hidden = false;
    if (!same) render();
    if (want.size && !running) void send();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || signal.aborted) return;
    if (quiet && stock) return;
    page.hidden = true;
    stock = null;
    gate.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void load() }));
  } finally {
    if (ctl?.signal === signal) loading = false;
  }
}

/** Somebody else, or Bar Assistant itself, may have changed things while this page was in the background. */
function comeBack() {
  if (document.hidden || !stock || loading || want.size || Date.now() - readAt < RELOAD_AFTER_MS) return;
  void load(true);
}

// ---------------------------------------------------------------- the list

const kindLabel = (k: BottleKind | null) => KINDS.find(x => x.id === k)?.label ?? '';
const bottleText = (b: StockBottle) => [b.level_ml === 0 ? 'empty' : b.level_ml === b.size_ml ? 'full' : leftText(b), b.spares ? `${b.spares} spare${b.spares === 1 ? '' : 's'}` : null].filter(Boolean).join(', ');

function render() {
  const s = stock!;
  const heads = headings(s.items);
  const all = groups(s.items);
  const at = group.value;
  group.replaceChildren(h('option', { value: '' }, 'Every kind'), ...all.map(g => h('option', { value: g.label }, g.label)));
  if (all.some(g => g.label === at)) group.value = at;
  addBtn.hidden = !s.can_add;
  notes.replaceChildren(...[
    s.checked ? null : h('p', { class: 'notice notice--warn' }, 'Bar Assistant can\'t be reached right now. This is what it said last.'),
    s.can_mark ? null : h('p', { class: 'notice notice--warn' }, 'Marking things in or out isn\'t set up on the server yet, so this is only a look.'),
  ].filter(x => x !== null));
  rows.clear();
  const focus = document.activeElement?.closest<HTMLElement>('.st-row')?.id;
  list.replaceChildren(...all.map(g => h('section', { class: 'st-group', 'data-group': g.label, 'aria-labelledby': `g-${g.id}` },
    h('h2', { class: 'menu-section__title', id: `g-${g.id}` }, g.label, h('span', { class: 'st-group__n', 'data-count': true })),
    h('ul', { class: 'st-list' }, ...g.items.map(i => {
      const el = row(i);
      el.dataset.text = plain([i.name, kindLabel(i.kind), g.label, ...(i.bottles ?? []).map(b => b.label)].join(' '));
      if (heads.has(i.id)) el.dataset.heading = '1';
      rows.set(i.id, el);
      return el;
    })))), h('div', { 'data-st-end': true }));
  if (focus) $<HTMLElement>('input, button', document.getElementById(focus) ?? undefined)?.focus({ preventScroll: true });
  filter();
}

function row(i: StockItem) {
  const box: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', 'aria-label': `${i.name} in stock`, onchange: on(() => mark(i.id, box.checked)) });
  box.disabled = !stock!.can_mark;
  const name = stock!.can_add || i.bottles
    ? h('button', { type: 'button', 'aria-expanded': String(opened === i.id), onclick: on(() => toggleMore(i.id)) }, i.name)
    : i.name;
  const el = h('li', { class: 'st-row', id: `i-${i.id}` },
    h('span', { class: 'bt-row__pic', 'aria-hidden': 'true' }, bottleImage(i.photo)),
    h('div', {}, h('h3', { class: 'st-row__name' }, name), h('p', { class: 'st-row__meta' })),
    h('label', { class: 'st-switch' }, box, h('span', { 'aria-hidden': 'true' })));
  paint(i, el);
  if (opened === i.id) el.append(more(i));
  return el;
}

/** What can change about a row while it stays where it is. */
function paint(i: StockItem, el = rows.get(i.id)) {
  if (!el) return;
  const now = isIn(i);
  el.classList.toggle('is-in', now);
  if (now) delete el.dataset.heading; // somebody has it, so it counts and stays in the list
  if (want.has(i.id)) el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  $<HTMLInputElement>('.st-switch input', el)!.checked = now;
  $('.st-switch span', el)!.textContent = now ? 'In' : 'Out';
  const bottle = i.bottles?.[0];
  $('.st-row__meta', el)!.textContent = [
    i.abv ? `${i.abv}%` : null,
    bottle ? (i.bottles!.length > 1 ? `${i.bottles!.length} bottles` : bottleText(bottle)) : null,
    i.bottles && i.kind && !i.on_shelf ? 'not on the Shelf page' : null,
  ].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- finding

/** Rows stay put while marking, whatever the filter says: this only runs when the person asks for another list. */
function filter() {
  const words = plain(search.value).split(' ').filter(Boolean);
  const which = show();
  let n = 0;
  let elsewhere = 0;
  for (const i of stock!.items) {
    const el = rows.get(i.id)!;
    const hit = words.every(w => el.dataset.text!.includes(w)) && (words.length > 0 || !el.dataset.heading);
    const here = hit && (which === 'all' || isIn(i) === (which === 'in')) && (!group.value || el.closest<HTMLElement>('[data-group]')!.dataset.group === group.value);
    el.hidden = !here;
    if (here) n++;
    else if (hit) elsewhere++;
  }
  for (const g of $$('[data-group]', list)) g.hidden = !$('.st-row:not([hidden])', g);
  count();
  end(n, words.length ? elsewhere : 0);
}

function count() {
  const items = stock!.items.filter(i => !rows.get(i.id)?.dataset.heading);
  const inNow = items.filter(isIn).length;
  for (const [k, n] of [['all', items.length], ['in', inNow], ['out', items.length - inNow]] as const) $(`[data-n="${k}"]`)!.textContent = String(n);
  for (const g of $$('[data-group]', list)) {
    const own = $$('.st-row', g).filter(el => !el.dataset.heading);
    $('[data-count]', g)!.textContent = `${own.filter(el => el.classList.contains('is-in')).length} of ${own.length} in`;
  }
}

/** Under the list: what to do when it isn't there. */
function end(n: number, elsewhere: number) {
  const text = search.value.trim();
  const exact = stock!.items.some(i => plain(i.name) === plain(text));
  const add = text && !exact && stock!.can_add ? h('button', { class: `btn${n ? '' : ' btn--primary'}`, type: 'button', onclick: on(() => openAdd(text)) }, `Add "${text}"`) : null;
  const everywhere = elsewhere ? h('button', { class: 'btn', type: 'button', onclick: on(() => {
    $<HTMLInputElement>('[name="st-show"][value="all"]')!.checked = true;
    group.value = '';
    filter();
  }) }, `Show ${elsewhere} more in the rest of the list`) : null;
  const nothing = n ? null
    : text ? h('p', {}, elsewhere ? `No "${text}" in this part of the list.` : `Nothing called "${text}" yet.${stock!.can_add ? '' : ' The owner can add it.'}`)
      : h('p', {}, show() === 'out' ? 'Nothing is out.' : 'Nothing here.');
  const parts = [nothing, everywhere, elsewhere && !n ? null : add].filter(x => x !== null);
  $('[data-st-end]', list)!.replaceChildren(...(parts.length ? [h('div', { class: 'st-none' }, ...parts)] : []));
  live.textContent = text ? `${n} found` : '';
}

/** A new search starts at the top, not wherever the last one was scrolled to. */
function toTop() {
  const top = page.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle($('.st-bar')!).top) || 0);
  if (window.scrollY > top) window.scrollTo({ top, behavior: 'instant' });
}

// ---------------------------------------------------------------- in and out

let running = false;
function mark(id: number, to: boolean) {
  const i = find(id);
  if (i && i.in_stock === to && sending !== id) want.delete(id); // a wrong tap taken back before it went out
  else want.set(id, to);
  if (loading) { // a list that was read before this tap would flip it back
    ctl?.abort();
    loading = false;
    missed = true;
  }
  if (i) paint(i);
  count();
  keep();
  if (!running) void send();
}

const names = (ids: number[]) => {
  const all = ids.map(id => find(id)?.name).filter(Boolean);
  return all.length > 4 ? `${all.slice(0, 3).join(', ')} and ${all.length - 3} more` : all.join(', ');
};

/** Bar Assistant takes one change at a time, so a row of quick taps goes out one after another. */
async function send() {
  running = true;
  let failed = 0;
  while (want.size) {
    const [id, to] = want.entries().next().value!;
    const name = find(id)?.name ?? '';
    sending = id;
    try {
      const r = await markItem(id, to);
      if (!stock) break;
      if (want.get(id) === to) want.delete(id); // else it was flipped back meanwhile: once more
      failed = 0;
      put(r.items);
      const also = r.items.filter(i => i.id !== id && i.in_stock === to).map(i => i.name);
      const are = also.length > 1 ? 'are' : 'is';
      live.textContent = `${name} is ${to ? 'in' : 'out'}`;
      const say = [
        !also.length ? null : to ? `${also.join(' and ')} ${are} back in too.` : `That was the last one, so ${also.join(' and ')} ${are} out too.`,
        r.bottles === 'restored' ? `${name}: the bottle is back as it was.` : r.bottles === 'full' ? `${name} counts as a full bottle.` : null,
      ].filter(Boolean).join(' ');
      if (say) toast(say);
    } catch (err) {
      if (!stock) break; // signed out: that says what is lost
      const noAnswer = err instanceof ApiError && err.kind === 'network';
      if (noAnswer) await new Promise(done => setTimeout(done, 300)); // leaving the page looks the same for a moment
      if (gone || !stock) break; // still kept, for when the page is back
      const away = errCode(err) === 'ba_unavailable' || noAnswer;
      // Twice in a row means nothing gets through. The rest would each wait just as long to say the same.
      const lost = away && ++failed > 1 ? [...new Set([id, ...want.keys()])] : [id];
      if (lost.length > 1 || want.get(id) === to) for (const x of lost) want.delete(x);
      for (const x of lost) {
        const i = find(x);
        if (i) paint(i);
      }
      toast(`${names(lost)}: ${staffError(err)}`, 'error');
      if (away || errCode(err) === 'unknown_ingredient') missed = true;
      leaving = null; // stay, so that this gets read
    }
    sending = null;
    count();
    keep();
  }
  running = false;
  sending = null;
  if (gone) return;
  if (missed && stock) {
    missed = false;
    void load(true);
  }
  leave();
}

// What is still waiting outlives this page: a phone can close it at any moment.
const KEPT = 'stock-waiting';
const KEEP_MS = 10 * 60_000;
const LEAVE_AFTER_MS = 10_000;
const saving = $('[data-st-saving]')!;
let leaving: string | null = null;
let gone = false; // the page is closed, or asleep until somebody comes back to it
window.addEventListener('pagehide', () => { gone = true; });
window.addEventListener('pageshow', () => {
  gone = false;
  if (stock && want.size && !running) void send();
});

function keep() {
  try {
    if (want.size) sessionStorage.setItem(KEPT, JSON.stringify({ at: Date.now(), want: [...want] }));
    else sessionStorage.removeItem(KEPT);
  } catch { /* no storage: then only this page knows */ }
  saving.hidden = want.size < (leaving ? 1 : 2);
  saving.textContent = `Saving ${want.size === 1 ? 'the last change' : `${want.size} changes`}...`;
}

function resume() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as { at: number; want: [number, boolean][] } | null;
    if (kept && stock!.can_mark && Date.now() - kept.at < KEEP_MS) for (const [id, to] of kept.want) if ((find(id)?.in_stock ?? to) !== to) want.set(id, to);
  } catch { /* nothing usable */ }
  keep();
}

function leave() {
  if (leaving) location.href = leaving;
  leaving = null;
}

/** A link waits until everything is saved, but not for ever. */
document.addEventListener('click', e => {
  const a = (e.target as Element).closest('a');
  if (!a || !want.size || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.pathname === location.pathname) return;
  e.preventDefault();
  if (!leaving) setTimeout(leave, LEAVE_AFTER_MS);
  leaving = a.href;
  keep();
});

function put(items: StockItem[]) {
  for (const i of items) {
    if (!find(i.id)) continue;
    stock!.items = stock!.items.map(x => (x.id === i.id ? i : x));
    paint(i);
    const panel = $('.st-more', rows.get(i.id));
    if (panel && !panel.contains(document.activeElement)) panel.replaceWith(more(i));
  }
}

// ---------------------------------------------------------------- details (owner)

function toggleMore(id: number) {
  const before = opened;
  opened = before === id ? null : id;
  for (const x of [before, opened]) {
    const el = x === null ? undefined : rows.get(x);
    if (!el) continue;
    $('.st-more', el)?.remove();
    $('.st-row__name button', el)?.setAttribute('aria-expanded', String(opened === x));
    if (opened === x) el.append(more(find(x!)!));
  }
}

function more(i: StockItem) {
  const url = stock!.ba_url;
  const save = async (pick: { shown?: boolean; kind?: BottleKind | null }, back: () => void) => {
    panel.inert = true;
    try {
      const next = await showItem(i.id, pick);
      if (!stock) return;
      const moved = next.kind !== i.kind;
      stock.items = stock.items.map(x => (x.id === i.id ? { ...next, in_stock: isIn(next) } : x));
      if (moved) {
        render(); // it stands somewhere else now
        rows.get(i.id)!.hidden = false;
        rows.get(i.id)!.closest<HTMLElement>('[data-group]')!.hidden = false;
        rows.get(i.id)!.scrollIntoView({ block: 'center', behavior: 'instant' });
      } else {
        paint(next);
        panel.replaceWith(more(next));
      }
      $<HTMLElement>(pick.kind === undefined ? '.st-more input' : '.st-more select', rows.get(i.id))?.focus({ preventScroll: true });
    } catch (err) {
      back();
      toast(staffError(err), 'error');
    } finally {
      panel.inert = false;
    }
  };
  const shown: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', onchange: on(() => void save({ shown: shown.checked }, () => { shown.checked = !shown.checked; })) });
  shown.checked = i.on_shelf;
  const kind: HTMLSelectElement = h('select', { class: 'select', id: `kind-${i.id}`, onchange: on(() => void save({ kind: kind.value === 'none' ? null : kind.value as BottleKind }, () => { kind.value = i.kind ?? 'none'; })) },
    i.bottles?.length ? null : h('option', { value: 'none' }, 'Not a bottle'),
    ...KINDS.map(k => h('option', { value: k.id }, k.id === 'other' ? 'Another kind of bottle' : k.label)));
  kind.value = i.kind ?? 'none';
  const panel = h('div', { class: 'st-more' },
    h('label', { class: 'switch' }, shown, 'On the Shelf page'),
    h('p', { class: 'hint' }, 'Guests see it there while it\'s in stock.'),
    h('div', { class: 'field' }, h('label', { for: `kind-${i.id}` }, 'What is it?'), kind),
    h('ul', {},
      ...(i.bottles ?? []).map(b => h('li', {}, h('a', { href: `/bottles/#${b.id}` }, `${b.label}: ${bottleText(b)}`))),
      url ? h('li', {}, h('a', { href: `${url}/ingredients/${i.id}`, target: '_blank', rel: 'noopener' }, 'Rename or edit it in Bar Assistant')) : null));
  return panel;
}

// ---------------------------------------------------------------- adding

const dialog = $<HTMLDialogElement>('#add-dialog')!;
const form = $<HTMLFormElement>('[data-add]')!;
const f = {
  name: $<HTMLInputElement>('#add-name')!, kind: $<HTMLSelectElement>('#add-kind')!, up: $<HTMLInputElement>('#add-up')!, abv: $<HTMLInputElement>('#add-abv')!,
  inStock: $<HTMLInputElement>('#add-in')!, file: $<HTMLInputElement>('#add-photo')!,
};
const twin = $('#add-twin')!;
const error = $('[data-add-error]')!;
const okBtn = $<HTMLButtonElement>('[data-add-ok]')!;
const pic = $('[data-add-pic]')!;
const noPhoto = $('[data-add-nophoto]')!;
let photo: string | null = null;
const own = new Set<HTMLElement>(); // fields the person filled in: no more guesses there

function openAdd(name: string) {
  if (name && name.toLowerCase() !== f.name.value.trim().toLowerCase()) resetForm(); // what is left there was about something else
  error.textContent = '';
  // Nobody types capitals into a search.
  if (name) f.name.value = name === name.toLowerCase() ? name.replace(/(^|[\s(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : name;
  $('#add-ups')!.replaceChildren(...stock!.items.map(i => h('option', { value: i.name })));
  guess();
  openDialog(dialog, f.name.value ? f.kind : f.name);
}

const pickedKind = (): BottleKind | null | undefined => (f.kind.value === '' ? undefined : f.kind.value === 'none' ? null : f.kind.value as BottleKind);

/** Fills in what the name gives away, and says so when it is there already. */
function guess() {
  if (!stock) return;
  if (!own.has(f.kind)) {
    const k = kindFromName(f.name.value);
    f.kind.value = k === undefined ? '' : k ?? 'none';
  }
  if (!own.has(f.up)) f.up.value = countsAs(f.name.value, pickedKind(), stock.items)?.name ?? '';
  const there = stock.items.find(i => plain(i.name) !== '' && plain(i.name) === plain(f.name.value));
  sayTwin(there?.name ?? null);
}

function sayTwin(name: string | null) {
  twin.replaceChildren(...(name ? [`${name} is on the list already. `, h('button', { class: 'linkish', type: 'button', onclick: on(() => {
    dialog.close();
    resetForm();
    lookUp(name);
  }) }, 'Show it')] : []));
}

/** Puts one item in view, whatever was being looked at. */
function lookUp(name: string) {
  search.value = name;
  $<HTMLInputElement>('[name="st-show"][value="all"]')!.checked = true;
  group.value = '';
  filter();
  toTop();
}

function setPhoto(data: string | null) {
  photo = data;
  pic.hidden = noPhoto.hidden = !data;
  $('[data-add-photo]')!.textContent = data ? 'Change' : 'Add a photo';
  pic.replaceChildren(...(data ? [bottleImage(data, true)] : []));
}

function resetForm() {
  form.reset();
  own.clear();
  setPhoto(null);
  sayTwin(null);
  error.textContent = '';
}

const asData = (b: Blob) => new Promise<string>((done, failed) => {
  const r = new FileReader();
  r.onload = () => done(r.result as string);
  r.onerror = () => failed(r.error);
  r.readAsDataURL(b);
});

let busy = false;
async function add() {
  if (busy) return;
  const name = f.name.value.trim();
  const kind = pickedKind();
  const abv = f.abv.value.trim() ? Number(f.abv.value.trim().replace(',', '.').replace(/%$/, '')) : null;
  const up = f.up.value.trim();
  const parent = up ? stock!.items.find(i => i.name === up) ?? stock!.items.find(i => plain(up) !== '' && plain(i.name) === plain(up)) : null;
  const wrong = !name ? 'What is it called?' : kind === undefined ? 'Pick what it is.' : up && !parent ? 'Pick what it counts as from the list, or leave that empty.'
    : abv !== null && !(abv >= 0 && abv <= 100) ? 'ABV is a number from 0 to 100.' : '';
  error.textContent = wrong;
  if (wrong || kind === undefined) return;
  busy = true;
  okBtn.textContent = 'Adding...';
  try {
    const r = await addItem({ name, kind, abv, parent_id: parent?.id ?? null, in_stock: f.inStock.checked, photo });
    const short = r.in_stock !== f.inStock.checked ? 'it isn\'t marked in stock yet. Flip its switch.' : r.photo_saved ? '' : 'the photo didn\'t make it. You can add one in Bar Assistant.';
    const still = f.name.value.trim() === name; // else it was closed meanwhile, and opened for the next one
    if (still) dialog.close(); // first: a message inside it would go with it
    if (short) toast(`${name} was added, but ${short}`, 'error');
    else toast(`${name} is on the list and in Bar Assistant`, 'success');
    if (still) {
      resetForm();
      search.value = '';
    }
    if (r.item && stock) {
      stock.items.push(r.item);
      render();
    } else await load(true);
    if (!still) return;
    $<HTMLInputElement>('[name="st-show"][value="all"]')!.checked = true;
    group.value = '';
    filter();
    const el = rows.get(r.id);
    el?.classList.add('is-new');
    el?.scrollIntoView({ block: 'center', behavior: 'instant' });
    $<HTMLElement>('input', el)?.focus({ preventScroll: true });
  } catch (err) {
    if (errCode(err) === 'exists' && err instanceof ApiError) {
      const there = (err.data.item as StockItem | undefined)?.name ?? name;
      if (!stock?.items.some(i => i.name === there)) await load(true);
      if (dialog.open) sayTwin(there);
      else toast(`${there} is on the list already.`, 'error');
    } else {
      error.textContent = staffError(err);
      if (!dialog.open) toast(`${name}: ${staffError(err)}`, 'error');
    }
  } finally {
    busy = false;
    okBtn.textContent = 'Add it';
  }
}

setupDialog(dialog);
f.name.addEventListener('input', guess);
f.kind.addEventListener('change', () => { own.add(f.kind); guess(); });
f.up.addEventListener('input', () => own.add(f.up));
f.file.addEventListener('change', async () => {
  const chosen = f.file.files?.[0];
  f.file.value = '';
  if (!chosen) return;
  try {
    setPhoto(await asData(await shrinkPhoto(chosen)));
  } catch {
    toast('Could not read that photo. Try a JPEG or PNG.', 'error');
  }
});
noPhoto.addEventListener('click', () => { setPhoto(null); f.file.focus(); });
form.addEventListener('submit', e => { e.preventDefault(); void add(); });
// "Next" on a phone's keyboard is Enter, and that would add it before anybody saw what was guessed.
for (const [from, to] of [[f.name, f.kind], [f.up, f.abv]] as const) from.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  to.focus();
});

addBtn.addEventListener('click', () => {
  const text = search.value.trim();
  openAdd(text && !stock!.items.some(i => plain(i.name) === plain(text)) ? text : '');
});
search.addEventListener('input', () => { filter(); toTop(); });
search.addEventListener('keydown', e => { if (e.key === 'Enter') search.blur(); }); // puts the phone's keyboard away
group.addEventListener('change', () => { filter(); toTop(); });
for (const r of $$<HTMLInputElement>('[name="st-show"]')) r.addEventListener('change', () => { filter(); toTop(); });
document.addEventListener('visibilitychange', comeBack);
for (const back of ['pageshow', 'focus', 'online']) window.addEventListener(back, comeBack);
setInterval(comeBack, LOOK_EVERY_MS);
window.addEventListener('beforeunload', e => { if (want.size) e.preventDefault(); });
onSessionChange(() => {
  if (want.size) toast(`Not saved: ${names([...want.keys()])}`, 'error');
  want.clear();
  keep();
  stock = null;
  opened = null;
  void load();
});
void load();
