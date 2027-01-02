// The whole party on one receipt, for the owner: every drink of a night, who had how many, and what it cost to pour. Nothing to pay.
import { ApiError, friendlyError } from '../lib/api';
import { $, h, stateBlock } from '../lib/dom';
import { partyReceipt } from '../lib/pos-api';
import { clockTime, money, nightLabel } from '../lib/pos-ui';
import type { PartyReceipt } from '../lib/pos-types';
import { type ReceiptPaper, receiptPaper, shareReceipt } from '../lib/receipt-ui';
import { getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';

const host = $('[data-receipt]')!;
const controls = $('[data-receipt-controls]')!;
const note = $('[data-receipt-note]')!;
const showGuests = $<HTMLInputElement>('[data-show-guests]')!;
const showCost = $<HTMLInputElement>('[data-show-cost]')!;
const night = (new URLSearchParams(location.search).get('night') ?? '').slice(0, 40);
let current: PartyReceipt | null = null;
let ctl: AbortController | null = null;

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

function paper(r: PartyReceipt): ReceiptPaper {
  const served = r.lines.reduce((a, l) => a + l.qty, 0);
  const known = served - r.cost.unknown;
  const extra: ReceiptPaper['extra'] = [];
  if (showGuests.checked && r.tabs.length) extra.push({ title: 'The guests', rows: r.tabs.map(t => ({ qty: t.qty, name: t.name, amount: t.total })) });
  if (showCost.checked && known) {
    extra.push({ title: 'On the house', sums: [
      [`Poured, ${plural(known, 'drink')}`, money(r.cost.total)],
      ['Average drink', money(r.cost.total / known)],
      ...(r.cost.unknown ? [['Not counted', plural(r.cost.unknown, 'drink')] as [string, string]] : []),
    ] });
  }
  return {
    head: ['The whole party', `Night of ${nightLabel(r.night.opened_at)}`, r.night.closed_at ? `${clockTime(r.night.opened_at)} to ${clockTime(r.night.closed_at)}` : `Since ${clockTime(r.night.opened_at)}, still open`],
    rows: r.lines.map(l => ({ qty: l.qty, name: l.name, note: showCost.checked && l.cost !== null ? `${money(l.cost)} to pour` : null, amount: l.qty * l.price })),
    empty: 'Nothing served yet. The night is young.',
    sums: r,
    extra,
    code: `PARTY-${served}`,
  };
}

/** Where the prices come from. Not on the paper. */
function explain(r: PartyReceipt) {
  const bottles = (label: string, names: string[]) => (names.length ? h('p', {}, h('strong', {}, `${label}: `), `${names.join(', ')}.`) : null);
  note.replaceChildren(
    h('h2', {}, 'Where the prices come from'),
    h('p', {}, 'A drink is about five times what its pour costs, like at a bar. Customs are always $18, a price on the menu in Bar Assistant wins, and a drink without a recipe gets a made-up one. Guests see the same prices on their own receipt, never the pour.'),
    ...[
      bottles('What you paid', r.cost.paid),
      bottles('Price in Bar Assistant', r.cost.listed),
      bottles('Guessed, no price yet', r.cost.guessed),
      r.cost.guessed.length ? h('p', {}, 'Put what you paid on ', h('a', { href: '/bottles/' }, 'Bottles'), ', or a price on the ingredient in Bar Assistant, and the guess goes away.') : null,
    ].filter(x => x !== null));
}

function render() {
  if (!current) return;
  host.replaceChildren(receiptPaper(paper(current)));
  explain(current);
  controls.hidden = note.hidden = false;
}

function instead(block: HTMLElement) {
  current = null;
  controls.hidden = note.hidden = true;
  host.replaceChildren(block);
}

async function load() {
  ctl?.abort();
  const mine = ctl = new AbortController();
  if (getSession()?.role !== 'owner') {
    return instead(stateBlock('empty', 'Owner only', 'Sign in with the owner password to see the party receipt.', { label: 'Sign in', onClick: () => openSignIn() }));
  }
  const toStats = { label: 'Pick a night', onClick: () => location.assign('/stats/') };
  if (!night) return instead(stateBlock('empty', 'Which night?', 'Open a night in the stats and choose Party receipt.', toStats));
  instead(stateBlock('loading', 'Printing...'));
  try {
    const r = await partyReceipt(night, mine.signal);
    if (mine.signal.aborted) return;
    current = r;
    document.title = `Party receipt, ${nightLabel(r.night.opened_at)} | Streeters`;
    render();
  } catch (err) {
    if (mine.signal.aborted) return;
    instead(err instanceof ApiError && err.kind === 'not_found'
      ? stateBlock('empty', 'That night is gone', 'It was deleted from the stats.', toStats)
      : stateBlock('error', 'Could not print the receipt', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

for (const box of [showGuests, showCost]) box.addEventListener('change', render);
$('[data-receipt-print]')!.addEventListener('click', () => window.print());
$('[data-receipt-share]')!.addEventListener('click', () => { if (current) void shareReceipt('The Streeters party receipt', paper(current)); });
onSessionChange(() => void load());
void load();
