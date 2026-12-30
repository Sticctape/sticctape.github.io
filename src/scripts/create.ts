// /create/ and /find/: describe a drink, then either get a new riff (create) or 1-3 book cocktails unchanged (find).
import { ApiError, friendlyError } from '../lib/api';
import { creatorSpend, getCreation, myCreations, startCreation, type Creation, type Provider } from '../lib/creator-api';
import { drinkCard, foundCard } from '../lib/creator-ui';
import { $, h, stateBlock, timeAgo, toast } from '../lib/dom';
import { getTabKey } from '../lib/pos-api';
import { getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { openTabDialog } from '../lib/tab-dialog';

const gate = $('[data-cr-gate]')!;
const form = $<HTMLFormElement>('[data-cr-form]')!;
const brief = $<HTMLTextAreaElement>('#cr-brief')!;
const count = $('[data-cr-count]')!;
const shelf = $<HTMLInputElement>('[data-cr-shelf]')!;
const ownerBox = $('[data-cr-owner]')!;
const provider = $<HTMLSelectElement>('#cr-provider')!;
const errorEl = $('[data-cr-error]')!;
const submit = $<HTMLButtonElement>('[data-cr-submit]')!;
const run = $('[data-cr-run]')!;
const mineWrap = $('[data-cr-mine-wrap]')!;
const mine = $('[data-cr-mine]')!;

const KIND: 'create' | 'find' = form.dataset.crKind === 'find' ? 'find' : 'create';
const MINE = KIND === 'find' ? 'Your searches' : 'Your creations'; // the list's heading
const SUBMIT = KIND === 'find' ? 'Find it' : 'Create my drink';
const IDEAS = KIND === 'find' ? [
  'Something boozy but fruity',
  'A classic stirred whiskey drink, not a Manhattan',
  'Bright and sour with gin and egg white',
  'A tiki drink that is not too sweet',
] : [
  "Something sparkling with lime for a New Year's Eve toast",
  'A smoky, stirred rye drink for a cold night',
  'Low-ABV and bitter, good before dinner',
  'Tropical but not too sweet, with mezcal',
];
const POLL_MS = 2000;
const POLL_LIMIT_MS = 4 * 60_000;

let polling: { id: string; ctl: AbortController; started: number } | null = null;

const role = () => getSession()?.role ?? null;
const needsTab = () => role() === 'customer' && !getTabKey();

function renderGate() {
  const r = role();
  if (!r) {
    form.hidden = true;
    gate.replaceChildren(stateBlock('empty', KIND === 'find' ? 'Sign in to search the books' : 'Sign in to create a drink', 'Scan the card at the bar, or use the guest password.',
      { label: 'Sign in', onClick: () => openSignIn({ then: () => renderGate() }) }));
    return;
  }
  if (needsTab()) {
    form.hidden = true;
    gate.replaceChildren(stateBlock('empty', 'Start a tab first', `${MINE} are saved to your tab, so you can find them later.`,
      { label: 'Start a tab', onClick: () => openTabDialog({ then: () => renderGate(), lede: `Your tab keeps your drinks and ${MINE.toLowerCase()} together.` }) }));
    return;
  }
  gate.replaceChildren();
  form.hidden = false;
  ownerBox.hidden = r !== 'owner';
  if (r === 'owner') void loadProviders();
  void loadMine();
}

/** Owner model picker: only models the creator actually has keys for. */
async function loadProviders() {
  try {
    const s = await creatorSpend();
    const list = s.providers ?? [];
    const def = list.find(p => p.name === s.default_provider);
    provider.replaceChildren(
      h('option', { value: 'default' }, `Default${def ? ` (${def.label})` : ''}`),
      ...list.map(p => h('option', { value: p.name }, `${p.label}${p.paid ? ' - paid, capped' : ''}`)));
  } catch {
    /* keep the static list; the API refuses a model that isn't set up */
  }
}

function updateCount() { count.textContent = `${brief.value.length} / 400`; }
brief.addEventListener('input', updateCount);
$('[data-cr-ideas]')!.replaceChildren(...IDEAS.map(t => h('button', { type: 'button', onclick: (() => { brief.value = t; updateCount(); brief.focus(); }) as EventListener }, t)));

form.addEventListener('submit', async e => {
  e.preventDefault();
  errorEl.textContent = '';
  const text = brief.value.trim();
  if (text.length < 8) { errorEl.textContent = 'Tell us a bit more about the drink you want.'; brief.focus(); return; }
  submit.disabled = true;
  submit.textContent = 'Sending...';
  try {
    const r = await startCreation({ brief: text, kind: KIND, mode: shelf.checked ? 'shelf' : 'dream', provider: role() === 'owner' ? provider.value as Provider : undefined });
    if (r.note) toast(r.note);
    form.hidden = true;
    watch(r.id);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'tab_required') { renderGate(); return; }
    errorEl.textContent = friendlyError(err);
  } finally {
    submit.disabled = false;
    submit.textContent = SUBMIT;
  }
});

