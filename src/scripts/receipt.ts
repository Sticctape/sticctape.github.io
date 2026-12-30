// Fake thermal-printer receipt for the guest's tab (per night or all time). Nothing to pay.
import { ApiError, friendlyError } from '../lib/api';
import { $, h, stateBlock, toast } from '../lib/dom';
import { getReceipt, getTabKey, myRounds } from '../lib/pos-api';
import { money, nightLabel, tabCode } from '../lib/pos-ui';
import type { Receipt } from '../lib/pos-types';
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

const W = 32; // characters per line on a 58 mm printer

function pad(left: string, right: string) {
  const space = Math.max(1, W - left.length - right.length);
  return left.length + right.length + 1 > W ? `${left}\n${' '.repeat(Math.max(1, W - right.length))}${right}` : `${left}${' '.repeat(space)}${right}`;
}

function receiptText(r: Receipt) {
  const rows = [
    'STREETERS',
    r.night ? nightLabel(r.night.opened_at) : 'ALL-TIME TAB',
    `${r.tab.name} ${tabCode(r.tab.code)}`,
    '-'.repeat(W),
    ...r.lines.map(l => pad(`${l.qty} x ${l.name}${l.for_name ? ` (for ${l.for_name})` : ''}`, money(l.qty * l.price))),
    '-'.repeat(W),
    pad('Subtotal', money(r.subtotal)),
    pad(r.tax_label, money(r.tax)),
    pad(r.tip_label, money(r.tip)),
    pad('TOTAL', money(r.total)),
    '',
    ...r.footer,
  ];
  return rows.join('\n');
}

function render(r: Receipt) {
  current = r;
  const lines = r.lines.reduce((a, l) => a + l.qty, 0);
  const discount = r.subtotal + r.tax + r.tip - r.total;
  const issued = new Date();
  const paper = h('article', { class: 'receipt', 'aria-label': 'Receipt' },
    h('header', { class: 'receipt__head' },
      h('p', { class: 'receipt__brand' }, 'Streeters'),
      h('p', {}, 'A small home bar with a big back bar'),
      h('p', {}, r.night ? `Night of ${nightLabel(r.night.opened_at)}` : 'All-time tab'),
      h('p', {}, `Tab ${tabCode(r.tab.code)} - ${r.tab.name}`),
      h('p', {}, `Printed ${issued.toLocaleDateString()} ${issued.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`)),
    h('hr', { class: 'receipt__rule' }),
    lines
      ? h('ul', { class: 'receipt__lines' }, ...r.lines.map(l => h('li', {},
        h('span', { class: 'receipt__qty' }, `${l.qty} x`),
        h('span', { class: 'receipt__name' }, l.name, l.for_name ? h('span', { class: 'receipt__for' }, `for ${l.for_name}`) : null),
        h('span', { class: 'receipt__amt' }, money(l.qty * l.price)))))
      : h('p', { class: 'receipt__empty' }, 'No drinks yet. The night is young.'),
    h('hr', { class: 'receipt__rule' }),
    h('dl', { class: 'receipt__totals' },
      h('div', {}, h('dt', {}, 'Subtotal'), h('dd', {}, money(r.subtotal))),
      h('div', {}, h('dt', {}, r.tax_label), h('dd', {}, money(r.tax))),
      h('div', {}, h('dt', {}, r.tip_label), h('dd', {}, money(r.tip))),
      discount > 0 ? h('div', {}, h('dt', {}, 'Friendship discount'), h('dd', {}, `-${money(discount)}`)) : null,
      h('div', { class: 'receipt__total' }, h('dt', {}, 'Total'), h('dd', {}, money(r.total)))),
    h('hr', { class: 'receipt__rule' }),
    h('div', { class: 'receipt__foot' }, ...r.footer.map((f, i) => h('p', { class: i === 0 ? 'receipt__due' : '' }, f))),
    h('div', { class: 'receipt__barcode', 'aria-hidden': 'true' }),
    h('p', { class: 'receipt__code' }, `${r.tab.code}-${lines}`),
  );
  host.replaceChildren(paper);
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
$('[data-receipt-share]')!.addEventListener('click', async () => {
  if (!current) return;
  const text = receiptText(current);
  try {
    if (navigator.share) await navigator.share({ title: 'My Streeters tab', text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Receipt copied. Paste it anywhere.', 'success');
    }
  } catch { /* share sheet dismissed */ }
});
onSessionChange(() => void load());
void load();
