// /shopping/ (owner): what to buy, made for a phone in a store aisle.
import { ApiError } from '../lib/api';
import { bottleImage } from '../lib/bottle-ui';
import { byKind, listBottles, type OwnerShelf } from '../lib/bottles';
import { $, h, stateBlock, toast } from '../lib/dom';
import { errCode, staffError } from '../lib/queue-ui';
import { getSession, onSessionChange } from '../lib/session';
import {
  SECTIONS, addLine, buyLine, bySection, editLine, getShopping, removeLine, setTargets, undoPurchase,
  type Purchase, type SectionId, type Shopping, type ShoppingLine, type Watched,
} from '../lib/shopping';
import { openSignIn } from '../lib/signin';

const MAX = 24;
const ASK_AGAIN_MS = 5000;
const gate = $('[data-sl-gate]')!;
const page = $('[data-sl]')!;
const linesBox = $('[data-sl-lines]')!;
const boughtBox = $('[data-sl-bought]')!;
const targetsBox = $('[data-sl-targets]')!;
const keep = $<HTMLDetailsElement>('[data-sl-keep]')!;
const live = $('[data-sl-live]')!;
const form = $<HTMLFormElement>('[data-sl-add]')!;
const what = $<HTMLInputElement>('#sl-label')!;
const howMany = $<HTMLInputElement>('#sl-qty')!;
const where = $<HTMLSelectElement>('#sl-section')!;

