// Owner page: nightly stats, CSV export, and tab management (search, rename, ban, merge, delete).
import { ApiError } from '../lib/api';
import { $, h, stateBlock, toast } from '../lib/dom';
import { openDialog, setupDialog } from '../lib/dialogs';
import { deleteTab, exportCsv, listNights, listTabs, mergeTab, nightStats, updateTab } from '../lib/pos-api';
import type { NightStats, NightSummary, Tab } from '../lib/pos-types';
import { clock, confirmAction, downloadObjectUrl, staffError } from '../lib/queue-ui';
import { getSession, onSessionChange } from '../lib/session';
import { signOut } from '../lib/signout';
import { openSignIn } from '../lib/signin';

const gate = $('[data-own-body]')!;
const content = $('[data-own-content]')!;
const nightsEl = $('[data-nights]')!;
const summaryEl = $('[data-summary]')!;
const tabsEl = $('[data-tabs]')!;

let nights: NightSummary[] = [];
let selected: string | null = null;
let statsCtl: AbortController | null = null;
let tabs: Tab[] = [];
let tabsCtl: AbortController | null = null;
const busy = new Set<string>();

const isOwner = () => getSession()?.role === 'owner';

const dateLabel = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function duration(sec: number | null) {
  if (sec == null || !Number.isFinite(sec)) return '-';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

// ---------------------------------------------------------------- gate

function renderGate() {
  const role = getSession()?.role;
  if (isOwner()) {
    gate.hidden = true;
    content.hidden = false;
    return true;
  }
  gate.hidden = false;
  content.hidden = true;
  gate.replaceChildren(h('div', { class: 'q-gate' },
    h('h2', { class: 'display' }, 'Owner only'),
    h('p', { class: 'muted' }, role ? 'This account cannot see stats or tabs. Sign in with the owner password.' : 'Sign in with the owner password.'),
    h('div', { class: 'own-tabrow__actions' },
      h('button', { class: 'btn btn--primary btn--lg', type: 'button', onclick: (() => openSignIn()) as EventListener }, 'Sign in'),
      role ? h('button', { class: 'btn btn--ghost btn--lg', type: 'button', onclick: (() => void signOut()) as EventListener }, 'Sign out') : null),
  ));
  return false;
}

// ---------------------------------------------------------------- nights

async function loadNights() {
  nightsEl.replaceChildren(h('li', {}, stateBlock('loading', 'Loading nights...')));
  try {
    nights = await listNights();
    if (!isOwner()) return clear();
  } catch (err) {
    nightsEl.replaceChildren(h('li', {}, stateBlock('error', 'Could not load nights', staffError(err), { label: 'Try again', onClick: () => void loadNights() })));
    return;
  }
  if (!nights.length) {
    nightsEl.replaceChildren(h('li', {}, stateBlock('empty', 'No nights yet', 'Open the bar from the queue to start one.')));
    summaryEl.replaceChildren();
    return;
  }
  if (!selected || !nights.some(n => n.id === selected)) selected = nights[0]!.id;
  renderNights();
  void loadSummary(selected);
}

function renderNights() {
  nightsEl.replaceChildren(...nights.map(n => h('li', {},
    h('button', {
      class: 'own-night', type: 'button', 'aria-current': n.id === selected ? 'true' : 'false',
      onclick: (() => { selected = n.id; renderNights(); void loadSummary(n.id); }) as EventListener,
    },
    h('span', { class: 'own-night__date' }, dateLabel(n.opened_at)),
    h('span', { class: 'own-night__meta' },
      `${clock(n.opened_at)} - `, n.closed_at ? clock(n.closed_at) : h('span', { class: 'own-night__live' }, 'open now'),
      ` - ${n.tabs} tab${n.tabs === 1 ? '' : 's'}`),
    h('span', { class: 'own-night__count', 'aria-label': `${n.items_completed} drinks served` }, String(n.items_completed))))));
}

async function loadSummary(id: string) {
  statsCtl?.abort();
  statsCtl = new AbortController();
  summaryEl.replaceChildren(stateBlock('loading', 'Loading night...'));
  try {
    renderSummary(await nightStats(id, statsCtl.signal));
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    summaryEl.replaceChildren(stateBlock('error', 'Could not load this night', staffError(err), { label: 'Try again', onClick: () => void loadSummary(id) }));
  }
}

function bars(rows: { label: string; count: number }[], empty: string) {
  if (!rows.length) return h('p', { class: 'muted' }, empty);
  const max = Math.max(...rows.map(r => r.count), 1);
  return h('ol', { class: 'own-bars' }, ...rows.map(r => {
    const fill = h('span', { class: 'own-bar__fill' });
    fill.style.setProperty('--w', `${Math.round((r.count / max) * 100)}%`);
    return h('li', { class: 'own-bar' },
      h('span', { class: 'own-bar__label', title: r.label }, r.label),
      h('span', { class: 'own-bar__n' }, String(r.count)),
      h('span', { class: 'own-bar__track', 'aria-hidden': 'true' }, fill));
  }));
}

/** by_hour comes as the ISO start of each UTC hour (the API) or a UTC hour 0-23 (old mock). Lay them out in time order from when the night opened, in local time. */
function hourChart(s: NightStats) {
  if (!s.by_hour.length) return h('p', { class: 'muted' }, 'No orders this night.');
  const opened = Date.parse(s.night.opened_at);
  const base = Number.isFinite(opened) ? Math.floor(opened / 3600000) * 3600000 : Date.UTC(2000, 0, 1);
  const slot = (hour: number | string) => {
    if (typeof hour === 'string') {
      const t = Date.parse(hour);
      return Number.isFinite(t) ? Math.max(0, Math.round((t - base) / 3600000)) : 0;
    }
    const utcHour = hour;
    const startHour = new Date(base).getUTCHours();
    return (utcHour - startHour + 24) % 24; // hours after the night opened
  };
  const counts = new Map<number, number>();
  for (const b of s.by_hour) counts.set(slot(b.hour), (counts.get(slot(b.hour)) ?? 0) + b.count);
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  const max = Math.max(...counts.values(), 1);
  const cols: HTMLElement[] = [];
  const summary: string[] = [];
  for (let i = first; i <= last; i++) {
    const n = counts.get(i) ?? 0;
    const label = new Date(base + i * 3600000).toLocaleTimeString([], { hour: 'numeric' }).replace(/\s?([AP])M/i, (_m, p: string) => p.toLowerCase());
    if (n) summary.push(`${label}: ${n}`);
    const col = h('span', { class: 'own-hour__col' }, n ? h('span', { class: 'own-hour__n' }, String(n)) : null);
    col.style.setProperty('--h', `${Math.round((n / max) * 100)}%`);
    cols.push(h('li', { class: 'own-hour' }, col, h('span', { class: 'own-hour__l' }, label)));
  }
  return h('ol', { class: 'own-hours', role: 'img', 'aria-label': `Drinks ordered by hour. ${summary.join(', ')}` }, ...cols);
}

function renderSummary(s: NightStats) {
  const t = s.totals;
  const tile = (n: string | number, l: string) => h('li', { class: 'own-tile' }, h('span', { class: 'own-tile__n' }, String(n)), h('span', { class: 'own-tile__l' }, l));
  const exportNight = h('button', { class: 'btn q-btn-md', type: 'button', onclick: (() => void downloadNight(s.night)) as EventListener }, 'CSV for this night');
  summaryEl.replaceChildren(
    h('div', { class: 'own-section__head' },
      h('div', {},
        h('h3', { class: 'own-night-title' }, dateLabel(s.night.opened_at)),
        h('p', { class: 'muted' }, `${clock(s.night.opened_at)} to ${s.night.closed_at ? clock(s.night.closed_at) : 'still open'}`)),
      exportNight),
    h('ul', { class: 'own-tiles', 'aria-label': 'Totals' },
      tile(t.completed, 'Served'),
      tile(t.items, 'Drinks ordered'),
      tile(t.rounds, 'Rounds'),
      tile(s.night.tabs, 'Tabs'),
      tile(t.customs, 'Customs'),
      tile(t.declined, 'Declined'),
      tile(t.cancelled, 'Cancelled'),
      tile(duration(s.avg_make_seconds), 'Avg make time')),
    h('div', { class: 'own-cols' },
      h('section', {}, h('h4', { class: 'own-h3' }, 'Top drinks'), bars(s.top_drinks.map(d => ({ label: d.name, count: d.count })), 'Nothing served yet.')),
      h('section', {}, h('h4', { class: 'own-h3' }, 'Top tabs'), bars(s.top_tabs.map(d => ({ label: `${d.name} #${d.code}`, count: d.count })), 'Nothing served yet.')),
    ),
    h('section', {}, h('h4', { class: 'own-h3' }, 'By hour'), hourChart(s)),
  );
}

async function download(opts: { from?: string; to?: string; night?: string }, name = 'streeters-drinks') {
  if (busy.has('csv')) return;
  busy.add('csv');
  const btn = $<HTMLButtonElement>('[data-export-btn]')!;
  btn.disabled = true;
  try {
    const url = await exportCsv(opts);
    downloadObjectUrl(url, `${name}.csv`);
    toast('CSV downloaded.', 'success');
  } catch (err) {
    toast(err instanceof ApiError ? staffError(err) : 'Export failed. Check your connection and try again.', 'error');
  } finally {
    busy.delete('csv');
    btn.disabled = false;
  }
}

function downloadNight(n: NightSummary) {
  // Filter by the night itself: a night can run past midnight, and dates would also catch other nights that day.
  return download({ night: n.id }, `streeters-${isoDay(new Date(n.opened_at))}`);
}

/** A yyyy-mm-dd from a date input, as the UTC instant of the start (or last millisecond) of that local day. */
function localDayBound(day: string, end: boolean): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return undefined;
  const d = end ? new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999) : new Date(+m[1], +m[2] - 1, +m[3], 0, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

$<HTMLFormElement>('[data-export-form]')!.addEventListener('submit', e => {
  e.preventDefault();
  const from = $<HTMLInputElement>('#export-from')!.value || undefined;
  const to = $<HTMLInputElement>('#export-to')!.value || undefined;
  if (from && to && from > to) { toast('"From" is after "To".', 'error'); return; }
  void download(
    { from: from ? localDayBound(from, false) : undefined, to: to ? localDayBound(to, true) : undefined },
    `streeters-${from ?? 'start'}-to-${to ?? 'now'}`,
  );
});

// ---------------------------------------------------------------- tabs

const tabQ = $<HTMLInputElement>('[data-tab-q]')!;
let tabTimer: number | undefined;

async function loadTabs() {
  tabsCtl?.abort();
  tabsCtl = new AbortController();
  tabsEl.replaceChildren(h('li', {}, stateBlock('loading', 'Loading tabs...')));
  try {
    tabs = await listTabs(tabQ.value.trim().replace(/^#/, ''), tabsCtl.signal);
    renderTabs();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return;
    tabsEl.replaceChildren(h('li', {}, stateBlock('error', 'Could not load tabs', staffError(err), { label: 'Try again', onClick: () => void loadTabs() })));
  }
}

function renderTabs() {
  if (!tabs.length) {
    tabsEl.replaceChildren(h('li', {}, stateBlock('empty', tabQ.value.trim() ? 'No tabs match' : 'No tabs yet', 'Guests get a tab the first time they order.')));
    return;
  }
  tabsEl.replaceChildren(...tabs.map(t => {
    const dis = busy.has(t.id);
    const b = (label: string, cls: string, fn: () => void) => h('button', { class: `btn ${cls}`, type: 'button', disabled: dis, onclick: fn as EventListener }, label);
    return h('li', { class: `own-tabrow${t.banned ? ' is-banned' : ''}`, 'aria-busy': dis ? 'true' : null },
      h('div', {},
        h('p', { class: 'own-tabrow__name' }, t.name, ' ', h('span', { class: 'q-round__code' }, `#${t.code}`)),
        h('p', { class: 'own-tabrow__meta' },
          t.kiosk ? h('span', {}, 'Kiosk order') : null,
          h('span', {}, `${t.drinks_tonight} tonight`),
          h('span', {}, `since ${dateLabel(t.created_at)}`),
          h('span', {}, t.has_pin ? 'Has PIN' : 'No PIN'),
          t.banned ? h('span', { class: 'badge badge--danger' }, 'Banned') : null)),
      h('div', { class: 'own-tabrow__actions' },
        b('Rename', '', () => openRename(t)),
        b(t.banned ? 'Unban' : 'Ban', t.banned ? '' : 'btn--danger', () => void toggleBan(t)),
        b('Merge', '', () => openMerge(t)),
        b('Delete', 'btn--danger', () => void removeTab(t))));
  }));
}

tabQ.addEventListener('input', () => { clearTimeout(tabTimer); tabTimer = window.setTimeout(() => void loadTabs(), 300); });
$<HTMLFormElement>('[data-tab-search-form]')!.addEventListener('submit', e => { e.preventDefault(); clearTimeout(tabTimer); void loadTabs(); });

function replaceTab(t: Tab) {
  tabs = tabs.map(x => (x.id === t.id ? t : x));
  renderTabs();
}

async function withBusy(id: string, fn: () => Promise<void>) {
  if (busy.has(id)) return;
  busy.add(id);
  renderTabs();
  try { await fn(); } catch (err) { toast(staffError(err), 'error'); if (err instanceof ApiError && err.kind === 'not_found') void loadTabs(); } finally { busy.delete(id); renderTabs(); }
}

async function toggleBan(t: Tab) {
  if (!t.banned) {
    const ok = await confirmAction({ title: `Ban ${t.name} #${t.code}?`, body: 'They can still browse, but can\'t place rounds on this tab. Their open drinks are not touched. You can unban any time.', ok: 'Ban tab', danger: true });
    if (!ok) return;
  }
  await withBusy(t.id, async () => {
    replaceTab(await updateTab(t.id, { banned: !t.banned }));
    toast(t.banned ? `${t.name} is unbanned.` : `${t.name} is banned.`, 'success');
  });
}

async function removeTab(t: Tab) {
  const ok = await confirmAction({ title: `Delete ${t.name} #${t.code}?`, body: 'This deletes the tab with all its rounds, drink history, messages and devices. It cannot be undone. Stats for past nights will lose these drinks.', ok: 'Delete forever', danger: true });
  if (!ok) return;
  await withBusy(t.id, async () => {
    await deleteTab(t.id);
    tabs = tabs.filter(x => x.id !== t.id);
    toast(`${t.name} #${t.code} deleted.`, 'success');
  });
}

// rename
const renameDialog = $<HTMLDialogElement>('#rename-dialog')!;
const renameInput = $<HTMLInputElement>('#rename-name')!;
let renaming: Tab | null = null;
setupDialog(renameDialog);
function openRename(t: Tab) {
  renaming = t;
  renameInput.value = t.name;
  $('[data-rename-what]', renameDialog)!.textContent = `Tab #${t.code}. The guest sees the new name on their phone.`;
  openDialog(renameDialog, renameInput);
}
$<HTMLFormElement>('[data-rename-form]')!.addEventListener('submit', e => {
  e.preventDefault();
  const t = renaming;
  const name = renameInput.value.trim().slice(0, 40);
  if (!name) { renameInput.focus(); return; }
  renameDialog.close();
  if (!t || name === t.name) return;
  void withBusy(t.id, async () => { replaceTab(await updateTab(t.id, { name })); toast(`Renamed to ${name}.`, 'success'); });
});

// merge
const mergeDialog = $<HTMLDialogElement>('#merge-dialog')!;
const mergeQ = $<HTMLInputElement>('#merge-q')!;
const mergePick = $('[data-merge-pick]')!;
const mergeOk = $<HTMLButtonElement>('[data-merge-ok]')!;
const mergeNote = $('[data-merge-note]')!;
let mergeFrom: Tab | null = null;
let mergeInto: Tab | null = null;
let mergeCandidates: Tab[] = [];
let mergeTimer: number | undefined;
let mergeCtl: AbortController | null = null;
setupDialog(mergeDialog);

function renderMergePick() {
  const list = mergeCandidates.filter(t => t.id !== mergeFrom?.id);
  mergePick.replaceChildren(...(list.length ? list.map(t => h('li', {},
    h('button', {
      type: 'button', 'aria-pressed': mergeInto?.id === t.id ? 'true' : 'false',
      onclick: (() => { mergeInto = t; renderMergePick(); }) as EventListener,
    }, `${t.name} #${t.code}${t.banned ? ' (banned)' : ''}`))) : [h('li', { class: 'muted' }, 'No other tabs match.')]));
  mergeOk.disabled = !mergeInto;
  mergeNote.textContent = mergeInto && mergeFrom
    ? `${mergeFrom.name} #${mergeFrom.code} moves into ${mergeInto.name} #${mergeInto.code}: rounds, history and devices. #${mergeFrom.code} is then deleted.`
    : 'All rounds, history and devices move over. The old tab is deleted.';
}
async function searchMerge() {
  mergeCtl?.abort();
  mergeCtl = new AbortController();
  try {
    mergeCandidates = await listTabs(mergeQ.value.trim().replace(/^#/, ''), mergeCtl.signal);
    renderMergePick();
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') mergePick.replaceChildren(h('li', { class: 'muted' }, staffError(err)));
  }
}
mergeQ.addEventListener('input', () => { clearTimeout(mergeTimer); mergeTimer = window.setTimeout(() => void searchMerge(), 250); });
function openMerge(t: Tab) {
  mergeFrom = t;
  mergeInto = null;
  mergeQ.value = '';
  mergeCandidates = tabs;
  $('[data-merge-what]', mergeDialog)!.textContent = `Move everything from ${t.name} #${t.code} into another tab, for a guest who lost their phone or made two tabs.`;
  renderMergePick();
  openDialog(mergeDialog, mergeQ);
}
$<HTMLFormElement>('[data-merge-form]')!.addEventListener('submit', e => {
  e.preventDefault();
  const from = mergeFrom;
  const into = mergeInto;
  if (!from || !into) return;
  mergeDialog.close();
  void withBusy(from.id, async () => {
    const res = await mergeTab(from.id, into.id);
    tabs = tabs.filter(x => x.id !== from.id).map(x => (x.id === into.id ? res.tab : x));
    toast(`Merged #${from.code} into ${into.name} #${into.code}.`, 'success');
  });
});

// ---------------------------------------------------------------- boot

/** Guest names leave the page with the login, not just the screen. */
function clear() {
  for (const c of [statsCtl, tabsCtl, mergeCtl]) c?.abort();
  clearTimeout(tabTimer);
  clearTimeout(mergeTimer);
  nights = [];
  tabs = mergeCandidates = [];
  renaming = mergeFrom = mergeInto = null;
  renameDialog.close();
  mergeDialog.close();
  for (const i of [tabQ, renameInput, mergeQ]) i.value = '';
  for (const box of [nightsEl, summaryEl, tabsEl, mergePick, mergeNote, $('[data-rename-what]')!, $('[data-merge-what]')!]) box.replaceChildren();
}

function boot() {
  if (!renderGate()) return clear();
  void loadNights();
  void loadTabs();
}
onSessionChange(() => boot());
boot();
