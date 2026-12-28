// /featured/ (owner): queue the home page's drink of the week.
import { listCocktails } from '../lib/api';
import { cocktailUrl, ingredientLine } from '../lib/cards';
import { $, drinkImage, h, stateBlock, toast } from '../lib/dom';
import {
  BLURB_MAX, addFeatured, deleteFeatured, describeRun, getSchedule, runDates, saveFeatured, type FeaturedEntry, type Schedule,
} from '../lib/featured';
import { confirmAction, staffError } from '../lib/queue-ui';
import { getSession } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { guardForm } from '../lib/signout';
import type { Cocktail } from '../lib/types';

const host = $('[data-fw]')!;
const on = (fn: () => void) => fn as EventListener;

type Drink = Pick<Cocktail, 'slug' | 'name' | 'description' | 'thumb'> & { in_stock: boolean | null };
interface Draft { id: string | null; drink: Drink | null; blurb: string; starts_on: string }

let schedule: Schedule | null = null;
let draft: Draft | null = null;
let dirty = false;

const newDraft = (): Draft => ({ id: null, drink: null, blurb: '', starts_on: schedule!.next_open });
const formBox = h('section', { class: 'pm-panel fw-form', 'aria-labelledby': 'fw-form-title' });
const listBox = h('div', { class: 'fw-lists' });

async function load() {
  if (getSession()?.role !== 'owner') {
    host.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (!schedule) host.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    show(await getSchedule());
  } catch (err) {
    host.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

function show(s: Schedule) {
  if (getSession()?.role !== 'owner') return void load(); // signed out before the answer came
  schedule = s;
  if (!dirty) edit(newDraft());
  renderLists();
  host.replaceChildren(formBox, listBox);
}

// ---------------------------------------------------------------- form

function edit(d: Draft) {
  draft = d;
  dirty = false;
  renderForm();
}

function renderForm(focus?: string) {
  const d = draft!;
  const blurb: HTMLTextAreaElement = h('textarea', { class: 'textarea', id: 'fw-blurb', maxlength: BLURB_MAX, rows: 3, 'aria-describedby': 'fw-blurb-hint', oninput: on(() => { d.blurb = blurb.value; dirty = true; hints(); }) });
  blurb.value = d.blurb;
  const date: HTMLInputElement = h('input', { class: 'input', type: 'date', id: 'fw-date', 'aria-describedby': 'fw-date-hint', oninput: on(() => { d.starts_on = date.value; dirty = true; hints(); }) });
  date.value = d.starts_on;
  const blurbHint = h('p', { class: 'hint', id: 'fw-blurb-hint' });
  const dateHint = h('p', { class: 'hint', id: 'fw-date-hint', 'aria-live': 'polite' });
  const hints = () => {
    blurbHint.textContent = d.blurb.trim()
      ? `${[...d.blurb].length} of ${BLURB_MAX}`
      : d.drink?.description ? 'Leave it empty to use the drink\'s own description from Bar Assistant.' : 'Two sentences is plenty.';
    dateHint.textContent = describeRun(d.starts_on, schedule!.entries, d.id ?? undefined);
  };
  hints();
  formBox.replaceChildren(
    h('h2', { id: 'fw-form-title' }, d.id ? `Edit ${schedule!.entries.find(e => e.id === d.id)?.name ?? 'drink'}` : 'Queue a drink'),
    h('form', { class: 'fw-fields', novalidate: true, onsubmit: ((e: Event) => { e.preventDefault(); void save(); }) as EventListener },
      d.drink ? chosen(d.drink) : picker(),
      h('div', { class: 'field' }, h('label', { for: 'fw-blurb' }, 'Why this one'), blurb, blurbHint),
      h('div', { class: 'field fw-date' }, h('label', { for: 'fw-date' }, 'Starts'), date, dateHint),
      h('p', { class: 'form-error', role: 'alert', 'data-fw-error': true }),
      h('div', { class: 'fw-actions' },
        h('button', { class: 'btn btn--primary', type: 'submit' }, d.id ? 'Save' : 'Add to the queue'),
        d.id ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: on(() => edit(newDraft())) }, 'Cancel') : null)),
  );
  if (focus) $(focus, formBox)?.focus();
}

const stockBadge = (inStock: boolean | null) => (inStock === false ? h('span', { class: 'badge badge--warn' }, 'Out of stock') : null);

function chosen(c: Drink) {
  return h('div', { class: 'field' }, h('span', { class: 'label' }, 'Drink'),
    h('div', { class: 'fw-chosen' },
      h('div', { class: 'pm-drink__pic' }, drinkImage(c.thumb, '')),
      h('div', { class: 'pm-drink__main' }, h('div', { class: 'pm-drink__name' }, c.name, stockBadge(c.in_stock))),
      h('button', { class: 'btn btn--sm', type: 'button', 'data-fw-change': true, onclick: on(() => { draft!.drink = null; renderForm('#fw-q'); }) }, 'Change')));
}