const isOwner = () => getSession()?.role === 'owner';
const on = (fn: () => void) => fn as EventListener;
const size = (ml: number) => (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`);
const sections = () => SECTIONS.map(s => h('option', { value: s.id }, s.label));

let data: Shopping | null = null;
let shelf: OwnerShelf | null = null;   // only fetched to ask about Bar Assistant after a purchase
let ctl: AbortController | null = null;
/** The open edit form. Kept as it is through every redraw, so typing is never lost. */
let editor: { id: string; el: HTMLElement } | null = null;
/** One id per tap on Got it, kept until the server answers: a retry must not buy it twice. */
const taps = new Map<string, string>();
/** How many to keep, tapped but not saved yet. The page shows these on top of what the server last said. */
const asked = new Map<string, number | null>();

// ---------------------------------------------------------------- changes

let queue: Promise<void> = Promise.resolve();
let waiting = 0;
let unsure = false; // an answer got lost, or a line is gone: read the list again once nothing is waiting

/** Changes run one after another, and the page is redrawn once the last one is in. */
function change(run: () => Promise<Shopping>, say?: string, failed?: (err: unknown) => void) {
  waiting++;
  ctl?.abort(); // a refresh that started before this would bring back the old list
  queue = queue.then(async () => {
    try {
      const next = await run();
      if (isOwner()) data = next;
      if (say) live.textContent = say;
    } catch (err) {
      toast(staffError(err), 'error');
      failed?.(err);
      if (errCode(err) === 'gone' || (err instanceof ApiError && err.kind === 'network')) unsure = true;
    } finally {
      waiting--;
      if (!waiting) {
        asked.clear();
        render();
        if (unsure) reread();
      }
    }
  });
  return queue;
}

/** Not part of the queue: with no signal it hangs too, and the next tap must not wait for it (it stops this one). */
function reread() {
  unsure = false;
  const mine = ctl = new AbortController();
  getShopping(mine.signal).then(d => {
    if (mine.signal.aborted || !isOwner()) return;
    data = d;
    render();
  }, () => {});
}

function got(l: ShoppingLine, qty: number) {
  const row = document.getElementById(l.id);
  if (row?.classList.contains('is-going')) return; // not disabled, so the focus stays put
  const key = `${l.id}:${qty}:${l.qty}`; // once it arrived the line asks for fewer, so the next tap is a new one
  const op = taps.get(key) ?? crypto.randomUUID();
  taps.set(key, op);
  row?.classList.add('is-going');
  if (editor?.id === l.id) editor = null;
  void change(async () => {
    const next = await buyLine(op, l.id, qty);
    taps.delete(key);
    return next;
  }, `Got ${qty} ${l.label}`, err => { if (errCode(err) === 'gone') taps.delete(key); }).then(() => askBar());
}

/** After a purchase, Bar Assistant may still have the bottle's ingredient as out. Or it is only slow: then ask once more. */
async function askBar(again = true) {
  if (waiting || !data?.bought.some(b => b.bottle_id)) return;
  const next = await listBottles().catch(() => null);
  if (waiting || !data) return;
  if (again && next && data.bought.some(p => outAt(next, p))) {
    setTimeout(() => void askBar(false), ASK_AGAIN_MS);
    return;
  }
  shelf = next;
  renderBought();
}

// ---------------------------------------------------------------- lines

function lineRow(l: ShoppingLine) {
  const open = editor?.id === l.id;
  const toggle = h('button', {
    class: 'sl-row__name', type: 'button', 'data-k': `name-${l.id}`, 'aria-expanded': String(open),
    onclick: on(() => { editor = open ? null : { id: l.id, el: editForm(l) }; render(); }),
  }, l.label);
  return h('li', { class: 'sl-row', id: l.id },
    l.bottle_id ? h('span', { class: 'bt-row__pic', 'aria-hidden': 'true' }, bottleImage(l.photo)) : null,
    h('div', { class: 'sl-row__main' },
      h('h3', {}, toggle),
      h('p', { class: 'bt-row__meta' }, [
        l.qty > 1 && !l.need ? `Get ${l.qty}` : null,
        l.need ? `${l.have ? `${l.have} left` : l.level_ml ? 'Nearly empty' : 'None left'}, keeping ${l.target}` : null,
        l.size_ml ? size(l.size_ml) : null,
      ].filter(Boolean).join(' · ')),
      l.note ? h('p', { class: 'sl-row__note' }, l.note) : null),
    h('button', { class: 'btn btn--primary sl-got', type: 'button', 'data-k': `got-${l.id}`, 'aria-label': `Got ${l.qty > 1 ? `all ${l.qty} ` : ''}${l.label}`, onclick: on(() => got(l, l.qty)) },
      l.qty > 1 ? `Got ${l.qty}` : 'Got it'),
    open ? editor!.el : null);
}

function editForm(l: ShoppingLine) {
  const id = (s: string) => `sl-e-${s}`;
  const label = h('input', { class: 'input', id: id('label'), maxlength: 60, autocomplete: 'off' });
  const qty = h('input', { class: 'input', id: id('qty'), type: 'number', inputmode: 'numeric', min: Math.max(1, l.need), max: MAX });
  const note = h('input', { class: 'input', id: id('note'), maxlength: 200, autocomplete: 'off', placeholder: 'The big one, if they have it' });
  const section = h('select', { class: 'select', id: id('section') }, ...sections());
  label.value = l.label;
  qty.value = String(l.qty);
  note.value = l.note ?? '';
  section.value = l.section;
  const error = h('p', { class: 'form-error', role: 'alert' });
  const field = (s: string, name: string, input: HTMLElement) => h('div', { class: 'field' }, h('label', { for: id(s) }, name), input);
  const save = () => {
    const n = Number(qty.value);
    const least = Math.max(1, l.need);
    if (!l.bottle_id && !label.value.trim()) { error.textContent = 'What do you need?'; return; }
    if (!Number.isInteger(n) || n < least || n > MAX) {
      error.textContent = l.need > 1 ? `You are ${l.need} short, so this is ${l.need} to ${MAX}. To want fewer, change what to keep on hand below.` : `How many is a number from 1 to ${MAX}.`;
      return;
    }
    const mine = editor;
    editor = null;
    void change(
      () => editLine(l.id, { qty: n, note: note.value, ...(l.bottle_id ? {} : { label: label.value, section: section.value as SectionId }) }),
      'Saved', () => { editor = mine; });
  };
  return h('form', { class: 'sl-edit', novalidate: true, onsubmit: ((e: Event) => { e.preventDefault(); save(); }) as EventListener },
    l.bottle_id ? null : field('label', 'What', label),
    field('qty', 'How many', qty),
    l.bottle_id ? null : field('section', 'Section', section),
    field('note', 'Note', note),
    error,
    h('div', { class: 'sl-edit__do' },
      h('button', { class: 'btn btn--sm btn--primary', type: 'submit' }, 'Save'),
      l.qty > 1 ? h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => got(l, 1)) }, 'Only got 1') : null,
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: on(() => {
        editor = null;
        void change(async () => {
          const next = await removeLine(l.id);
          toast(`${l.label} is off the list${l.need ? ' for a week' : ''}`);
          return next;
        });
      }) }, l.need ? 'Not this week' : 'Take it off'),
      l.bottle_id ? h('a', { class: 'btn btn--sm btn--ghost', href: `/bottles/#${l.bottle_id}` }, 'Open bottle') : null));
}

