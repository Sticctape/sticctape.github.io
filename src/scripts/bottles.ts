// /bottles/ (owner): every bottle, how full it is, and what it is linked to in Bar Assistant.
// The address says what is open: /bottles/ is the list, #recount the recount page, #new a new bottle, #<id> an existing one.
import {
  KINDS, byKind, confirmLevel, createBottle, deleteBottle, leftText, listBottles, listIngredients, markStock, openSpare, quarters, removePhoto, saveBottle,
  setLevel, shrinkPhoto, toRecount, uploadPhoto, type Bottle, type BottleBody, type BottleKind, type OwnerShelf,
} from '../lib/bottles';
import { bottleImage } from '../lib/bottle-ui';
import { $, h, stateBlock, toast } from '../lib/dom';
import { confirmAction, errCode, staffError } from '../lib/queue-ui';
import { getSession } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { guardForm } from '../lib/signout';

const LEVELS = [
  { n: 0, short: 'Empty', say: 'empty' },
  { n: 1, short: '\u00bc', say: 'a quarter full' },
  { n: 2, short: '\u00bd', say: 'half full' },
  { n: 3, short: '\u00be', say: 'three quarters full' },
  { n: 4, short: 'Full', say: 'full' },
];
const SIZES = [375, 500, 700, 750, 1000, 1750];

const host = $('[data-bt]')!;
const head = $('[data-bt-head]')!;
const live = $('[data-bt-live]')!;
const isOwner = () => getSession()?.role === 'owner';
const on = (fn: () => void) => fn as EventListener;
/** "Campari" and "Campari" is one Campari. */
const title = (b: { brand: string; name: string }) => (b.name.toLowerCase().includes(b.brand.toLowerCase()) ? b.name : `${b.brand} ${b.name}`);
const drinks = (n: number) => `${n} drink${n === 1 ? '' : 's'}`;
const size = (ml: number) => (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`);

let shelf: OwnerShelf | null = null;
let dirty = false;
let shown = '';
let ctl: AbortController | null = null;
let query = '';
let onlyOpen = false;
const busy = new Set<string>();   // bottles with a change on its way
const notNow = new Set<string>(); // offers waved off until the page is reloaded

// ---------------------------------------------------------------- navigation

function go(hash: string) {
  if (location.hash.slice(1) === hash) void route();
  else location.hash = hash;
}

async function route() {
  const to = location.hash.slice(1);
  if (dirty && to !== shown) {
    if (!await confirmAction({ title: 'Leave without saving?', body: 'Your changes to this bottle will be lost.', ok: 'Leave', cancel: 'Keep editing', danger: true })) {
      history.replaceState(null, '', shown ? `#${shown}` : location.pathname);
      return;
    }
  }
  const from = shown;
  shown = to;
  dirty = false;
  head.hidden = !!to;
  ctl?.abort();
  const { signal } = (ctl = new AbortController());
  if (!isOwner()) {
    head.hidden = false;
    shelf = null;
    host.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (!shelf) host.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    const fresh = await listBottles(signal);
    if (signal.aborted) return;
    shelf = fresh;
    if (!to) {
      renderList();
      if (from && from !== 'new' && from !== 'recount') document.getElementById(`b-${from}`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
      return;
    }
    if (to === 'recount') {
      renderRecount();
      return;
    }
    const b = shelf.bottles.find(x => x.id === to) ?? null;
    if (!b && to !== 'new') host.replaceChildren(stateBlock('empty', 'That bottle is gone', undefined, { label: 'All bottles', onClick: () => go('') }));
    else renderEditor(b);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    host.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void route() }));
  }
}

// ---------------------------------------------------------------- list

/** Something about this bottle is waiting for the owner. */
const isOpen = (b: Bottle) => b.level_ml === null || !!b.offer || !b.ingredient || b.ingredient.missing;

