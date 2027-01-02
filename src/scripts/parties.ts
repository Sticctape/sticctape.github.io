// /parties/ (owner), "Menus" on the page: build seasonal and party menus, switch between them, and get their QR codes.
// The address says what is open: /parties/ is the list, #new a new party, #new-season a new seasonal menu, #<id> an
// existing one.
import { listCocktails } from '../lib/api';
import { cocktailUrl, ingredientLine } from '../lib/cards';
import { openDialog, setupDialog } from '../lib/dialogs';
import { $, drinkImage, h, stateBlock, toast } from '../lib/dom';
import { getGuestLink, menuLink } from '../lib/guest-link';
import { THEMES, isKeepsake, partyDates, partyEnd, partyIsPast } from '../lib/party';
import {
  createParty, deleteParty, getParty, listParties, saveParty, setPartyLive, type Party, type PartyBody, type PartyDrink, type PartySummary,
} from '../lib/party-api';
import { qrPng, qrSvg } from '../lib/qr';
import { confirmAction, downloadObjectUrl, errCode, staffError } from '../lib/queue-ui';
import { getSession } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { guardForm } from '../lib/signout';
import type { Cocktail, PartyInfo, PartyKind, PartyTheme } from '../lib/types';

// Same limits as streeter-api (src/parties.ts).
const NAME_MAX = 60;
const TAGLINE_MAX = 140;
const SECTION_MAX = 40;
const BLURB_MAX = 160;
const SLUG_MAX = 40;
const MAX_SECTIONS = 10;
const MAX_DRINKS = 40;

const host = $('[data-pm]')!;
const head = $('[data-pm-head]')!;
const live = $('[data-pm-live]')!;
const isOwner = () => getSession()?.role === 'owner';
const on = (fn: () => void) => fn as EventListener;

type DraftSection = { name: string; items: PartyDrink[] };
interface Draft {
  saved: Party | null; // null: not created yet
  kind: PartyKind;
  name: string;
  slug: string;
  slugTouched: boolean;
  tagline: string;
  theme: PartyTheme;
  starts_on: string;
  ends_on: string;
  listed: boolean;
  sections: DraftSection[];
}

/** Building a new one: what it is called, and its address on this page. */
const NEW: Record<PartyKind, { title: string; hash: string }> = {
  season: { title: 'New seasonal menu', hash: 'new-season' },
  party: { title: 'New party', hash: 'new' },
};

let draft: Draft | null = null;
let dirty = false;
let ctl: AbortController | null = null;

// ---------------------------------------------------------------- navigation

function go(hash: string) {
  if (location.hash.slice(1) === hash) void route();
  else location.hash = hash;
}

let shown = '';
/** What the list on the page shows. Null while something else is on the page. */
let onPage: PartySummary[] | null = null;
async function route() {
  const to = location.hash.slice(1);
  if (dirty && to !== shown) {
    const leave = await confirmAction({ title: 'Leave without saving?', body: 'Your changes to this menu will be lost.', ok: 'Leave', cancel: 'Keep editing', danger: true });
    if (!leave) {
      history.replaceState(null, '', shown ? `#${shown}` : location.pathname);
      return;
    }
  }
  shown = to;
  setDirty(false);
  draft = null;
  onPage = null;
  head.hidden = !!to;
  ctl?.abort();
  ctl = new AbortController();
  if (!isOwner()) {
    head.hidden = false;
    host.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (to === NEW.party.hash || to === NEW.season.hash) {
    openEditor(null, to === NEW.party.hash ? 'party' : 'season');
    return;
  }
  host.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    if (to) openEditor(await getParty(to, ctl.signal));
    else renderList(await listParties(ctl.signal));
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    host.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void route() }));
  }
}

function setDirty(d: boolean) {
  dirty = d;
  const save = $<HTMLButtonElement>('[data-save]', host);
  const state = $('[data-save-state]', host);
  if (save) save.disabled = !d;
  if (state) state.textContent = d ? 'Unsaved changes' : draft?.saved ? 'Saved' : '';
}

// ---------------------------------------------------------------- list

const drinksLabel = (n: number) => `${n} drink${n === 1 ? '' : 's'}`;