function renderLines(d: Shopping) {
  if (editor && !d.lines.some(l => l.id === editor!.id)) editor = null;
  linesBox.replaceChildren(...(d.lines.length
    ? bySection(d.lines).map(s => h('section', { class: 'bt-kind', 'aria-labelledby': `s-${s.id}` },
      h('h2', { class: 'menu-section__title', id: `s-${s.id}` }, s.label),
      h('ul', { class: 'bt-list' }, ...s.lines.map(lineRow))))
    : [d.bottles.some(b => b.target)
      ? stateBlock('empty', 'Nothing to buy', 'Everything is at or above what you want to keep on hand.')
      : stateBlock('empty', 'Nothing to buy yet', 'Say how many of each bottle you want on hand, and low ones land here by themselves.',
        { label: 'Set what to keep', onClick: () => { keep.open = true; keep.scrollIntoView({ block: 'start' }); $('summary', keep)!.focus({ preventScroll: true }); } })]));
}

// ---------------------------------------------------------------- bought

/** What it pours as, when Bar Assistant still has that as out. */
function outAt(s: OwnerShelf, p: Purchase) {
  const b = p.bottle_id ? s.bottles.find(x => x.id === p.bottle_id) : null;
  return b?.offer === 'in' ? b.ingredient : null;
}

function boughtRow(p: Purchase) {
  const ing = shelf && outAt(shelf, p);
  return h('li', { class: 'sl-bought__row' },
    h('div', { class: 'sl-row__main' },
      h('p', {}, h('strong', {}, p.label), p.qty > 1 ? ` x${p.qty}` : ''),
      p.new_bottle && p.bottle_id
        ? h('p', { class: 'bt-row__meta' }, 'New on the shelf. ', h('a', { href: `/bottles/#${p.bottle_id}` }, 'Fill in the brand and size'), ' to show it to guests.') : null,
      ing
        ? h('p', { class: 'bt-row__meta' }, `Bar Assistant still has ${ing.name} as out. `, h('a', { href: '/stock/' }, 'Switch it in on the Stock page'), ' so its drinks show up.') : null),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'data-k': `undo-${p.id}`, 'aria-label': `Undo ${p.label}`, onclick: on(() => void change(() => undoPurchase(p.id), `${p.label} is back on the list`)) }, 'Undo'));
}

function renderBought() {
  boughtBox.replaceChildren(...(data?.bought.length ? [h('section', { class: 'sl-bought', 'aria-labelledby': 'sl-bought-h' },
    h('h2', { id: 'sl-bought-h' }, 'Just bought'),
    h('ul', { class: 'bt-list' }, ...data.bought.map(boughtRow)))] : []));
}

// ---------------------------------------------------------------- what to keep

function watch(ids: string[], target: number | null, say: string) {
  for (const id of ids) asked.set(id, target);
  renderTargets(data!); // right away, so quick taps count up
  void change(() => setTargets(ids, target), say);
}

function targetRow(b: Watched) {
  const n = b.target ?? 0;
  const step = (to: number, sign: string, name: string) => {
    const el = h('button', { class: 'sl-step', type: 'button', 'data-k': `${name}-${b.id}`, 'aria-label': `Keep ${name} ${b.label}`,
      onclick: on(() => watch([b.id], to || null, to ? `Keeping ${to} ${b.label}` : `Not watching ${b.label}`)) }, sign);
    el.disabled = to < 0 || to > MAX;
    return el;
  };
  return h('li', { class: 'sl-target' },
    h('span', { class: 'sl-target__name' }, b.label, h('span', { class: 'bt-row__meta' }, ` ${b.have} on hand`)),
    h('span', { class: 'sl-stepper', role: 'group', 'aria-label': b.label },
      step(n - 1, '-', 'fewer'), h('b', { class: n ? '' : 'is-off' }, n ? String(n) : 'Off'), step(n + 1, '+', 'more')));
}