function renderList() {
  if (!shelf!.bottles.length) {
    host.replaceChildren(stateBlock('empty', 'No bottles yet', 'Add the first one. A photo from your phone is fine.', { label: 'Add a bottle', onClick: () => go('new') }));
    return;
  }
  const q: HTMLInputElement = h('input', { class: 'input', type: 'search', id: 'bt-q', placeholder: 'Find a bottle', autocomplete: 'off', maxlength: 80, oninput: on(() => { query = q.value; renderRows(); }) });
  q.value = query;
  const only: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', onchange: on(() => { onlyOpen = only.checked; renderRows(); }) });
  only.checked = onlyOpen;
  host.replaceChildren(
    h('div', { class: 'bt-tools' },
      h('label', { class: 'visually-hidden', for: 'bt-q' }, 'Find a bottle by name'), q,
      h('label', { class: 'switch' }, only, 'Needs a look'),
      h('a', { class: 'btn', href: '#recount' }, 'Recount'),
      h('button', { class: 'btn btn--primary', type: 'button', onclick: on(() => go('new')) }, 'Add a bottle')),
    h('p', { class: 'bt-count', 'data-count': true }),
    ...(shelf!.stock_checked ? [] : [h('p', { class: 'notice notice--warn' }, 'Bar Assistant can\'t be reached. Levels still save, but stock isn\'t checked.')]),
    h('div', { 'data-rows': true }),
  );
  renderRows();
}

function renderCount() {
  const all = shelf!.bottles;
  const counted = all.filter(b => b.level_ml !== null).length;
  $('[data-count]', host)!.textContent = `${all.length} bottle${all.length === 1 ? '' : 's'}, ${counted === all.length ? 'all counted' : `${counted} counted`}`;
}

function renderRows() {
  const want = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kindLabel = (k: string) => KINDS.find(x => x.id === k)?.label ?? '';
  const list = shelf!.bottles.filter(b => {
    const text = `${title(b)} ${b.style ?? ''} ${kindLabel(b.kind)} ${b.ingredient?.name ?? ''}`.toLowerCase();
    return want.every(w => text.includes(w)) && (!onlyOpen || isOpen(b));
  });
  renderCount();
  $('[data-rows]', host)!.replaceChildren(...(list.length
    ? byKind(list).map(k => h('section', { class: 'bt-kind', 'aria-labelledby': `k-${k.id}` },
      h('h2', { class: 'menu-section__title', id: `k-${k.id}` }, k.label),
      h('ul', { class: 'bt-list' }, ...k.bottles.map(row))))
    : [stateBlock('empty', onlyOpen && !want.length ? 'Nothing needs a look' : 'No bottles match')]));
}

/** Puts the saved bottle back in its row. Rows stay put while tapping, whatever the filters say. */
function replace(b: Bottle, focus?: string) {
  if (!shelf || (shown && shown !== 'recount')) return;
  shelf.bottles = shelf.bottles.map(x => (x.id === b.id ? b : x));
  const old = document.getElementById(`b-${b.id}`);
  const next = shown ? recountRow(b) : row(b);
  old?.replaceWith(next);
  if (focus) ($<HTMLButtonElement>(`[data-k="${focus}"]`, next) ?? $('a', next))?.focus({ preventScroll: true });
  if (shown) renderProgress();
  else renderCount();
}

/** Runs one change to a bottle. A second tap on the same bottle waits for the first to finish. */
async function change(b: Bottle, run: () => Promise<Bottle>, say: (b: Bottle) => string, focus?: string) {
  if (busy.has(b.id)) return;
  busy.add(b.id);
  document.getElementById(`b-${b.id}`)?.setAttribute('aria-busy', 'true');
  try {
    const next = await run();
    replace(next, focus);
    live.textContent = say(next);
    // Bottles of the same ingredient decide together whether it is out.
    const same = (x: Bottle) => x.id !== b.id && x.ingredient && x.ingredient.id === next.ingredient?.id;
    if (shelf?.bottles.some(same)) {
      const fresh = await listBottles().catch(() => null);
      for (const x of fresh?.bottles.filter(same) ?? []) if (!busy.has(x.id)) replace(x);
    }
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    busy.delete(b.id);
    document.getElementById(`b-${b.id}`)?.removeAttribute('aria-busy');
  }
}