/** What guests get when nothing on this page is on. */
const REGULAR = 'Bar Assistant\'s regular menu';
/** The seasonal menu that is on, also while a party is on top of it. */
const seasonOn = (all: PartySummary[]) => all.find(p => p.kind === 'season' && p.on);
const partyOn = (all: PartySummary[]) => all.find(p => p.kind === 'party' && p.on);

function badge(p: PartySummary) {
  if (p.live) return h('span', { class: 'badge badge--ok' }, 'Tonight\'s menu');
  if (p.on) return h('span', { class: 'badge badge--next' }, 'On after the party');
  return h('span', { class: 'badge badge--muted' }, p.listed ? 'Guests can preview' : 'Hidden');
}

/** "Jan 1" */
const endDay = (p: PartyInfo) => partyEnd(p)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** When a party that is on goes off, or that somebody has to do it. */
function endNote(p: PartySummary) {
  if (p.kind !== 'party' || !p.on) return null;
  if (partyIsPast(p)) {
    return h('p', { class: 'pm-warn' }, p.ends_itself
      ? 'The date has passed. It switches itself off once the bar is closed.'
      : 'The date has passed, but this is still tonight\'s menu. Switch it off when you\'re done.');
  }
  return p.ends_itself ? h('p', { class: 'pm-row__meta' }, `Switches itself off on ${endDay(p)} after 6 AM, once the bar is closed.`) : null;
}

function renderList(all: PartySummary[]) {
  onPage = all;
  const party = partyOn(all);
  const season = seasonOn(all);
  host.replaceChildren(
    h('p', { class: 'pm-now', 'data-pm-now': true }, 'Tonight\'s menu: ', h('strong', {}, (party ?? season)?.name ?? REGULAR), '.',
      party ? ` ${season?.name ?? REGULAR} is back after it.` : ''),
    group('season', all, 'Seasonal menus', 'No seasonal menus yet', `Build one for each season and switch between them. Until one is on, guests see ${REGULAR}.`),
    group('party', all, 'Parties', 'No parties yet', 'Pick a look, add drinks from the library, and switch it on when the doors open.'));
}

/** A party ends by itself, and menus are switched from other devices. So look again when somebody comes back to the page. */
async function refreshList() {
  const before = onPage;
  if (document.hidden || !before || !isOwner() || $('dialog[open]')) return;
  const all = await listParties().catch(() => null);
  // Not over a newer list, or under an open box.
  if (all && onPage === before && !$('dialog[open]') && JSON.stringify(all) !== JSON.stringify(before)) {
    const used = document.activeElement?.getAttribute('data-live');
    renderList(all);
    if (used) focusSwitch(used);
  }
}

function group(kind: PartyKind, all: PartySummary[], title: string, none: string, hint: string) {
  const rows = all.filter(p => p.kind === kind);
  return h('section', { class: 'pm-group', 'aria-labelledby': `pm-${kind}-title` },
    h('div', { class: 'pm-group__head' },
      h('h2', { id: `pm-${kind}-title` }, title),
      h('button', { class: 'btn btn--sm btn--primary', type: 'button', onclick: on(() => go(NEW[kind].hash)) }, NEW[kind].title)),
    rows.length ? h('ul', { class: 'pm-list' }, ...rows.map(row)) : h('p', { class: 'pm-none' }, h('strong', {}, `${none}. `), hint));
}

function row(p: PartySummary) {
  return h('li', { class: `pm-row theme-${p.theme}${p.live ? ' is-live' : ''}` },
    h('div', { class: 'pm-row__main' },
      h('h3', { class: 'pm-row__name' }, h('a', { href: `#${p.id}` }, p.name)),
      h('p', { class: 'pm-row__meta' }, [partyDates(p), drinksLabel(p.drinks)].filter(Boolean).join(' · ')),
      badge(p),
      endNote(p),
    ),
    h('div', { class: 'pm-row__actions' },
      h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => void showQr(p)) }, 'QR code'),
      h('a', { class: 'btn btn--sm', href: `/menu/?m=${encodeURIComponent(p.slug)}` }, 'Preview'),
      h('a', { class: 'btn btn--sm', href: `/print/?m=${encodeURIComponent(p.slug)}` }, 'Print'),
      liveButton(p)),
  );
}