function runView(c: Creation | null, startedAt: number) {
  const secs = Math.round((Date.now() - startedAt) / 1000);
  // Steps are strings; tolerate {step} objects too so nothing ever renders as [object Object].
  const steps = (c?.progress ?? []).map(s => (typeof s === 'string' ? s : (s as { step?: unknown })?.step)).filter((s): s is string => typeof s === 'string' && !!s);
  const head = c?.status === 'queued' && c.queue_position && c.queue_position > 1
    ? `In line - ${c.queue_position - 1} ahead of you`
    : 'Working on it';
  return h('div', { class: 'cr-run' },
    h('div', { class: 'cr-row' },
      h('span', { class: 'cr-run__head', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('strong', {}, head)),
      h('span', { class: 'muted' }, `${secs}s`)),
    h('p', { class: 'cr-small' }, `Usually 30 to 90 seconds. You can leave this page; it will be under ${MINE}.`),
    steps.length ? h('ol', { class: 'cr-steps' }, ...steps.map(s => h('li', {}, s))) : null,
  );
}

function again() {
  return h('div', { class: 'cr-row' },
    h('button', { class: 'btn', type: 'button', onclick: (() => { run.replaceChildren(); form.hidden = false; brief.focus(); }) as EventListener }, 'Make another'),
  );
}

function watch(id: string) {
  polling?.ctl.abort();
  const p = { id, ctl: new AbortController(), started: Date.now() };
  polling = p;
  run.replaceChildren(runView(null, p.started));
  const tick = async () => {
    if (polling !== p) return;
    try {
      const c = await getCreation(id, p.ctl.signal);
      if (polling !== p) return;
      if (c.status === 'done' && c.found) {
        polling = null;
        run.replaceChildren(...result(c), again());
        void loadMine();
        return;
      }
      if (c.status === 'done' && c.drink) {
        polling = null;
        run.replaceChildren(drinkCard(c.drink, { extra: h('p', { class: 'cr-small' }, 'Sent to the owner for the gallery.') }), again());
        void loadMine();
        return;
      }
      if (c.status === 'failed') {
        polling = null;
        run.replaceChildren(stateBlock('error', 'That one did not come together', c.error ?? 'Try rewording it.'), again());
        return;
      }
      run.replaceChildren(runView(c, p.started));
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
    if (Date.now() - p.started > POLL_LIMIT_MS) {
      polling = null;
      run.replaceChildren(stateBlock('empty', 'Still working', `It is taking longer than usual. It will show up under ${MINE} when it is ready.`), again());
      return;
    }
    setTimeout(tick, POLL_MS);
  };
  setTimeout(tick, 1000);
}

function result(c: Creation): Node[] {
  const out: Node[] = [];
  if (c.note) out.push(h('div', { class: 'notice notice--warn' }, c.note));
  (c.found ?? []).forEach((d, i) => out.push(foundCard(d, i + 1)));
  return out;
}

async function loadMine() {
  try {
    const items = (await myCreations()).items.filter(c => (c.kind ?? 'create') === KIND);
    mineWrap.hidden = !items.length;
    mine.replaceChildren(...items.map(c => {
      const status = KIND === 'find' ? (c.status === 'done' ? `${c.found?.length ?? 0} found` : c.status === 'failed' ? 'Did not work' : 'Searching')
        : c.status === 'done' ? (c.review_status === 'approved' ? 'In the gallery' : c.review_status === 'rejected' ? 'Not picked' : 'Waiting for review')
        : c.status === 'failed' ? 'Did not work' : 'Working';
      const d = h('details', {},
        h('summary', {}, h('span', {}, KIND === 'find' ? c.brief : (c.drink?.name ?? c.brief)), h('span', {}, `${status} - ${timeAgo(c.created_at)}`)),
        h('div', { class: 'cr-mine__body' }, ...(c.found ? result(c) : c.drink ? [drinkCard(c.drink)] : [h('p', { class: 'muted' }, c.brief)])));
      if (c.status === 'queued' || c.status === 'working') d.addEventListener('toggle', () => { if (d.open && !polling) watch(c.id); }, { once: true });
      return d;
    }));
  } catch {
    mineWrap.hidden = true;
  }
}

onSessionChange(() => renderGate());
renderGate();
