// Small render helpers shared by the cart, My tab and the receipt.
import { h } from './dom';
import { STATUS_LABEL, type CustomSpec, type Item, type ItemStatus } from './pos-types';

export const BASE_LABEL: Record<string, string> = {
  gin: 'Gin', whiskey: 'Whiskey', rum: 'Rum', tequila: 'Tequila', mezcal: 'Mezcal', vodka: 'Vodka', brandy: 'Brandy',
  surprise: 'Any spirit', none: 'No alcohol',
};
export const VIBE_LABEL: Record<string, string> = {
  citrusy: 'Citrusy', boozy: 'Boozy and stirred', sweet: 'Sweet', bitter: 'Bitter', tiki: 'Tiki', smoky: 'Smoky', herbal: 'Herbal',
  fizzy: 'Fizzy', creamy: 'Creamy', fruity: 'Fruity', spicy: 'Spicy',
};
export const STRENGTH_LABEL: Record<string, string> = { light: 'Light', normal: 'Regular strength', strong: 'Strong' };

export const tabCode = (code: string) => `#${code}`;

/** One line describing a custom request, e.g. "Mezcal - smoky, citrusy - strong". */
export function customSummary(c: CustomSpec) {
  if (c.bartenders_choice && !c.base && !c.vibes.length && !c.strength && !c.description) {
    return c.no_alcohol ? 'Bartender\'s choice, no alcohol' : 'Bartender\'s choice';
  }
  const parts: string[] = [];
  if (c.no_alcohol) parts.push('No alcohol');
  else if (c.base) parts.push(BASE_LABEL[c.base] ?? c.base);
  if (c.vibes.length) parts.push(c.vibes.map(v => (VIBE_LABEL[v] ?? v).toLowerCase()).join(', '));
  if (c.strength && !c.no_alcohol) parts.push((STRENGTH_LABEL[c.strength] ?? c.strength).toLowerCase());
  if (c.bartenders_choice) parts.push('bartender\'s choice');
  return parts.join(' - ') || 'Custom request';
}

/** The name a guest should see: what the bartender made, else the menu name / "Custom request". */
export const itemName = (i: Item) => i.made_name || i.cocktail_name || 'Custom request';

export function statusPill(s: ItemStatus) {
  return h('span', { class: `status status--${s.replace('_', '-')}` }, STATUS_LABEL[s]);
}

const STEPS: { key: ItemStatus; label: string }[] = [
  { key: 'received', label: 'Received' },
  { key: 'making', label: 'In the works' },
  { key: 'ready', label: 'Ready' },
];
const STEP_INDEX: Partial<Record<ItemStatus, number>> = { received: 0, needs_reply: 0, making: 1, ready: 2, completed: 3 };

/** Received -> In the works -> Ready, with the current step marked for screen readers too. */
export function stepper(i: Item) {
  const at = STEP_INDEX[i.status] ?? -1;
  return h('ol', { class: `steps-bar${i.status === 'ready' ? ' is-ready' : ''}${i.status === 'needs_reply' ? ' is-question' : ''}`, 'aria-label': 'Progress' },
    ...STEPS.map((s, n) => h('li', {
      class: n < at ? 'is-done' : n === at ? 'is-current' : '',
      'aria-current': n === at ? 'step' : null,
    }, h('span', { class: 'steps-bar__dot', 'aria-hidden': 'true' }), h('span', { class: 'steps-bar__label' }, s.label))));
}

/** "$24.00", and "-$24.00" (not "$-24.00") for a discount or refund line. */
export function money(n: number) {
  const cents = Math.round(n * 100);
  return `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

export function nightLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'A night at the bar';
  // A bar night that opened after midnight still belongs to the evening before.
  if (d.getHours() < 6) d.setHours(d.getHours() - 6);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function clockTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