function liveButton(p: PartySummary) {
  const b: HTMLButtonElement = h('button', {
    class: `btn btn--sm${p.on ? '' : ' btn--primary'}`, type: 'button', disabled: !p.on && !p.drinks, 'data-live': p.id,
    onclick: on(async () => {
      const page = ctl;
      b.disabled = true;
      const parties = await switchLive(p).catch(err => { toast(staffError(err), 'error'); return null; });
      b.disabled = false;
      if (page !== ctl) return void refreshList(); // the owner went on to something else while the bar answered
      if (parties) renderList(parties);
      focusSwitch(p.id);
    }),
  }, p.on ? 'Switch off' : 'Switch on');
  return b;
}

/** For the keyboard: a redraw takes the button that was used away, and the box that asks can't give focus back to a grey one. */
const focusSwitch = (id: string) => $(`[data-live="${CSS.escape(id)}"]`, host)?.focus();

/** Asks first, naming what changes for guests. Resolves to the list as it is then, or null if called off. */
async function switchLive(p: PartySummary): Promise<PartySummary[] | null> {
  const [menu, before] = await Promise.all([p.on ? null : getParty(p.id), listParties()]);
  if (before.find(x => x.id === p.id)?.on !== p.on) { // done already, from another device or by itself
    toast(`${p.name} is already ${p.on ? 'off' : 'on'}.`);
    return before;
  }
  const covered = (all: PartySummary[]) => (p.kind === 'season' ? partyOn(all) : undefined); // the party on top of this season
  const back = (all: PartySummary[]) => (p.kind === 'party' && seasonOn(all)?.name) || REGULAR; // what is on once this is off
  if (!menu) {
    const party = covered(before);
    const body = party ? `${party.name} stays on. ${REGULAR} comes after it instead of ${p.name}.`
      : `${back(before)} takes over from ${p.name}. Drinks already ordered stay in the queue.`;
    if (!await confirmAction({ title: 'Switch it off?', body, ok: 'Switch off' })) return null;
  } else {
    const drinks = menu.sections.flatMap(s => s.items);
    const out = drinks.filter(i => i.in_stock === false).map(i => i.name);
    const gone = drinks.filter(i => i.missing).map(i => i.name);
    const party = covered(before);
    const other = before.find(x => x.on && x.kind === p.kind && x.id !== p.id);
    const body = [
      party ? `${party.name} is on, so guests see ${p.name} once that's over.`
        : p.kind === 'season' ? `Guests see and order from ${p.name} until you switch to another menu.`
          : `Guests see and order from ${p.name} until you switch it off.`,
      p.kind === 'party' && partyEnd(menu) ? partyIsPast(menu) ? 'Its date has passed, so it won\'t switch itself off.'
        : `If you forget, it switches itself off on ${endDay(menu)} after 6 AM, once the bar is closed.` : '',
      other ? `It replaces ${other.name}.` : '',
      p.kind === 'party' ? `${back(before)} is back after it.` : '',
      out.length ? `Not in stock according to Bar Assistant: ${out.join(', ')}.` : '',
      gone.length ? `No longer in the library, so guests won't see: ${gone.join(', ')}.` : '',
      menu.stock_checked ? '' : 'Bar Assistant can\'t be reached, so stock was not checked.',
    ].filter(Boolean).join(' ');
    if (!await confirmAction({ title: party ? 'Switch it on for after the party?' : 'Make this tonight\'s menu?', body, ok: 'Switch on' })) return null;
  }
  const all = await setPartyLive(p.id, !p.on);
  const party = covered(all);
  toast(p.on ? party ? `${p.name} is off.` : `${p.name} is off. ${all.find(x => x.live)?.name ?? REGULAR} is back.`
    : party ? `${p.name} is on after ${party.name}.` : `${p.name} is tonight's menu.`, 'success');
  return all;
}

// ---------------------------------------------------------------- QR code

