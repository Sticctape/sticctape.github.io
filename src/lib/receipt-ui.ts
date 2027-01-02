// The thermal-printer receipt: one guest's (/tab/receipt/) and the whole party's (/stats/receipt/). On the page, and as text to share.
import { h, toast } from './dom';
import { money } from './pos-ui';
import type { ReceiptSums } from './pos-types';

export interface ReceiptRow { qty: number; name: string; note?: string | null; amount: number }
export interface ReceiptPaper {
  head: string[];
  rows: ReceiptRow[];
  empty: string; // shown when there are no rows
  sums: ReceiptSums;
  /** Blocks between the total and the footer. `sums` are set like the totals. */
  extra?: { title: string; rows?: ReceiptRow[]; sums?: [string, string][] }[];
  code: string;  // under the barcode
}

const W = 32; // characters per line on a 58 mm printer

function pad(left: string, right: string) {
  const space = Math.max(1, W - left.length - right.length);
  return left.length + right.length + 1 > W ? `${left}\n${' '.repeat(Math.max(1, W - right.length))}${right}` : `${left}${' '.repeat(space)}${right}`;
}

const totals = (r: ReceiptSums): [string, string][] => [['Subtotal', money(r.subtotal)], [r.tax_label, money(r.tax)], [r.tip_label, money(r.tip)]];

export function receiptText(p: ReceiptPaper) {
  const rule = '-'.repeat(W);
  const row = (l: ReceiptRow) => pad(`${l.qty} x ${l.name}${l.note ? ` (${l.note})` : ''}`, money(l.amount));
  return [
    'STREETERS',
    ...p.head,
    rule,
    ...(p.rows.length ? p.rows.map(row) : [p.empty]),
    rule,
    ...totals(p.sums).map(([l, r]) => pad(l, r)),
    pad('TOTAL', money(p.sums.total)),
    ...(p.extra ?? []).flatMap(x => [rule, x.title.toUpperCase(), ...(x.rows ?? []).map(row), ...(x.sums ?? []).map(([l, r]) => pad(l, r))]),
    '',
    ...p.sums.footer,
  ].join('\n');
}

export function receiptPaper(p: ReceiptPaper) {
  const issued = new Date();
  const list = (rows: ReceiptRow[]) => h('ul', { class: 'receipt__lines' }, ...rows.map(l => h('li', {},
    h('span', { class: 'receipt__qty' }, `${l.qty} x`),
    h('span', { class: 'receipt__name' }, l.name, l.note ? h('span', { class: 'receipt__for' }, l.note) : null),
    h('span', { class: 'receipt__amt' }, money(l.amount)))));
  const pairs = (rows: [string, string][]) => rows.map(([l, r]) => h('div', {}, h('dt', {}, l), h('dd', {}, r)));
  const rule = () => h('hr', { class: 'receipt__rule' });
  return h('article', { class: 'receipt', 'aria-label': 'Receipt' },
    h('header', { class: 'receipt__head' },
      h('p', { class: 'receipt__brand' }, 'Streeters'),
      h('p', {}, 'A small home bar with a big back bar'),
      ...p.head.map(line => h('p', {}, line)),
      h('p', {}, `Printed ${issued.toLocaleDateString()} ${issued.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`)),
    rule(),
    p.rows.length ? list(p.rows) : h('p', { class: 'receipt__empty' }, p.empty),
    rule(),
    h('dl', { class: 'receipt__totals' }, ...pairs(totals(p.sums)),
      h('div', { class: 'receipt__total' }, h('dt', {}, 'Total'), h('dd', {}, money(p.sums.total)))),
    ...(p.extra ?? []).flatMap(x => [rule(), h('section', { class: 'receipt__extra' },
      h('h2', {}, x.title),
      x.rows ? list(x.rows) : null,
      x.sums ? h('dl', { class: 'receipt__totals' }, ...pairs(x.sums)) : null)]),
    rule(),
    h('div', { class: 'receipt__foot' }, ...p.sums.footer.map((f, i) => h('p', { class: i === 0 ? 'receipt__due' : '' }, f))),
    h('div', { class: 'receipt__barcode', 'aria-hidden': 'true' }),
    h('p', { class: 'receipt__code' }, p.code));
}

export async function shareReceipt(title: string, p: ReceiptPaper) {
  const text = receiptText(p);
  try {
    if (navigator.share) await navigator.share({ title, text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Receipt copied. Paste it anywhere.', 'success');
    }
  } catch { /* share sheet dismissed */ }
}