function row(b: Bottle) {
  return h('li', { class: 'bt-row', id: `b-${b.id}` },
    h('a', { class: 'bt-row__pic', href: `#${b.id}`, tabindex: '-1', 'aria-hidden': 'true' }, bottleImage(b.photo)),
    h('div', { class: 'bt-row__main' },
      h('h3', { class: 'bt-row__name' }, h('a', { href: `#${b.id}` }, title(b))),
      h('p', { class: 'bt-row__meta' }, [
        size(b.size_ml), b.pours ? `${leftText(b)} after ${drinks(b.pours)}` : null, b.style, b.spares ? `${b.spares} spare${b.spares === 1 ? '' : 's'}` : null, b.target ? `keep ${b.target}` : null,
        b.ingredient && !b.ingredient.missing ? `pours as ${b.ingredient.name}${b.ingredient.in_stock === false ? ' (out in Bar Assistant)' : ''}` : null,
        b.listed ? null : 'not on the public shelf',
      ].filter(Boolean).join(' · ')),
      b.level_ml === null ? h('span', { class: 'badge badge--warn' }, 'Not counted yet') : null),
    levelButtons(b),
    ask(b),
  );
}

function levelButtons(b: Bottle) {
  const now = quarters(b);
  return h('div', { class: 'bt-level', role: 'group', 'aria-label': `How full is ${title(b)}?` }, ...LEVELS.map(l =>
    h('button', {
      type: 'button', class: `bt-level__b${now !== null && l.n <= now && l.n > 0 ? ' is-filled' : ''}`, 'data-k': `l${l.n}`,
      'aria-label': l.say, 'aria-pressed': String(now === l.n),
      onclick: on(() => void change(b, () => setLevel(b.id, l.n), n => `${title(n)} is ${l.say}`, `l${l.n}`)),
    }, l.short)));
}

// ---------------------------------------------------------------- recount

let recounting: string[] = []; // the bottles on the page, in the order they were when it opened
const checked = (b: Bottle) => b.level_ml !== null && b.pours === 0;