async function showQr(p: PartySummary) {
  const dialog = $<HTMLDialogElement>('#qr-dialog')!;
  const link = await getGuestLink().catch(() => null);
  if (!isOwner()) return; // the login ran out: the sign-in box is up
  const url = menuLink(p.slug, link?.code);
  $('[data-qr-title]', dialog)!.textContent = p.name;
  $('[data-qr-note]', dialog)!.textContent = [
    isKeepsake(p.slug) ? 'Opens whatever is on tonight, not only this menu, because this code is on the wooden menu from New Year\'s Eve.'
      : p.on || p.listed ? 'Opens this menu.' : 'This menu is hidden, so guests who scan this now see nothing. It works once you switch it on or let guests preview it.',
    link?.on ? 'It signs whoever scans it in as a guest, no password needed. The link does the same, so only send it to guests.'
      : link ? 'Guests still type the guest password: signing in by scanning is switched off on the Print page.'
        : 'Could not get the sign-in code, so this one asks for the guest password. Close this and try again.',
    p.kind === 'season' ? 'For cards that stay out all year, print the ones for "Tonight\'s menu" instead: their code opens whatever is on.' : '',
  ].filter(Boolean).join(' ');
  $('[data-qr]', dialog)!.replaceChildren(qrSvg(url, `QR code for ${url}`));
  $('[data-qr-url]', dialog)!.textContent = url;
  $<HTMLButtonElement>('[data-qr-copy]', dialog)!.onclick = () => {
    navigator.clipboard.writeText(url).then(() => toast('Link copied', 'success'), () => toast('Could not copy. Select the link instead.', 'error'));
  };
  $<HTMLButtonElement>('[data-qr-png]', dialog)!.onclick = () => {
    qrPng(url).then(b => downloadObjectUrl(URL.createObjectURL(b), `${p.slug}-qr.png`), () => toast('Could not draw the QR code', 'error'));
  };
  openDialog(dialog);
}

// ---------------------------------------------------------------- editor

const slugify = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').slice(0, SLUG_MAX).replace(/^-+|-+$/g, '');

function openEditor(p: Party | null, kind: PartyKind = 'party') {
  onPage = null;
  draft = {
    saved: p,
    kind: p?.kind ?? kind,
    name: p?.name ?? '',
    slug: p?.slug ?? '',
    slugTouched: !!p,
    tagline: p?.tagline ?? '',
    theme: p?.theme ?? 'house',
    starts_on: p?.starts_on ?? '',
    ends_on: p?.ends_on ?? '',
    listed: p?.listed ?? false,
    sections: p ? p.sections.map(s => ({ name: s.name, items: [...s.items] })) : [{ name: 'On the menu', items: [] }],
  };
  renderEditor();
  setDirty(false);
}

const drinkCount = () => draft!.sections.reduce((n, s) => n + s.items.length, 0);

function field(id: string, label: string, input: HTMLElement, hint?: string) {
  input.id = id;
  if (hint) input.setAttribute('aria-describedby', `${id}-hint`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null);
}

function textInput(value: string, max: number, set: (v: string) => void, attrs: Record<string, string> = {}) {
  const i: HTMLInputElement = h('input', { class: 'input', maxlength: max, autocomplete: 'off', ...attrs, oninput: on(() => { set(i.value); setDirty(true); }) });
  i.value = value;
  return i;
}