function renderTargets(d: Shopping) {
  const active = (document.activeElement as HTMLElement | null)?.dataset.k;
  const bottles = d.bottles.map(b => (asked.has(b.id) ? { ...b, target: asked.get(b.id) ?? null } : b));
  const off = bottles.filter(b => !b.target);
  $('[data-sl-watched]')!.textContent = `${bottles.length - off.length} of ${bottles.length} bottles watched`;
  targetsBox.replaceChildren(...(bottles.length ? [
    off.length > 1 ? h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => watch(off.map(b => b.id), 1, `Keeping 1 of ${off.length} more bottles`)) }, `Keep 1 of the other ${off.length}`) : null,
    ...byKind(bottles).map(k => h('div', { class: 'sl-kind' }, h('h3', {}, k.label), h('ul', { class: 'bt-list' }, ...k.bottles.map(targetRow)))),
  ].filter(x => x !== null) : [h('p', {}, 'No bottles yet. ', h('a', { href: '/bottles/#new' }, 'Add the first one'))]));
  if (active) focusKey(active);
}

// ---------------------------------------------------------------- page

/** Focus by key, or a stepper's other button when that one just hit its end. */
function focusKey(k: string) {
  const el = $<HTMLButtonElement>(`[data-k="${CSS.escape(k)}"]`, page);
  const other = /^(fewer|more)-/.test(k) ? $(`[data-k="${CSS.escape(k.replace(/^\w+/, m => (m === 'more' ? 'fewer' : 'more')))}"]`, page) : null;
  (el && !el.disabled ? el : other)?.focus({ preventScroll: true });
  return !!el;
}

function render() {
  if (!data || !isOwner()) return;
  // A tap whose answer got lost: once it is under Just bought, or its line is gone, it did arrive, and the next time is a new purchase.
  for (const [k, op] of taps) {
    const came = data.bought.find(b => b.id === op);
    if (came) toast(`${came.label} did go through. It is under Just bought.`, 'success');
    if (came || !data.lines.some(l => k.startsWith(`${l.id}:`))) taps.delete(k);
  }
  const active = document.activeElement as HTMLElement | null;
  const key = active?.dataset.k;
  // A line that is about to go hands the focus to the one after it.
  const ids = [...linesBox.querySelectorAll('.sl-row')].map(r => r.id);
  const from = ids.findIndex(id => active && document.getElementById(id)?.contains(active));
  renderLines(data);
  renderBought();
  renderTargets(data);
  $('#sl-bottles')!.replaceChildren(...data.bottles.map(b => h('option', { value: b.label })));
  if (!active || active === document.body || document.activeElement === active) return;
  if (active.isConnected) active.focus({ preventScroll: true });
  else if (!(key && focusKey(key)) && from >= 0) {
    const next = [...ids.slice(from), ...ids.slice(0, from).reverse()].find(id => document.getElementById(id));
    (next ? $(`[data-k="got-${CSS.escape(next)}"]`, page) : linesBox)?.focus({ preventScroll: true });
  }
}

async function load(quiet = false) {
  ctl?.abort();
  if (!isOwner()) {
    data = shelf = editor = null;
    page.hidden = true;
    for (const box of [linesBox, boughtBox, targetsBox, $('#sl-bottles')!, live]) box.replaceChildren();
    gate.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  const mine = ctl = new AbortController();
  if (!quiet) gate.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    const d = await getShopping(mine.signal);
    if (mine.signal.aborted) return;
    data = d;
    gate.replaceChildren();
    page.hidden = false;
    render();
    void askBar();
  } catch (err) {
    if (mine.signal.aborted) return;
    if (data) {
      gate.replaceChildren();
      toast('Could not refresh. This is the list from before.', 'error');
    } else gate.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

where.append(...sections());
form.addEventListener('submit', e => {
  e.preventDefault();
  const label = what.value.trim();
  const section = where.value as SectionId | '';
  const qty = Number(howMany.value);
  if (!label) { what.focus(); return; }
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX) { toast(`How many is a number from 1 to ${MAX}.`, 'error'); howMany.focus(); return; }
  what.value = '';
  howMany.value = '1';
  where.value = '';
  what.focus();
  void change(async () => {
    const r = await addLine({ label, qty, section: section || undefined });
    if (r.already) toast(`${label} is already on the list`);
    return r;
  }, `${label} is on the list`, () => { if (!what.value) { what.value = label; howMany.value = String(qty); where.value = section; } });
});
// Someone else may have shopped, or the phone was in a pocket.
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !waiting && !editor) void load(true); });
onSessionChange(() => void load());
void load();