/** After a busy night: the countdown's guess next to every bottle it touched, one tap each. */
function renderRecount() {
  const todo = toRecount(shelf!.bottles);
  recounting = todo.map(b => b.id);
  const back = h('a', { class: 'btn btn--ghost btn--sm', href: '#' }, 'All bottles');
  if (!todo.length) {
    host.replaceChildren(h('div', { class: 'pm-edit__top' }, back, h('h1', { class: 'pm-edit__title bt-title' }, 'Recount')),
      stateBlock('empty', 'Nothing to recount', 'No drinks were poured since you last checked.'));
    return;
  }
  host.replaceChildren(
    h('div', { class: 'pm-edit__top' }, back, h('h1', { class: 'pm-edit__title bt-title' }, 'Recount')),
    h('p', { class: 'bt-recount__lede' }, 'Free pours drift from the recipe. Hold each bottle up: tap Looks right if the guess is close, or tap how full it really is.'),
    h('p', { class: 'bt-count', 'data-progress': true, role: 'status' }),
    h('ul', { class: 'bt-list' }, ...todo.map(recountRow)));
  renderProgress();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderProgress() {
  const left = shelf!.bottles.filter(b => recounting.includes(b.id) && !checked(b)).length;
  $('[data-progress]', host)!.textContent = left ? `${recounting.length - left} of ${recounting.length} checked` : 'All checked. The countdown starts over from here.';
}

function recountRow(b: Bottle) {
  return h('li', { class: `bt-row${checked(b) ? ' is-checked' : ''}`, id: `b-${b.id}` },
    h('span', { class: 'bt-row__pic', 'aria-hidden': 'true' }, bottleImage(b.photo)),
    h('div', { class: 'bt-row__main' },
      h('h2', { class: 'bt-row__name' }, title(b)),
      h('p', { class: 'bt-row__meta' }, b.level_ml === null
        ? 'Never counted, so drinks don\'t come off it yet'
        : `${leftText(b).replace(/^./, c => c.toUpperCase())}${b.pours ? ` after ${drinks(b.pours)}` : ''}${b.spares ? `, plus ${b.spares} unopened` : ''}`),
      checked(b) ? h('span', { class: 'badge badge--ok' }, 'Checked') : null),
    levelButtons(b),
    b.pours && b.level_ml !== null ? h('div', { class: 'bt-right' }, h('button', {
      class: 'btn btn--sm btn--primary', type: 'button', 'data-k': 'right', 'aria-label': `${title(b)} looks right`,
      onclick: on(() => void change(b, () => confirmLevel(b.id), n => `${title(n)} checked`, `l${quarters(b)}`)),
    }, 'Looks right')) : null,
  );
}

/** The one question worth asking about this bottle, if any. */
function ask(b: Bottle) {
  const line = (text: string, ...actions: (HTMLElement | null)[]) => h('div', { class: 'bt-ask' }, h('p', {}, text), h('div', { class: 'bt-ask__do' }, ...actions));
  if (b.level_ml === 0 && b.spares) {
    return line(`Finished. There ${b.spares === 1 ? 'is a spare' : `are ${b.spares} spares`}.`, h('button', {
      class: 'btn btn--sm btn--primary', type: 'button', onclick: on(() => void change(b, () => openSpare(b.id), n => `Opened a new ${title(n)}`, 'l4')),
    }, 'Open a spare'));
  }
  const ing = b.ingredient;
  if (b.offer && ing && !notNow.has(`${b.id}${b.offer}`)) {
    const out = b.offer === 'out';
    const later = h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: on(() => { notNow.add(`${b.id}${b.offer}`); replace(b, out ? 'l0' : 'l4'); }) }, 'Not now');
    const yes = shelf!.can_mark
      ? h('button', { class: 'btn btn--sm btn--primary', type: 'button', onclick: on(() => void change(b, async () => {
        const next = await markStock(b.id, !out);
        toast(`${ing.name} is ${out ? 'out of' : 'in'} stock in Bar Assistant`, 'success');
        return next;
      }, () => '', out ? 'l0' : 'l4')) }, out ? 'Mark it out' : 'Mark it in stock')
      : shelf!.ba_url
        ? h('a', { class: 'btn btn--sm', href: `${shelf!.ba_url}/ingredients/${ing.id}`, target: '_blank', rel: 'noopener' }, 'Change it in Bar Assistant')
        : null;
    return line(out
      ? `${b.pours ? 'Going by the drinks served, that' : 'That'} was the last of the ${ing.name}. ${shelf!.can_mark ? 'Mark it out in Bar Assistant? ' : 'Bar Assistant still has it in stock. '}Drinks that need it will show as out of stock.`
      : `You have a bottle of this, but Bar Assistant says ${ing.name} is out.`, yes, later);
  }
  if (ing?.missing) return line(`${ing.name || 'Its ingredient'} is no longer in Bar Assistant.`, h('a', { class: 'btn btn--sm', href: `#${b.id}` }, 'Pick another'));
  if (!ing) {
    return b.suggestion
      ? line(`Not linked yet. Does it pour as ${b.suggestion.name}?`,
        h('button', { class: 'btn btn--sm btn--primary', type: 'button', onclick: on(() => void change(b, () => saveBottle(b.id, b.version, { ingredient_id: b.suggestion!.id }), n => `Linked to ${n.ingredient?.name}`, 'l0')) }, 'Yes, link it'),
        h('a', { class: 'btn btn--sm btn--ghost', href: `#${b.id}` }, 'Something else'))
      : line('Not linked to an ingredient in Bar Assistant.', h('a', { class: 'btn btn--sm', href: `#${b.id}` }, 'Link it'));
  }
  return null;
}