function renderEditor() {
  const d = draft!;
  const p = d.saved;
  const slug = textInput(d.slug, SLUG_MAX, v => { d.slug = v; d.slugTouched = true; }, { spellcheck: 'false', autocapitalize: 'none' });
  const name = textInput(d.name, NAME_MAX, v => {
    d.name = v;
    if (!d.slugTouched) slug.value = d.slug = slugify(v);
  });
  const date = (value: string, set: (v: string) => void) => textInput(value, 10, set, { type: 'date' });
  const listed: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', onchange: on(() => { d.listed = listed.checked; setDirty(true); }) });
  listed.checked = d.listed;
  const dates = h('div', { class: 'pm-dates' },
    field('pm-from', 'Date', date(d.starts_on, v => { d.starts_on = v; }), 'The menu switches itself off the morning after the last day.'),
    field('pm-to', 'Last day (optional)', date(d.ends_on, v => { d.ends_on = v; }), 'Leave it empty for one night, also if that runs past midnight.'));
  const showDates = () => { dates.hidden = d.kind === 'season'; };
  showDates();
  const title = h('h1', { class: 'pm-edit__title' }, p?.name ?? NEW[d.kind].title);
  const setKind = (id: PartyKind) => {
    d.kind = id;
    showDates();
    setDirty(true);
    if (p) return;
    title.textContent = NEW[id].title;
    shown = NEW[id].hash; // so that a reload starts with the same choice
    history.replaceState(null, '', `#${shown}`);
  };
  const kind = (id: PartyKind, label: string, what: string) => {
    const r: HTMLInputElement = h('input', { type: 'radio', name: 'kind', value: id, class: 'visually-hidden', disabled: !!p?.on, onchange: on(() => setKind(id)) });
    r.checked = d.kind === id;
    return h('label', { class: 'pm-kind' }, r, h('strong', {}, label), h('span', {}, what));
  };

  host.replaceChildren(h('form', { class: 'pm-edit', novalidate: true, onsubmit: ((e: Event) => { e.preventDefault(); void save(); }) as EventListener },
    h('div', { class: 'pm-edit__top' },
      h('a', { class: 'btn btn--ghost btn--sm', href: '#' }, 'All menus'),
      title,
      p ? badge(p) : null,
      p ? h('div', { class: 'pm-edit__actions' },
        h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => void showQr(p)) }, 'QR code'),
        h('a', { class: 'btn btn--sm', href: `/menu/?m=${encodeURIComponent(p.slug)}` }, 'Preview'),
        h('a', { class: 'btn btn--sm', href: `/print/?m=${encodeURIComponent(p.slug)}` }, 'Print'),
        h('button', { class: `btn btn--sm${p.on ? '' : ' btn--primary'}`, type: 'button', 'data-live-btn': true, onclick: on(() => void toggleFromEditor()) }, p.on ? 'Switch off' : 'Switch on'),
      ) : null),

    h('section', { class: 'pm-panel', 'aria-label': 'Details' },
      h('fieldset', { class: 'pm-kinds' }, h('legend', { class: 'label' }, 'What is it for?'),
        h('div', { class: 'pm-kinds__row' },
          kind('season', 'A season', 'Stays on until you switch to another seasonal menu.'),
          kind('party', 'A party', 'Goes on top for the night. Your seasonal menu is back after it.')),
        p?.on ? h('p', { class: 'hint' }, 'Switch it off to change this.') : null),
      h('div', { class: 'pm-fields' },
        field('pm-name', 'Name', name),
        field('pm-slug', 'Link', slug, p ? isKeepsake(p.slug) ? 'You can change this: the code on the wooden menu keeps opening tonight\'s menu.'
          : 'Changing this breaks QR codes you already printed.' : 'The end of the address in the QR code. Lowercase letters, numbers and hyphens.'),
        field('pm-tagline', 'Tagline', textInput(d.tagline, TAGLINE_MAX, v => { d.tagline = v; }), 'One line under the name. Optional.'),
        dates,
      ),
      h('fieldset', { class: 'pm-themes' }, h('legend', { class: 'label' }, 'Look'),
        h('div', { class: 'pm-themes__row' }, ...THEMES.map(t => {
          const r: HTMLInputElement = h('input', { type: 'radio', name: 'theme', value: t.id, class: 'visually-hidden', onchange: on(() => { d.theme = t.id; setDirty(true); }) });
          r.checked = d.theme === t.id;
          return h('label', { class: `pm-theme theme-${t.id}` }, r, h('span', { class: 'pm-theme__art', 'aria-hidden': 'true' }, 'Aa'), h('span', {}, t.label));
        }))),
      h('label', { class: 'switch' }, listed, 'Let guests preview it before it is on'),
    ),

    h('section', { class: 'pm-sections', 'aria-label': 'Menu' }),
    h('p', { class: 'form-error', role: 'alert', 'data-edit-error': true }),
    h('div', { class: 'pm-save' },
      h('span', { class: 'muted', 'data-save-state': true }),
      p ? h('button', { class: 'btn btn--danger', type: 'button', onclick: on(() => void remove()) }, 'Delete') : null,
      h('button', { class: 'btn btn--primary', type: 'submit', 'data-save': true }, p ? 'Save' : 'Create menu')),
  ));
  renderSections();
}

/** Redraws the sections after drinks or sections moved. `focus` is the data-k of the control to return to. */
function renderSections(focus?: string) {
  const d = draft!;
  const box = $('.pm-sections', host)!;
  const full = drinkCount() >= MAX_DRINKS;
  box.replaceChildren(
    h('div', { class: 'pm-sections__head' }, h('h2', {}, 'Menu'), h('span', { class: 'muted' }, `${drinkCount()} of ${MAX_DRINKS} drinks`)),
    ...(d.saved && !d.saved.stock_checked ? [h('p', { class: 'notice notice--warn' }, 'Bar Assistant can\'t be reached, so stock isn\'t checked and new drinks can\'t be added.')] : []),
    ...d.sections.map((s, n) => sectionBlock(s, n, full)),
    h('button', { class: 'btn', type: 'button', disabled: d.sections.length >= MAX_SECTIONS, onclick: on(() => {
      d.sections.push({ name: '', items: [] });
      changed(`sn-${d.sections.length - 1}`);
    }) }, 'Add section'),
  );
  if (!focus) return;
  const target = $<HTMLButtonElement>(`[data-k="${focus}"]`, box);
  // The top drink can't go further up: land on its "down" button instead, and the other way round.
  const other = target?.disabled ? $<HTMLButtonElement>(`[data-k="${focus.replace(/^(up|down)/, m => (m === 'up' ? 'down' : 'up'))}"]`, box) : null;
  (other ?? target)?.focus();
}

