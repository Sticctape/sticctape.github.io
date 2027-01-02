// /print/ (bar staff): menu cards, QR table cards and, for the owner, a prep sheet.
// The preview is the printed page: @media print hides everything else and drops the scaling.
// The guest password typed here only ever goes onto the sheet. It is not stored, sent, or put in the address or the QR code:
// that has a code of its own, which signs guests in and can be taken back.
import { site } from '../content/site';
import { ApiError, getMenu, getPartyMenu } from '../lib/api';
import { formatMl, formatOz } from '../lib/batch';
import { $, h, stateBlock, toast } from '../lib/dom';
import { getGuestLink, menuLink, newGuestCode, switchGuestLink, switchKeepsake, type GuestLink } from '../lib/guest-link';
import { isKeepsake, partyDates } from '../lib/party';
import { listParties, type PartySummary } from '../lib/party-api';
import { planPrep, splitDrinks, type PrepRow } from '../lib/prep';
import { cutColumns, menuParts, shortText, splitParts, type MenuPart } from '../lib/print-text';
import { frameArt, headerArt } from '../lib/print-art';
import { qrSvg } from '../lib/qr';
import { confirmAction, staffError } from '../lib/queue-ui';
import { canRunQueue, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import type { Menu, PartyTheme } from '../lib/types';

type SheetId = 'menu' | 'fold' | 'qr' | 'prep';
const SHEETS: { id: SheetId; label: string; what: string; owner?: boolean }[] = [
  { id: 'menu', label: 'Menu card', what: 'One letter page for the bar top.' },
  { id: 'fold', label: 'Table tent', what: 'One letter page folded in half. The menu faces one way, the QR code the other.' },
  { id: 'qr', label: 'QR cards', what: 'Four cards to cut out, or one big sign.' },
  { id: 'prep', label: 'Prep sheet', what: 'Bottles, ounces and citrus for the whole menu. For you, not the guests.', owner: true },
];
const MAX_GUESTS = 200;
const MAX_EACH = 20;
const PASSWORD_MAX = 40;

const host = $('[data-pk]')!;
const live = $('[data-pk-live]')!;
const on = (fn: () => void) => fn as EventListener;
const isOwner = () => getSession()?.role === 'owner';
const params = new URLSearchParams(location.search);

let ctl: AbortController | null = null;
let parties: PartySummary[] = [];
let menu: Menu | null = null;
let link: GuestLink | null = null; // null: could not be read
let source = params.get('m') ?? ''; // a seasonal or party menu's slug, or '' for tonight's menu
let sheet: SheetId = SHEETS.find(s => s.id === params.get('sheet'))?.id ?? 'menu';
const opt = { ingredients: true, descriptions: true, password: '', qrSize: 'cards' as 'cards' | 'sign', guests: 12, each: 3 };
let fixed = new Map<string, number>(); // drinks whose number was set by hand on the prep sheet

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (n: number) => String(Number(n.toFixed(2)));

// ---------------------------------------------------------------- loading

async function load() {
  ctl?.abort();
  const mine = ctl = new AbortController();
  menu = link = null;
  if (!canRunQueue(getSession()?.role)) {
    opt.password = '';
    host.replaceChildren(stateBlock('empty', 'For the people behind the bar', 'Sign in with the owner or staff password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (!isOwner() && sheet === 'prep') sheet = 'menu';
  host.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    // Only the owner can list the menus. Staff still get tonight's, or another one from its link.
    const [list, m, l] = await Promise.all([
      isOwner() ? listParties(mine.signal) : Promise.resolve([]),
      source ? getPartyMenu(source, mine.signal) : getMenu(mine.signal),
      getGuestLink(mine.signal).catch(() => null), // the cards still print, with a code that asks for the password
    ]);
    if (mine !== ctl) return;
    parties = list;
    menu = m;
    link = l;
    render();
  } catch (err) {
    if (mine !== ctl || (err as Error)?.name === 'AbortError') return;
    if (source && err instanceof ApiError && err.kind === 'not_found') {
      host.replaceChildren(stateBlock('empty', 'That menu is gone', 'It was deleted, or its link was changed.', { label: 'Use tonight\'s menu', onClick: () => pick('') }));
      return;
    }
    host.replaceChildren(stateBlock('error', 'Could not load the menu', staffError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

function remember() {
  const p = new URLSearchParams();
  if (source) p.set('m', source);
  if (sheet !== 'menu') p.set('sheet', sheet);
  history.replaceState(null, '', `${location.pathname}${p.size ? `?${p}` : ''}`);
}

function pick(slug: string) {
  source = slug;
  fixed = new Map();
  remember();
  void load();
}

// ---------------------------------------------------------------- controls

function toggle(label: string, key: 'ingredients' | 'descriptions') {
  const i: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', checked: opt[key], onchange: on(() => { opt[key] = i.checked; draw(); }) });
  return h('label', { class: 'switch' }, i, label);
}

function field(id: string, label: string, input: HTMLElement, hint?: string) {
  input.id = id;
  if (hint) input.setAttribute('aria-describedby', `${id}-hint`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null);
}

function passwordField() {
  const i: HTMLInputElement = h('input', {
    class: 'input', type: 'text', maxlength: PASSWORD_MAX, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
    'data-1p-ignore': true, 'data-lpignore': 'true', oninput: on(() => { opt.password = i.value.trim(); draw(); }),
  });
  i.value = opt.password;
  return field('pk-pass', link?.on ? 'Guest password (optional)' : 'Guest password', i, link?.on
    ? 'For guests who type the address, or put the site on their Home Screen for alerts. The one party guests use, not yours. It goes on the paper and nowhere else.'
    : 'The one party guests use, not yours. It goes on the paper and nowhere else. Leave it empty and the card says to ask at the bar.');
}

/** What scanning does, for every card there is. Only the owner can change it. */
function scanControls() {
  if (!link) return null;
  const change = (label: string, send: () => Promise<GuestLink>, done: string, ask?: Parameters<typeof confirmAction>[0]) => {
    const b: HTMLButtonElement = h('button', { class: 'btn btn--sm', type: 'button', onclick: on(async () => {
      if (ask && !await confirmAction(ask)) return;
      b.disabled = true;
      try {
        link = await send();
        toast(done, 'success');
        controls();
      } catch (err) {
        b.disabled = false;
        toast(staffError(err), 'error');
      }
    }) }, label);
    return b;
  };
  const buttons = link.on ? [
    change('Switch off', () => switchGuestLink(false), 'Scanning asks for the password now.', {
      title: 'Switch off signing in by scanning?', ok: 'Switch off', danger: true,
      body: 'Every card asks for the guest password instead, also the ones you already printed. Switch it back on and the same cards work again. Guests who are signed in stay signed in.'
        + (link.keepsake ? ' The wooden menu asks for it too.' : ''),
    }),
    change('Make a new code', newGuestCode, 'New code made. Print new cards.', {
      title: 'Make a new code?', ok: 'Make a new code', danger: true,
      body: 'For when a card or the link got around. A guest password that is printed on the card keeps working. Cards you already printed stop signing guests in for good and ask for the password, so print new ones. Guests who are signed in stay signed in.'
        + (link.keepsake ? ' The wooden menu and the cards and links from New Year\'s Eve 2026 have another code. They keep working until you switch off the wooden menu.' : ''),
    }),
  ] : [change('Switch on', () => switchGuestLink(true), 'Scanning signs guests in again.')];
  // While everything is off there is nothing to say about one code.
  const keepsake = !link.on || link.keepsake === undefined || !isOwner() ? [] : [
    h('p', {}, h('strong', {}, link.keepsake ? 'The wooden menu signs guests in too' : 'The wooden menu asks for the password')),
    h('p', { class: 'hint' }, link.keepsake
      ? 'It has a code of its own, the same as the cards and links from New Year\'s Eve 2026. That one keeps working after a new code or a new guest password.'
      : 'Its code is switched off, also on the cards and links from New Year\'s Eve 2026. It still opens tonight\'s menu.'),
    h('div', { class: 'pk-code__do' }, link.keepsake
      ? change('Switch off the wooden menu', () => switchKeepsake(false), 'The wooden menu asks for the password now.', {
        title: 'Switch off the wooden menu?', ok: 'Switch off', danger: true,
        body: 'It still opens tonight\'s menu, but whoever scans it types the guest password. The cards and links from New Year\'s Eve 2026 have the same code, so they ask for it too. Newer cards keep signing guests in. You can switch it back on.',
      })
      : change('Switch on the wooden menu', () => switchKeepsake(true), 'The wooden menu signs guests in again.')),
  ];
  return h('div', { class: 'pk-code', 'data-pk-code': true },
    h('p', {}, h('strong', {}, link.on ? 'Scanning signs guests in' : 'Scanning asks for the password')),
    h('p', { class: 'hint' }, link.on ? 'No password needed. The code only ever makes somebody a guest.' : 'Signing in by scanning is switched off, on every card.'),
    isOwner() ? h('div', { class: 'pk-code__do' }, ...buttons) : null,
    ...keepsake);
}

/** Whole-number box that keeps the last good value while someone is typing. `cleared` runs instead when it is left empty. */
function numberInput(value: number, max: number, set: (n: number) => void, attrs: Record<string, string> = {}, min = 1, cleared?: () => void) {
  const i: HTMLInputElement = h('input', {
    class: 'input', type: 'number', inputmode: 'numeric', min, max, step: 1, autocomplete: 'off', ...attrs,
    oninput: on(() => {
      const n = i.valueAsNumber;
      const ok = Number.isInteger(n) && n >= min && n <= max;
      if (ok) { i.removeAttribute('aria-invalid'); value = n; set(n); } else i.setAttribute('aria-invalid', 'true');
    }),
    onchange: on(() => {
      if (!i.hasAttribute('aria-invalid')) return;
      const n = i.valueAsNumber;
      if (cleared && !Number.isFinite(n)) {
        i.removeAttribute('aria-invalid');
        cleared();
        return;
      }
      value = Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : value;
      i.value = String(value);
      i.removeAttribute('aria-invalid');
      set(value);
    }),
  });
  i.value = String(value);
  return i;
}

const drinks = () => menu!.categories.flatMap(c => c.items);
const drinkKey = (i: { slug: string | null; name: string }, n: number) => i.slug ?? `${n}:${i.name}`;
const servings = () => splitDrinks(opt.guests * opt.each, drinks().map((d, n) => fixed.get(drinkKey(d, n)) ?? null));

function prepControls() {
  const list = h('ul', { class: 'pk-split' });
  const reset = h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: on(() => { fixed.clear(); refresh(); }) }, 'Split evenly');
  const inputs = drinks().map((d, n) => numberInput(0, MAX_GUESTS * MAX_EACH, v => { fixed.set(drinkKey(d, n), v); refresh(inputs[n]); },
    { 'aria-label': `How many ${d.name}` }, 0, () => { fixed.delete(drinkKey(d, n)); refresh(); }));
  // Everything but the box being typed in follows the new split.
  const refresh = (typing?: HTMLInputElement) => {
    servings().forEach((s, n) => {
      if (inputs[n] !== typing) inputs[n]!.value = String(s);
      inputs[n]!.closest('li')?.classList.toggle('is-set', fixed.has(drinkKey(drinks()[n]!, n)));
    });
    reset.hidden = !fixed.size;
    draw();
  };
  list.append(...drinks().map((d, n) => h('li', {}, h('span', {}, d.name), inputs[n]!)));
  refresh();
  return [
    h('div', { class: 'pk-pair' },
      field('pk-guests', 'Guests', numberInput(opt.guests, MAX_GUESTS, v => { opt.guests = v; refresh(); })),
      field('pk-each', 'Drinks each', numberInput(opt.each, MAX_EACH, v => { opt.each = v; refresh(); }))),
    h('details', { class: 'pk-adjust' },
      h('summary', {}, 'Set how many of each drink'),
      h('p', { class: 'hint' }, 'Starts as an even split. Change one and the rest share what is left. Clear it to put it back.'),
      list, reset),
  ];
}

function sizeChoice() {
  const one = (v: 'cards' | 'sign', label: string) => {
    const r: HTMLInputElement = h('input', { type: 'radio', name: 'pk-size', value: v, checked: opt.qrSize === v, onchange: on(() => { opt.qrSize = v; draw(); }) });
    return h('label', { class: 'pk-radio' }, r, label);
  };
  return h('fieldset', { class: 'pk-choice' }, h('legend', {}, 'Size'), one('cards', 'Four cards to cut out'), one('sign', 'One big sign'));
}

function sheetControls(): (HTMLElement | null)[] {
  switch (sheet) {
    case 'menu': return [toggle('Ingredients', 'ingredients'), toggle('Descriptions', 'descriptions')];
    case 'fold': return [toggle('Ingredients', 'ingredients'), toggle('Descriptions', 'descriptions'), scanControls(), passwordField()];
    case 'qr': return [sizeChoice(), scanControls(), passwordField()];
    case 'prep': return prepControls();
  }
}

function render() {
  if (!menu) return;
  const choice: HTMLSelectElement = h('select', { class: 'select', onchange: on(() => pick(choice.value)) },
    h('option', { value: '' }, 'Tonight\'s menu'),
    ...parties.map(p => h('option', { value: p.slug }, p.live ? `${p.name} (on now)` : p.name)),
    // Staff can't list the menus, so the one from the link stands on its own.
    source && !parties.some(p => p.slug === source) ? h('option', { value: source }, menu.party?.name ?? source) : null);
  choice.value = source;

  const tabs = SHEETS.filter(s => !s.owner || isOwner()).map(s => {
    const r: HTMLInputElement = h('input', { type: 'radio', name: 'pk-sheet', value: s.id, class: 'visually-hidden', checked: s.id === sheet, onchange: on(() => { sheet = s.id; remember(); controls(); }) });
    return h('label', { class: 'pk-tab' }, r, h('strong', {}, s.label), h('span', {}, s.what));
  });

  host.replaceChildren(h('div', { class: 'pk-layout' },
    h('div', { class: 'pk-side' },
      field('pk-source', 'Menu', choice),
      h('fieldset', { class: 'pk-tabs' }, h('legend', {}, 'What to print'), ...tabs),
      h('div', { class: 'pk-options', 'data-pk-options': true }),
      h('div', { class: 'pk-notes', 'data-pk-notes': true }),
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', 'data-pk-print': true, onclick: on(() => window.print()) }, 'Print'),
      h('p', { class: 'hint' }, 'Letter paper, portrait, 100% scale. To keep a PDF, pick "Save as PDF" as the printer, or on an iPad share it from the print preview.')),
    h('section', { class: 'pk-preview', 'aria-label': 'Preview', 'data-pk-preview': true })));
  controls();
}

function controls() {
  const box = $('[data-pk-options]', host)!;
  box.replaceChildren();
  // prepControls draws as it builds; the rest only need one draw at the end.
  const c = sheetControls();
  box.replaceChildren(...c.filter(x => x !== null));
  if (sheet !== 'prep') draw();
}

// ---------------------------------------------------------------- the sheets

interface Look { theme: PartyTheme; title: string; date: string; tagline: string | null; url: string }
function look(): Look {
  // Cards that only carry the code for "Tonight's menu" stay on the bar for longer than a season, so they don't name it.
  const p = !source && sheet === 'qr' && menu!.party?.kind === 'season' ? null : menu!.party;
  // "Tonight's menu" can be a seasonal or party menu, but its card should still point at whatever is on.
  const url = menuLink(source && p ? p.slug : null, link?.code);
  return p
    ? { theme: p.theme, title: p.name, date: partyDates(p), tagline: p.tagline, url }
    : { theme: 'house', title: site.menu.title, date: '', tagline: null, url };
}

const logo = () => h('img', { class: 'pk-logo', src: '/brand/streeters-wordmark-dark.webp', alt: site.name, decoding: 'sync' });
const paper = (l: Look, cls: string, ...kids: (Node | null)[]) => h('div', { class: `pk-sheet pk-${l.theme} ${cls}` }, ...kids);

/**
 * The menu as blocks that must not be split: a section's heading stays with its first drink.
 * Columns are filled with these by hand, because Safari ignores CSS columns when it prints.
 */
function menuUnits(parts: MenuPart[], show: { ingredients: boolean; descriptions: boolean }) {
  return parts.flatMap(p => p.lines.map((l, n) => h('div', { class: 'pk-unit pk-drink' },
    n === 0 ? h('h2', {}, p.name) : null,
    h('h3', {}, l.name),
    show.descriptions && l.text ? h('p', { class: 'pk-desc' }, l.text) : null,
    show.ingredients && l.ingredients ? h('p', { class: 'pk-ing' }, l.ingredients) : null)));
}

/** Deals the units over the columns, in order, so that the tallest column is as short as it can be. */
function deal(cols: HTMLElement[], units: HTMLElement[]) {
  cols[0]!.replaceChildren(...units); // all columns are equally wide, so heights measured here hold in any of them
  const cuts = cutColumns(units.map(u => u.offsetHeight), cols.length);
  cols.forEach((c, n) => c.replaceChildren(...units.slice(cuts[n], cuts[n + 1])));
}

/**
 * Fills `room` with the units in the biggest type that fits, or returns false if even `min` is too big (they are still
 * shown, at `min`). More columns are only used when they buy clearly bigger type. Fits to 98%, because print rounds
 * text a little differently from the screen.
 */
function fitList(room: HTMLElement, units: HTMLElement[], max: number, min: number, colChoices: number[], opts: { cls?: string; center?: boolean } = {}): boolean {
  const list = h('div', { class: `pk-list ${opts.cls ?? ''}` });
  room.replaceChildren(list);
  const space = room.clientHeight;
  const layout = (pt: number, c: number) => {
    const cols = Array.from({ length: c }, () => h('div', { class: 'pk-col' }));
    list.replaceChildren(...cols);
    list.style.setProperty('--fs', `${pt}pt`); // CSSOM, so the CSP allows it
    deal(cols, units);
    return list.offsetHeight <= space * 0.98 && cols.every(x => x.scrollWidth <= x.clientWidth + 1);
  };
  let best: { pt: number; cols: number } | null = null;
  for (const c of colChoices) {
    let pt = max;
    while (pt >= min && !layout(pt, c)) pt -= 0.5;
    if (pt >= min && (!best || pt > best.pt + 1.5)) best = { pt, cols: c };
  }
  layout(best?.pt ?? min, best?.cols ?? colChoices[colChoices.length - 1]!);
  // From here on nothing is left for the printer's own layout pass to work out.
  room.style.setProperty('flex', 'none');
  room.style.setProperty('height', `${space}px`);
  if (opts.center) list.style.setProperty('margin-top', `${Math.max(0, Math.floor((space - list.offsetHeight) / 2))}px`);
  return !!best;
}

/** Shrinks one block of text (a long party name) until it fits its box. */
function fitText(el: HTMLElement, max: number, min: number, lines: number) {
  let pt = max;
  do el.style.setProperty('--fs', `${pt}pt`); while ((el.offsetHeight > pt * 1.34 * lines || el.scrollWidth > el.clientWidth + 1) && (pt -= 1) >= min);
}

const NO_DRINKS = 'There are no drinks on this menu yet.';

/** For the sheets with a QR code. */
function codeNotes(): string[] {
  const p = parties.find(x => x.slug === source);
  return [
    link ? '' : 'Could not get the sign-in code, so this QR code asks for the guest password. Reload the page before you print.',
    p && !p.on && !p.listed && !isKeepsake(p.slug) ? 'This menu is hidden, so the code opens nothing until you switch it on or let guests preview it.' : '',
  ].filter(Boolean);
}

/** Puts the sheets in the preview and returns what the person should know before printing. */
type Draw = (out: HTMLElement, l: Look) => string[];

const drawMenu: Draw = (out, l) => {
  const parts = menuParts(menu!);
  if (!parts.length) return [NO_DRINKS];
  for (let pages = 1; ; pages++) {
    const runs = splitParts(parts, pages);
    const sheets = runs.map((run, n) => {
      const room = h('div', { class: 'pk-room' });
      const title = h('h1', { class: 'pk-title' }, l.title);
      const s = paper(l, 'pk-menu',
        h('div', { class: 'pk-frame' }), ...frameArt(l.theme),
        h('div', { class: 'pk-body' },
          h('header', { class: 'pk-top' }, headerArt(l.theme),
            l.date ? h('p', { class: 'pk-date' }, l.date) : null, title,
            n === 0 && l.tagline ? h('p', { class: 'pk-tagline' }, l.tagline) : null),
          room,
          h('footer', { class: 'pk-foot' }, logo())));
      return { s, room, title, units: menuUnits(run, opt) };
    });
    out.replaceChildren(...sheets.map(x => x.s));
    for (const x of sheets) fitText(x.title, 50, 20, 2);
    // Past three pages there is nothing sensible left to try: 40 drinks with everything on fit well before that.
    if (sheets.map(x => fitList(x.room, x.units, 19, 9.5, [1, 2], { center: true })).every(Boolean) || pages === 4) {
      return pages > 1 ? [`This menu needs ${pages} pages at a readable size. ${opt.descriptions ? 'Turn off descriptions' : opt.ingredients ? 'Turn off ingredients' : 'Take some drinks off'} to get it onto one.`] : [];
    }
  }
};

function scanBlock(l: Look, cls = '') {
  const address = `${site.url.replace(/^https?:\/\//, '')}/menu`; // while it is on, this short address opens this menu too
  const password = opt.password ? [h('strong', {}, opt.password)] : [];
  return h('div', { class: `pk-scan ${cls}` },
    h('div', { class: 'pk-qr' }, qrSvg(l.url, `QR code for ${l.url}`)),
    h('p', { class: 'pk-scan__do' }, 'Scan to order a drink'),
    ...(link?.on ? [
      h('p', { class: 'pk-scan__pass' }, 'No password needed'),
      h('p', { class: 'pk-scan__url' }, `Or go to ${address}${password.length ? ', password ' : ' and ask at the bar for the password'}`, ...password),
    ] : [
      h('p', { class: 'pk-scan__pass' }, password.length ? 'Password ' : 'Ask at the bar for the password', ...password),
      h('p', { class: 'pk-scan__url' }, address),
    ]));
}

const drawFold: Draw = (out, l) => {
  const parts = menuParts(menu!);
  if (!parts.length) return [NO_DRINKS];
  const tries = [
    { ingredients: opt.ingredients, descriptions: opt.descriptions, left: '' },
    { ingredients: opt.ingredients, descriptions: false, left: 'descriptions' },
    { ingredients: false, descriptions: false, left: opt.descriptions ? 'descriptions and ingredients' : 'ingredients' },
  ].filter((_t, n) => n === 0 || (n === 1 ? opt.descriptions : opt.ingredients));
  const title = h('h1', { class: 'pk-title' }, l.title);
  const small = h('h1', { class: 'pk-title' }, l.title);
  const room = h('div', { class: 'pk-room' });
  out.replaceChildren(paper(l, 'pk-fold',
    h('div', { class: 'pk-panel pk-panel--back' }, h('div', { class: 'pk-frame' }), ...frameArt(l.theme),
      h('div', { class: 'pk-cover' },
        h('div', { class: 'pk-cover__name' }, headerArt(l.theme), l.date ? h('p', { class: 'pk-date' }, l.date) : null, title,
          l.tagline ? h('p', { class: 'pk-tagline' }, l.tagline) : null, logo()),
        scanBlock(l))),
    h('div', { class: 'pk-crease' }),
    h('div', { class: 'pk-panel' }, h('div', { class: 'pk-frame' }), ...frameArt(l.theme),
      h('div', { class: 'pk-body' }, h('header', { class: 'pk-top' }, small), room))));
  fitText(title, 40, 16, 3);
  fitText(small, 26, 14, 1);
  for (const [n, t] of tries.entries()) {
    if (fitList(room, menuUnits(parts, t), 14, 8.5, [1, 2, 3], { center: true })) return [
      ...codeNotes(),
      'Print it, then fold it in half along the marks so both sides face out.',
      ...(n ? [`Half a page is too small for everything on this menu, so the ${t.left} are left off.`] : []),
    ];
  }
  return ['This menu is too long for half a page. Use the menu card instead.'];
};

const drawQr: Draw = (out, l) => {
  const card = () => {
    const title = h('h1', { class: 'pk-title' }, l.title);
    return { title, el: h('div', { class: 'pk-card' }, h('div', { class: 'pk-frame' }), ...frameArt(l.theme), h('div', { class: 'pk-card__in' }, logo(), l.date ? h('p', { class: 'pk-date' }, l.date) : null, title, scanBlock(l))) };
  };
  const cards = Array.from({ length: opt.qrSize === 'sign' ? 1 : 4 }, card);
  out.replaceChildren(paper(l, opt.qrSize === 'sign' ? 'pk-sign' : 'pk-cards', ...cards.map(c => c.el)));
  for (const c of cards) fitText(c.title, opt.qrSize === 'sign' ? 52 : 22, opt.qrSize === 'sign' ? 22 : 11, opt.qrSize === 'sign' ? 2 : 1);
  return codeNotes();
};

function amountText(r: PrepRow) {
  const counts = r.counts.map(c => `${num(c.amount)}${c.units ? ` ${c.units}` : ''}`);
  if (r.ml == null) return counts.join(' + ') || 'As needed';
  return [formatOz(r.ml), ...counts].join(' + ');
}
function buyText(r: PrepRow) {
  if (r.bottles) return plural(r.bottles, 'bottle');
  if (r.kind === 'egg' && r.ml != null && /white/i.test(r.name)) return `~${plural(Math.ceil(r.ml / 30 - 1e-6), 'egg')}`; // one large white is about an ounce
  return r.ml != null ? formatMl(r.ml) : '';
}

const drawPrep: Draw = (out, l) => {
  const all = drinks();
  if (!all.length) return [NO_DRINKS];
  const each = servings();
  const plan = planPrep(all.map((d, n) => ({ name: d.name, cocktail: d.cocktail, servings: each[n]! })));
  const pour = all.map((d, n) => ({ d, n: each[n]! })).filter(x => x.n > 0);

  // One group = its lines, the first of which carries the heading.
  const group = (title: string, lines: HTMLElement[]) => lines.map((l, n) => h('div', { class: 'pk-unit' }, n === 0 ? h('h2', {}, title) : null, l));
  const groups = [
    ...plan.groups.map(g => group(g.title, g.rows.map(r => h('div', { class: 'pk-line' },
      h('span', { class: 'pk-box' }),
      h('span', { class: 'pk-line__name' }, r.name, r.optional ? h('em', {}, ' (optional)') : null),
      h('span', { class: 'pk-line__amt' }, amountText(r)),
      h('span', { class: 'pk-line__buy' }, buyText(r)))))),
    group('Drinks', pour.map(({ d, n }) => h('div', { class: 'pk-line' },
      h('strong', { class: 'pk-line__n' }, n),
      h('span', { class: 'pk-line__name' }, d.name, ...[d.cocktail?.glass, d.cocktail?.garnish && `garnish: ${shortText(d.cocktail.garnish, 70)}`].filter(Boolean).map(t => h('em', {}, ` - ${t}`)))))),
  ].filter(g => g.length);
  const notes = [
    'Bottles are 750 ml. Fruit counts assume small ones, so there should be some left.',
    plan.uncounted.length ? `Not added up, no amounts in the recipe: ${plan.uncounted.join(', ')}.` : '',
    plan.ranges.length ? `The recipe gives a range and this uses the lower end: ${plan.ranges.join(', ')}.` : '',
  ].filter(Boolean);
  const stat = (n: string, what: string) => h('div', {}, h('strong', {}, n), h('span', {}, what));

  for (let pages = 1; ; pages++) {
    // Whole groups move together: the shopping on the first page, what doesn't fit after it on the next.
    const cuts = cutColumns(groups.map(g => g.length + 2), pages);
    const runs = Array.from({ length: pages }, (_, n) => groups.slice(cuts[n], cuts[n + 1]).flat()).filter(r => r.length);
    const rooms = runs.map(() => h('div', { class: 'pk-room' }));
    out.replaceChildren(...rooms.map((room, n) => paper(l, 'pk-prep', h('div', { class: 'pk-body' },
      h('header', { class: 'pk-prep__top' }, h('div', {}, h('h1', {}, `${l.title}: prep sheet`), l.date ? h('p', {}, l.date) : null), logo()),
      n === 0 ? h('div', { class: 'pk-stats' },
        stat(String(plan.drinks), fixed.size ? 'drinks' : `drinks (${plural(opt.guests, 'guest')} x ${opt.each})`),
        stat(String(plan.bottles), plan.bottles === 1 ? 'bottle' : 'bottles'),
        ...plan.fruit.map(f => stat(String(f.count), f.name))) : null,
      room,
      h('footer', { class: 'pk-prep__foot' }, ...notes.map(t => h('p', {}, t)))))));
    if (rooms.map((room, n) => fitList(room, runs[n]!, 12, 8, [1, 2], { cls: 'pk-list--prep' })).every(Boolean) || pages === 3) {
      return [
        ...(plan.uncounted.length ? [notes[1]!] : []),
        ...(runs.length > 1 ? [`This one needs ${runs.length} pages.`] : []),
      ];
    }
  }
};

const DRAW: Record<SheetId, Draw> = { menu: drawMenu, fold: drawFold, qr: drawQr, prep: drawPrep };

let said = '';
function draw() {
  const out = $('[data-pk-preview]', host);
  if (!out || !menu) return;
  out.replaceChildren();
  const l = look();
  const notes = DRAW[sheet](out, l);
  $('[data-pk-notes]', host)!.replaceChildren(...notes.map(n => h('p', { class: 'notice' }, n)));
  $<HTMLButtonElement>('[data-pk-print]', host)!.disabled = !out.childElementCount;
  // Browsers offer this as the PDF's file name.
  document.title = `${l.title} - ${SHEETS.find(s => s.id === sheet)!.label.toLowerCase()} | ${site.name}`;
  scale();
  const say = notes.join(' ');
  if (say !== said) live.textContent = said = say;
}

/** The sheets are laid out at their real size and shrunk to the column for the preview. */
function scale() {
  const out = $('[data-pk-preview]', host);
  if (out) out.style.setProperty('--scale', String(Math.min(1, out.clientWidth / (8.5 * 96))));
}

window.addEventListener('resize', scale);
onSessionChange(() => void load());
// The fit is measured, so the fonts have to be in first. A blocked font must not block the page.
void Promise.all(['400 20pt GinAndTonic', '400 12pt "Inter Variable"', '700 12pt "Inter Variable"'].map(f => document.fonts.load(f)))
  .catch(() => null).then(load);