// ---------------------------------------------------------------- editor

function field(id: string, label: string, input: HTMLElement, hint?: string | null) {
  input.id = id;
  if (hint) input.setAttribute('aria-describedby', `${id}-hint`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null);
}

function renderEditor(b: Bottle | null) {
  const touched = on(() => { dirty = true; });
  const input = (value: string | number | null | undefined, attrs: Record<string, string | number | boolean> = {}) => {
    const i = h('input', { class: 'input', autocomplete: 'off', ...attrs, oninput: touched });
    i.value = value == null ? '' : String(value);
    return i;
  };
  const f = {
    brand: input(b?.brand, { maxlength: 60, placeholder: 'Rittenhouse' }),
    name: input(b?.name, { maxlength: 80, placeholder: 'Straight Rye' }),
    kind: h('select', { class: 'select', onchange: touched }, h('option', { value: '' }, 'Pick one'), ...KINDS.map(k => h('option', { value: k.id }, k.label))),
    style: input(b?.style, { maxlength: 40, placeholder: 'Bottled-in-Bond' }),
    size: input(b?.size_ml ?? 750, { inputmode: 'numeric', list: 'bt-sizes', maxlength: 5 }),
    abv: input(b?.abv, { inputmode: 'decimal', maxlength: 5 }),
    level: h('select', { class: 'select', onchange: touched }, ...[...LEVELS].reverse().map(l => h('option', { value: l.n }, l.n === 0 ? 'Empty' : l.say.charAt(0).toUpperCase() + l.say.slice(1)))),
    spares: input(b?.spares ?? 0, { inputmode: 'numeric', maxlength: 2 }),
    target: input(b?.target, { inputmode: 'numeric', maxlength: 2 }),
    ingredient: input(b?.ingredient?.missing ? '' : b?.ingredient?.name, { list: 'bt-ingredients', maxlength: 120 }),
    price: input(b?.price_cents == null ? '' : (b.price_cents / 100).toFixed(2), { inputmode: 'decimal', maxlength: 9 }),
    bought: input(b?.bought_on, { type: 'date' }),
    upc: input(b?.upc, { inputmode: 'numeric', maxlength: 14 }),
    notes: h('textarea', { class: 'textarea', maxlength: 1000, oninput: touched }),
    listed: h('input', { type: 'checkbox', role: 'switch', 'aria-describedby': 'bt-listed-hint', onchange: touched }),
  };
  f.kind.value = b?.kind ?? '';
  f.notes.value = b?.notes ?? '';
  f.listed.checked = b?.listed ?? true;

  // Photo: picked now, uploaded with the save. `null` takes the current one away.
  let picked: Blob | null | undefined;
  const pic = h('div', { class: 'niche__light bt-photo__pic' }, bottleImage(b?.photo ?? null, true));
  const file: HTMLInputElement = h('input', { type: 'file', id: 'bt-photo', class: 'visually-hidden', accept: 'image/jpeg,image/png,image/webp', onchange: on(async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      picked = await shrinkPhoto(chosen);
    } catch {
      toast('Could not read that photo. Try a JPEG or PNG.', 'error');
      return;
    }
    dirty = true;
    const img = bottleImage(null, true);
    const url = URL.createObjectURL(picked);
    img.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
    img.src = url;
    pic.replaceChildren(img);
    drop.hidden = false;
  }) });
  const drop: HTMLButtonElement = h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: on(() => {
    picked = null;
    dirty = true;
    pic.replaceChildren(bottleImage(null, true));
    drop.hidden = true;
  }) }, 'Remove photo');
  drop.hidden = !b?.photo;

  // Ingredients arrive after the form. Until then (or if they never do) the current link is left alone.
  let ingredients: { id: number; name: string }[] | null = null;
  const options = h('datalist', { id: 'bt-ingredients' });
  const linkHint = h('p', { class: 'hint', id: 'bt-link-hint' }, 'Loading Bar Assistant\'s ingredients...');
  f.ingredient.disabled = true;
  f.ingredient.setAttribute('aria-describedby', 'bt-link-hint');
  listIngredients(ctl!.signal).then(list => {
    ingredients = list;
    options.append(...list.map(i => h('option', { value: i.name })));
    f.ingredient.disabled = false;
    linkHint.textContent = 'The ingredient it counts as in Bar Assistant. Leave empty if there is none.';
    if (b?.suggestion && !b.ingredient) {
      const s = b.suggestion;
      linkHint.append(' ', h('button', { class: 'linkish', type: 'button', onclick: on(() => { f.ingredient.value = s.name; dirty = true; }) }, `Use ${s.name}`));
    }
  }, () => { linkHint.textContent = 'Bar Assistant can\'t be reached, so this can\'t be changed right now.'; });

  const error = h('p', { class: 'form-error', role: 'alert' });
  const saveBtn = h('button', { class: 'btn btn--primary', type: 'submit' }, b ? 'Save' : 'Add bottle');

  function body(): BottleBody | string {
    const num = (v: string) => (v.trim() === '' ? null : Number(v.trim().replace(',', '.').replace(/^\$/, '')));
    const abv = num(f.abv.value);
    const ml = num(f.size.value);
    const spares = num(f.spares.value) ?? 0;
    const target = num(f.target.value) || null;
    const price = num(f.price.value);
    if (!f.brand.value.trim()) return 'Who makes it? Fill in the brand.';
    if (!f.name.value.trim()) return 'Give the bottle a name.';
    if (!f.kind.value) return 'Pick what kind of bottle it is.';
    if (!ml || !Number.isInteger(ml) || ml < 1) return 'Size is a whole number of milliliters, like 750.';
    if (abv !== null && !(abv >= 0 && abv <= 100)) return 'ABV is a number from 0 to 100.';
    if (!Number.isInteger(spares) || spares < 0) return 'Spares is a whole number.';
    if (target !== null && !(Number.isInteger(target) && target > 0 && target <= 24)) return 'Keep on hand is a whole number up to 24.';
    if (price !== null && !(price >= 0)) return 'Price is a number, like 22.99.';
    const upc = f.upc.value.replace(/\s/g, '');
    if (upc && !/^\d{6,14}$/.test(upc)) return 'A barcode is 6 to 14 digits.';
    const out: BottleBody = {
      brand: f.brand.value, name: f.name.value, kind: f.kind.value as BottleKind, style: f.style.value.trim() || null,
      abv, size_ml: ml, listed: f.listed.checked, price_cents: price === null ? null : Math.round(price * 100),
      bought_on: f.bought.value || null, upc: upc || null, notes: f.notes.value.trim() || null,
    };
    if (!b) out.level = Number(f.level.value);
    // Only when the owner changed it: the countdown and the shopping list move spares while this form is open.
    if (!b || spares !== b.spares) out.spares = spares;
    if (target !== (b?.target || null)) out.target = target;
    if (ingredients) {
      const want = f.ingredient.value.trim().toLowerCase();
      const hit = ingredients.find(i => i.name.toLowerCase() === want);
      if (want && !hit) return 'Pick an ingredient from the list, or leave that field empty.';
      // A link to a deleted ingredient shows as an empty field; saving clears it.
      if ((hit?.id ?? null) !== (b?.ingredient?.id ?? null)) out.ingredient_id = hit?.id ?? null;
    }
    return out;
  }

  async function save() {
    const data = body();
    if (typeof data === 'string') {
      error.textContent = data;
      return;
    }
    error.textContent = '';
    form.inert = true;
    saveBtn.textContent = 'Saving...';
    let saved: Bottle;
    try {
      saved = b ? await saveBottle(b.id, b.version, data) : await createBottle(data);
    } catch (err) {
      form.inert = false;
      saveBtn.textContent = b ? 'Save' : 'Add bottle';
      error.textContent = staffError(err);
      if (errCode(err) === 'stale') error.append(' ', h('button', { class: 'linkish', type: 'button', onclick: on(() => { dirty = false; void route(); }) }, 'Reload (drops your changes)'));
      return;
    }
    dirty = false;
    try {
      if (picked) await uploadPhoto(saved.id, picked);
      else if (picked === null && b?.photo) await removePhoto(saved.id);
      toast(b ? 'Saved' : `${title(saved)} is on the shelf`, 'success');
    } catch (err) {
      // The bottle itself is saved: open it so the photo can be tried again without adding it twice.
      toast(`Saved, but the photo was not: ${staffError(err)}`, 'error');
      go(saved.id);
      return;
    }
    shown = saved.id; // so the list scrolls to it
    go('');
  }

  const form = h('form', { class: 'pm-edit', novalidate: true, onsubmit: ((e: Event) => { e.preventDefault(); void save(); }) as EventListener },
    h('div', { class: 'pm-edit__top' },
      h('a', { class: 'btn btn--ghost btn--sm', href: '#' }, 'All bottles'),
      h('h1', { class: 'pm-edit__title bt-title' }, b ? title(b) : 'New bottle')),
    h('section', { class: 'pm-panel bt-edit', 'aria-label': 'Bottle' },
      h('div', { class: 'bt-photo' }, pic, file, h('label', { class: 'btn btn--sm', for: 'bt-photo' }, b?.photo ? 'Change photo' : 'Add photo'), drop),
      h('div', { class: 'pm-fields' },
        field('bt-brand', 'Brand', f.brand), field('bt-name', 'Name', f.name),
        field('bt-kind', 'Kind', f.kind, 'Which shelf it stands on. Vermouth and sherry are fortified wine.'), field('bt-style', 'Style (optional)', f.style),
        field('bt-size', 'Size in ml', f.size), field('bt-abv', 'ABV % (optional)', f.abv),
        b ? null : field('bt-level', 'How full is it?', f.level),
        field('bt-spares', 'Unopened spares', f.spares),
        field('bt-target', 'Keep on hand', f.target, 'Fewer than this puts it on the shopping list. Leave empty if you don\'t need it watched.'),
        h('div', { class: 'field' }, h('label', { for: 'bt-link' }, 'Pours as'), f.ingredient, linkHint))),
    h('section', { class: 'pm-panel', 'aria-label': 'Only you see this' },
      h('h2', { class: 'bt-private' }, 'Only you see this'),
      h('div', { class: 'pm-fields' },
        field('bt-price', 'Price paid ($)', f.price), field('bt-bought', 'Bought on', f.bought), field('bt-upc', 'Barcode', f.upc), field('bt-notes', 'Notes', f.notes))),
    h('div', { class: 'bt-listed' },
      h('label', { class: 'switch' }, f.listed, 'Show it on the public shelf page'),
      h('p', { class: 'hint', id: 'bt-listed-hint' }, 'Off only hides it from the shelf page. Swaps on the menu are switched under ', h('a', { href: '/options/' }, 'Drink options'), '.')),
    options, h('datalist', { id: 'bt-sizes' }, ...SIZES.map(s => h('option', { value: s }))),
    error,
    h('div', { class: 'pm-save' },
      b ? h('button', { class: 'btn btn--danger bt-delete', type: 'button', onclick: on(() => void remove(b)) }, 'Delete') : null,
      saveBtn),
  );
  f.ingredient.id = 'bt-link';
  host.replaceChildren(form);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function remove(b: Bottle) {
  if (!await confirmAction({ title: `Delete ${title(b)}?`, body: 'Its photo and notes go too. This can\'t be undone. For a bottle you finished, set it to empty instead.', ok: 'Delete', danger: true })) return;
  try {
    await deleteBottle(b.id);
    dirty = false;
    toast(`${title(b)} deleted`, 'success');
    go('');
  } catch (err) {
    toast(staffError(err), 'error');
  }
}

window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
window.addEventListener('hashchange', () => void route());
guardForm(host, () => dirty, () => { dirty = false; void route(); });
void route();