function changed(focus?: string, say?: string) {
  setDirty(true);
  renderSections(focus);
  if (say) live.textContent = say;
}

function moveBtn(dir: 'up' | 'down', key: string, label: string, disabled: boolean, fn: () => void) {
  return h('button', { class: 'icon-btn icon-btn--sm icon-btn--move', type: 'button', 'data-k': `${dir}${key}`, 'aria-label': label, disabled, onclick: on(fn) }, dir === 'up' ? '\u2191' : '\u2193');
}

function sectionBlock(s: DraftSection, n: number, full: boolean) {
  const d = draft!;
  const title = s.name || `section ${n + 1}`;
  const move = (by: number) => {
    d.sections.splice(n + by, 0, ...d.sections.splice(n, 1));
    changed(`${by < 0 ? 'up' : 'down'}-s-${n + by}`, `${title} moved to position ${n + by + 1}`);
  };
  return h('div', { class: 'pm-section', role: 'group', 'aria-label': title },
    h('div', { class: 'pm-section__head' },
      textInput(s.name, SECTION_MAX, v => { s.name = v; }, { 'aria-label': `Name of section ${n + 1}`, placeholder: 'Section name', 'data-k': `sn-${n}` }),
      moveBtn('up', `-s-${n}`, `Move ${title} up`, n === 0, () => move(-1)),
      moveBtn('down', `-s-${n}`, `Move ${title} down`, n === d.sections.length - 1, () => move(1)),
      h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'aria-label': `Remove ${title}`, onclick: on(async () => {
        if (s.items.length && !await confirmAction({ title: `Remove ${title}?`, body: `Its ${drinksLabel(s.items.length)} come off this menu too.`, ok: 'Remove', danger: true })) return;
        d.sections.splice(d.sections.indexOf(s), 1);
        changed(undefined, `${title} removed`);
      }) }, 'Remove')),
    s.items.length
      ? h('ol', { class: 'pm-drinks' }, ...s.items.map((i, k) => drinkRow(i, n, k)))
      : h('p', { class: 'muted pm-empty' }, 'No drinks here yet.'),
    h('button', { class: 'btn btn--sm', type: 'button', disabled: full, 'data-k': `add-${n}`, onclick: on(() => openPicker(s)) }, 'Add drinks'),
  );
}

/** Up from the top of a section goes to the bottom of the one before it, and the other way round. */
function moveDrink(n: number, k: number, by: -1 | 1) {
  const { sections } = draft!;
  const from = sections[n]!;
  const inside = k + by >= 0 && k + by < from.items.length;
  const toN = inside ? n : n + by;
  const to = sections[toN]!;
  const [drink] = from.items.splice(k, 1);
  const at = inside ? k + by : by < 0 ? to.items.length : 0;
  to.items.splice(at, 0, drink!);
  changed(`${by < 0 ? 'up' : 'down'}-d-${toN}-${at}`, `${drink!.name} is now ${at + 1} of ${to.items.length} in ${to.name || `section ${toN + 1}`}`);
}