function picker() {
  const results = h('div', { class: 'fw-results', 'aria-live': 'polite' });
  let ctl: AbortController | null = null;
  let debounce: number | undefined;
  const search = async () => {
    clearTimeout(debounce);
    ctl?.abort();
    const { signal } = (ctl = new AbortController());
    const term = q.value.trim();
    if (!term) return results.replaceChildren();
    try {
      const r = await listCocktails({ q: term, sort: 'name' }, signal);
      results.replaceChildren(r.data.length
        ? h('ul', { class: 'pm-pick' }, ...r.data.map(row))
        : h('p', { class: 'muted' }, 'No drinks match'));
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') results.replaceChildren(h('p', { class: 'form-error' }, staffError(err)));
    }
  };
  const q: HTMLInputElement = h('input', {
    class: 'input', type: 'search', id: 'fw-q', placeholder: 'Search the library', autocomplete: 'off', maxlength: 80,
    oninput: on(() => { clearTimeout(debounce); debounce = window.setTimeout(() => void search(), 250); }),
    onkeydown: ((e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); void search(); } }) as EventListener,
  });
  const row = (c: Cocktail) => h('li', { class: 'pm-pick__row' },
    h('div', { class: 'pm-drink__pic' }, drinkImage(c.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' }, c.name, stockBadge(c.in_stock)),
      h('p', { class: 'pm-pick__ing' }, ingredientLine(c))),
    h('button', { class: 'btn btn--sm', type: 'button', 'aria-label': `Pick ${c.name}`, onclick: on(() => { draft!.drink = c; dirty = true; renderForm('#fw-blurb'); }) }, 'Pick'));
  return h('div', { class: 'field' }, h('label', { for: 'fw-q' }, 'Drink'), q, results);
}

async function save() {
  const d = draft!;
  const error = $('[data-fw-error]', formBox)!;
  error.textContent = '';
  if (!d.drink) {
    error.textContent = 'Pick a drink first.';
    return $('#fw-q', formBox)?.focus();
  }
  const body = { slug: d.drink.slug, starts_on: d.starts_on, blurb: d.blurb.trim() || null };
  formBox.inert = true;
  try {
    const s = d.id ? await saveFeatured(d.id, body) : await addFeatured(body);
    dirty = false;
    toast(d.id ? 'Saved' : `${d.drink.name} is queued`, 'success');
    show(s);
  } catch (err) {
    error.textContent = staffError(err);
  } finally {
    formBox.inert = false;
  }
}

// ---------------------------------------------------------------- lists

function renderLists() {
  const s = schedule!;
  const of = (status: FeaturedEntry['status']) => s.entries.filter(e => e.status === status);
  const group = (title: string, entries: FeaturedEntry[], empty: string | null) => (entries.length || empty
    ? h('section', { class: 'fw-group' }, h('h2', {}, title),
      entries.length ? h('ul', { class: 'pm-pick' }, ...entries.map(entryRow)) : h('p', { class: 'muted' }, empty!))
    : null);
  listBox.replaceChildren(...[
    s.stock_checked ? null : h('p', { class: 'notice notice--warn' }, 'Bar Assistant can\'t be reached, so stock isn\'t checked and a new drink can\'t be picked.'),
    group('On the home page', of('live'), 'Nothing right now, so the spot is hidden.'),
    group('Up next', of('upcoming'), 'Nothing queued.'),
    group('Earlier', of('past').reverse(), null),
  ].filter(x => x !== null));
}

function entryRow(e: FeaturedEntry) {
  const past = e.status === 'past';
  return h('li', { class: 'pm-pick__row fw-row' },
    h('div', { class: 'pm-drink__pic' }, drinkImage(e.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' },
        h('a', { href: cocktailUrl(e.slug) }, e.name),
        past ? null : stockBadge(e.in_stock),
        !past && e.missing ? h('span', { class: 'badge badge--warn' }, 'Not in the library anymore, so it won\'t show') : null),
      h('p', { class: 'fw-row__dates' }, runDates(e.starts_on, e.ends_on)),
      e.blurb || e.description ? h('p', { class: 'pm-pick__ing' }, e.blurb ?? e.description) : null),
    h('div', { class: 'fw-row__actions' },
      past ? null : h('button', { class: 'btn btn--sm', type: 'button', 'aria-label': `Edit ${e.name}`, onclick: on(() => void startEdit(e)) }, 'Edit'),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'aria-label': `Remove ${e.name}`, onclick: on(() => void remove(e)) }, 'Remove')));
}

async function startEdit(e: FeaturedEntry) {
  if (dirty && !await confirmAction({ title: 'Drop your changes?', body: 'The drink you started in the form is not saved yet.', ok: 'Drop them', cancel: 'Keep editing', danger: true })) return;
  edit({ id: e.id, drink: e, blurb: e.blurb ?? '', starts_on: e.starts_on });
  formBox.scrollIntoView({ block: 'start' });
  $('#fw-blurb', formBox)?.focus({ preventScroll: true });
}

async function remove(e: FeaturedEntry) {
  const body = e.status === 'live' ? 'It comes off the home page now.' : e.status === 'upcoming' ? 'It comes off the queue.' : 'It comes off this list.';
  if (!await confirmAction({ title: `Remove ${e.name}?`, body, ok: 'Remove', danger: true })) return;
  try {
    const s = await deleteFeatured(e.id);
    if (draft?.id === e.id) dirty = false;
    show(s);
    toast(`${e.name} removed`, 'success');
  } catch (err) {
    toast(staffError(err), 'error');
  }
}

window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
guardForm(host, () => dirty, () => { dirty = false; schedule = null; void load(); });
void load();
