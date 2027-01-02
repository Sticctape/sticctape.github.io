// Fake thermal-printer receipt for the guest's tab (per night or all time). Nothing to pay.
import { ApiError, friendlyError } from '../lib/api';
import { $, h, stateBlock } from '../lib/dom';
import { getReceipt, getTabKey, myRounds } from '../lib/pos-api';
import { nightLabel, tabCode } from '../lib/pos-ui';
import type { Receipt } from '../lib/pos-types';
import { type ReceiptPaper, receiptPaper, shareReceipt } from '../lib/receipt-ui';
import { canOrder, getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { tabMissing } from '../lib/tab';
import { openTabDialog } from '../lib/tab-dialog';

const host = $('[data-receipt]')!;
const controls = $('[data-receipt-controls]')!;
const select = $<HTMLSelectElement>('[data-receipt-night]')!;
const params = new URLSearchParams(location.search);
let night = (params.get('night') || 'all').slice(0, 40);
let current: Receipt | null = null;

const paper = (r: Receipt): ReceiptPaper => ({
  head: [r.night ? `Night of ${nightLabel(r.night.opened_at)}` : 'All-time tab', `Tab ${tabCode(r.tab.code)} - ${r.tab.name}`],
  rows: r.lines.map(l => ({ qty: l.qty, name: l.name, note: l.for_name && `for ${l.for_name}`, amount: l.qty * l.price })),
  empty: 'No drinks yet. The night is young.',
  sums: r,
  code: `${r.tab.code}-${r.lines.reduce((a, l) => a + l.qty, 0)}`,
});

function render(r: Receipt) {
  current = r;
  host.replaceChildren(receiptPaper(paper(r)));
  document.title = `Receipt ${tabCode(r.tab.code)} | Streeters`;
}

async function load() {
  if (!canOrder(getSession()?.role)) {
    controls.hidden = true;
    return host.replaceChildren(stateBlock('empty', 'Sign in to see your receipt', 'Scan the card at the bar, or use the guest password.', { label: 'Sign in', onClick: () => openSignIn({ then: () => void load() }) }));
  }
  if (!getTabKey()) {
    controls.hidden = true;
    return host.replaceChildren(stateBlock('empty', 'No tab on this phone', 'Open your tab here with its code and PIN to see the receipt.', { label: 'Open my tab', onClick: () => openTabDialog({ mode: 'recover', then: () => void load() }) }));
  }
  host.replaceChildren(stateBlock('loading', 'Printing...'));
  try {
    const [r, mine] = await Promise.all([getReceipt(night), myRounds().catch(() => null)]);
    // Night picker: all time plus every night on the tab.
    const nights = mine?.history ?? [];
    select.replaceChildren(h('option', { value: 'all' }, 'All time'), ...nights.map(n => h('option', { value: n.night_id }, nightLabel(n.opened_at))));
    if (r.night && !nights.some(n => n.night_id === r.night!.id)) select.append(h('option', { value: r.night.id }, nightLabel(r.night.opened_at)));
    select.value = night;
    controls.hidden = false;
    render(r);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'tab_required') {
      tabMissing();
      return load();
    }
    if (err instanceof ApiError && err.kind === 'not_found' && night !== 'all') {
      night = 'all';
      history.replaceState(null, '', '?night=all');
      return load();
    }
    host.replaceChildren(stateBlock('error', 'Could not print your receipt', friendlyError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

select.addEventListener('change', () => {
  night = select.value;
  history.replaceState(null, '', `?night=${encodeURIComponent(night)}`);
  void load();
});
$('[data-receipt-print]')!.addEventListener('click', () => window.print());
$('[data-receipt-share]')!.addEventListener('click', () => { if (current) void shareReceipt('My Streeters tab', paper(current)); });
onSessionChange(() => void load());
void load();