function drinkRow(i: PartyDrink, n: number, k: number) {
  const { sections } = draft!;
  const first = n === 0 && k === 0;
  const last = n === sections.length - 1 && k === sections[n]!.items.length - 1;
  return h('li', { class: 'pm-drink' },
    h('div', { class: 'pm-drink__pic' }, drinkImage(i.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' },
        h('a', { href: cocktailUrl(i.slug), target: '_blank', rel: 'noopener' }, i.name),
        i.missing ? h('span', { class: 'badge badge--warn' }, 'Not in the library anymore') : null,
        i.in_stock === false ? h('span', { class: 'badge badge--warn' }, 'Out of stock') : null),
      textInput(i.blurb ?? '', BLURB_MAX, v => { i.blurb = v; }, { class: 'input input--sm', 'aria-label': `Blurb for ${i.name}`, placeholder: 'One line for the menu (optional)' })),
    h('div', { class: 'pm-drink__actions' },
      moveBtn('up', `-d-${n}-${k}`, `Move ${i.name} up`, first, () => moveDrink(n, k, -1)),
      moveBtn('down', `-d-${n}-${k}`, `Move ${i.name} down`, last, () => moveDrink(n, k, 1)),
      h('button', { class: 'icon-btn icon-btn--sm icon-btn--quiet', type: 'button', 'aria-label': `Remove ${i.name}`, onclick: on(() => {
        sections[n]!.items.splice(k, 1);
        changed(`add-${n}`, `${i.name} removed`);
      }) }, '\u00d7')),
  );
}

// ---------------------------------------------------------------- save, delete, switch on

function editError(message: string, retry?: { label: string; onClick: () => void }) {
  const el = $('[data-edit-error]', host);
  if (!el) return;
  el.replaceChildren(message, ...(retry ? [' ', h('button', { class: 'linkish', type: 'button', onclick: on(retry.onClick) }, retry.label)] : []));
}

function draftBody(d: Draft): PartyBody | string {
  if (!d.name.trim()) return 'Give the menu a name.';
  if (d.sections.some(s => !s.name.trim())) return 'Every section needs a name.';
  return {
    kind: d.kind, name: d.name, theme: d.theme, listed: d.listed,
    ...(d.slug ? { slug: d.slug } : {}),
    tagline: d.tagline.trim() || null,
    starts_on: (d.kind === 'party' && d.starts_on) || null, // a season has no dates
    ends_on: (d.kind === 'party' && d.ends_on) || null,
    sections: d.sections.map(s => ({ name: s.name, items: s.items.map(i => ({ slug: i.slug, blurb: i.blurb?.trim() || null })) })),
  };
}

/** Resolves to the saved party, or null with the reason shown. */
async function save(): Promise<Party | null> {
  const d = draft;
  const btn = $<HTMLButtonElement>('[data-save]', host);
  if (!d || !btn || btn.disabled) return null;
  const body = draftBody(d);
  if (typeof body === 'string') {
    editError(body);
    return null;
  }
  editError('');
  // Nothing may be typed into a form that is about to be replaced by the saved version.
  const form = $('.pm-edit', host)!;
  form.inert = true;
  btn.textContent = 'Saving...';
  try {
    const p = d.saved ? await saveParty(d.saved.id, d.saved.version, body) : await createParty(body);
    if (draft !== d) return p;
    shown = p.id;
    history.replaceState(null, '', `#${p.id}`);
    if (getSession() && !isOwner()) { // someone else signed in meanwhile: it is saved, not for their eyes, and opens again for the owner
      setDirty(false);
      void route();
      return null; // or "Switch on" would go on to ask them
    }
    openEditor(p);
    toast(p.live ? 'Saved. Guests see it within half a minute.' : 'Saved', 'success');
    return p;
  } catch (err) {
    form.inert = false;
    btn.textContent = d.saved ? 'Save' : 'Create menu';
    if (errCode(err) === 'stale') editError(staffError(err), { label: 'Reload (drops your changes)', onClick: () => { dirty = false; void route(); } });
    else editError(staffError(err));
    return null;
  }
}

async function toggleFromEditor() {
  const page = ctl;
  let p = draft?.saved;
  if (!p) return;
  if (dirty) {
    p = await save();
    if (!p) return;
  }
  const btn = $<HTMLButtonElement>('[data-live-btn]', host);
  if (btn) btn.disabled = true;
  try {
    const saved = await switchLive(p) && await getParty(p.id);
    if (page !== ctl) return void refreshList(); // the owner went on to something else while the bar answered
    if (saved) openEditor(saved);
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
  $('[data-live-btn]', host)?.focus();
}

async function remove() {
  const p = draft?.saved;
  if (!p) return;
  if (!await confirmAction({ title: `Delete ${p.name}?`, body: isKeepsake(p.slug)
    ? 'The menu is gone for good. Its QR code, the one on the wooden menu, keeps opening tonight\'s menu.'
    : 'The menu and its QR code stop working. This can\'t be undone.', ok: 'Delete', danger: true })) return;
  try {
    await deleteParty(p.id);
    dirty = false;
    toast(`${p.name} deleted`, 'success');
    go('');
  } catch (err) {
    editError(staffError(err));
  }
}

// ---------------------------------------------------------------- drink picker

const picker = $<HTMLDialogElement>('#picker-dialog')!;
const pickerQ = $<HTMLInputElement>('#picker-q')!;
const pickerStock = $<HTMLInputElement>('#picker-stock')!;
const pickerResults = $('[data-picker-results]')!;
let pickerCtl: AbortController | null = null;
let target: DraftSection | null = null;

function openPicker(s: DraftSection) {
  target = s;
  $('#picker-title')!.textContent = `Add to ${s.name || 'this section'}`;
  pickerQ.value = '';
  openDialog(picker, pickerQ);
  void searchLibrary();
}

async function searchLibrary(page = 1) {
  pickerCtl?.abort();
  const { signal } = (pickerCtl = new AbortController());
  if (page === 1) pickerResults.replaceChildren(stateBlock('loading', 'Searching...'));
  else $('[data-more]', pickerResults)?.remove();
  try {
    const r = await listCocktails({ q: pickerQ.value.trim(), in_stock: pickerStock.checked, sort: 'name', page }, signal);
    if (signal.aborted) return;
    let ul = $('ul', pickerResults);
    if (page === 1 || !ul) {
      if (!r.data.length) {
        pickerResults.replaceChildren(stateBlock('empty', 'No drinks match'));
        return;
      }
      ul = h('ul', { class: 'pm-pick' });
      pickerResults.replaceChildren(ul);
      pickerResults.scrollTop = 0;
    }
    ul.append(...r.data.map(pickRow));
    if (r.meta.page < r.meta.last_page) {
      pickerResults.append(h('button', { class: 'btn btn--ghost btn--block', type: 'button', 'data-more': true, onclick: on(() => void searchLibrary(page + 1)) }, 'Show more'));
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    const again = stateBlock('error', 'Could not search the library', staffError(err), { label: 'Try again', onClick: () => void searchLibrary(page) });
    if (page === 1) pickerResults.replaceChildren(again);
    else { again.dataset.more = ''; pickerResults.append(again); }
  }
}

function pickRow(c: Cocktail) {
  const added = () => draft!.sections.some(s => s.items.some(i => i.slug === c.slug));
  const btn: HTMLButtonElement = h('button', { class: 'btn btn--sm', type: 'button', onclick: on(() => {
    if (!target || added()) return;
    if (drinkCount() >= MAX_DRINKS) {
      toast(`A menu holds ${MAX_DRINKS} drinks`, 'error');
      return;
    }
    target.items.push({ slug: c.slug, name: c.name, blurb: null, thumb: c.thumb, placeholder: c.placeholder, in_stock: c.in_stock, missing: false });
    changed(undefined, `${c.name} added`);
    mark();
  }) });
  const mark = () => {
    const yes = added();
    btn.disabled = yes;
    btn.textContent = yes ? 'Added' : 'Add';
    btn.setAttribute('aria-label', yes ? `${c.name} is on this menu` : `Add ${c.name}`);
  };
  mark();
  return h('li', { class: 'pm-pick__row' },
    h('div', { class: 'pm-drink__pic' }, drinkImage(c.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' }, c.name, c.in_stock ? null : h('span', { class: 'badge badge--warn' }, 'Out of stock')),
      h('p', { class: 'pm-pick__ing' }, ingredientLine(c))),
    btn);
}

let debounce: number | undefined;
pickerQ.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = window.setTimeout(() => void searchLibrary(), 250);
});
pickerStock.addEventListener('change', () => void searchLibrary());
$('[data-picker-form]')!.addEventListener('submit', e => {
  e.preventDefault();
  clearTimeout(debounce);
  void searchLibrary();
});
picker.addEventListener('close', () => {
  pickerCtl?.abort();
  // The button that opened the picker was redrawn while drinks were added.
  if (target && draft) $(`[data-k="add-${draft.sections.indexOf(target)}"]`, host)?.focus();
});
setupDialog(picker);

window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
window.addEventListener('hashchange', () => void route());
document.addEventListener('visibilitychange', () => void refreshList());
guardForm(host, () => dirty, () => { dirty = false; void route(); });
void route();
