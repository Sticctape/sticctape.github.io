// "Make a batch" on the cocktail page. Only for roles that see specs: without amounts there is nothing to scale.
import { MAX_SERVINGS, canBatch, clampServings, formatMl, formatOz, planBatch, type BatchLine, type BatchPlan } from './batch';
import { h } from './dom';
import type { Cocktail } from './types';

const DEFAULT_SERVINGS = 8;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (n: number) => String(Number(n.toFixed(2)));

function countText(c: NonNullable<BatchLine['count']>) {
  return `${num(c.amount)}${c.units ? ` ${c.units}` : ''}`;
}

function lineRow(l: BatchLine) {
  const main = l.ml != null ? formatOz(l.ml) : l.count ? countText(l.count) : 'As needed';
  const sub = [l.ml != null ? formatMl(l.ml) : null, l.ml != null && l.count ? countText(l.count) : null].filter(Boolean).join(', ');
  const hint = l.bottles ? `Need ${plural(l.bottles, 'bottle')}` : l.fruit ? `About ${l.fruit.count} ${l.fruit.name}` : null;
  return h('li', {},
    h('span', { class: 'batch__amt' }, main, sub ? h('small', {}, sub) : null),
    h('span', { class: 'batch__name' }, l.name,
      l.optional ? h('span', { class: 'muted' }, ' (optional)') : null,
      l.note ? h('span', { class: 'spec__note' }, ` - ${l.note}`) : null),
    hint ? h('span', { class: 'batch__hint' }, hint) : null);
}

function group(title: string, rows: HTMLElement[]) {
  return rows.length ? h('div', { class: 'batch__group' }, h('h3', {}, title), h('ul', { class: 'batch__list' }, ...rows)) : null;
}

function waterNote(p: BatchPlan, method: string | null | undefined) {
  switch (p.water.reason) {
    case 'on': return `${p.water.pct}% water stands in for the ice${method ? ` (${method.toLowerCase()})` : ''}. Chill the batch and pour it straight, no shaking or stirring.`;
    case 'off': return 'No water added. Shake or stir each drink over ice as usual.';
    case 'egg': return 'No water added, because each drink still gets shaken with its egg.';
    case 'unknown': return 'No water added: Bar Assistant has no dilution set for this drink\'s method. Shake or stir each drink over ice as usual.';
    case 'none': return 'This one needs no added water.';
  }
}

function results(p: BatchPlan, method: string | null | undefined) {
  const stage = (s: BatchLine['stage']) => p.lines.filter(l => l.stage === s).map(lineRow);
  const water = p.water.ml > 0
    ? [h('li', {}, h('span', { class: 'batch__amt' }, formatOz(p.water.ml), h('small', {}, formatMl(p.water.ml))), h('span', { class: 'batch__name' }, 'Water'))]
    : [];
  const parts: (HTMLElement | null)[] = [
    h('dl', { class: 'facts facts--inline batch__totals' },
      h('div', {}, h('dt', {}, 'Batch'), h('dd', {}, `${formatOz(p.batchMl)} (${formatMl(p.batchMl)})`)),
      h('div', {}, h('dt', {}, 'Pour per drink'), h('dd', {}, `${formatOz(p.pourMl)} (${formatMl(p.pourMl)})`)),
      h('div', {}, h('dt', {}, 'To store it'), h('dd', {}, `${p.storeBottles} x 750 ml`))),
    p.warnings.length ? h('ul', { class: 'batch__warn' }, ...p.warnings.map(w => h('li', {}, w.text))) : null,
    group('Bottle ahead', [...stage('ahead'), ...water]),
    group('Add the day you serve', stage('same-day')),
    group('At the glass', stage('glass')),
    h('p', { class: 'batch__foot' }, waterNote(p, method), ' Bottles are 750 ml.'),
  ];
  return parts.filter(n => n != null);
}

/** The batch section for a cocktail, or null when its spec has no volumes to scale. */
export function batchSection(c: Cocktail): HTMLElement | null {
  if (!canBatch(c)) return null;
  let servings = DEFAULT_SERVINGS;
  const first = planBatch(c, { servings, water: true });
  const canWater = first.water.reason === 'on';

  const out = h('div', { class: 'batch__out' });
  const live = h('p', { class: 'visually-hidden', role: 'status' });
  const input = h('input', {
    id: 'batch-servings', type: 'number', inputmode: 'numeric', min: 1, max: MAX_SERVINGS, step: 1, value: servings, autocomplete: 'off',
  });
  const less = h('button', { type: 'button', 'aria-label': 'One drink fewer', onclick: (() => set(servings - 1)) as EventListener }, '-');
  const more = h('button', { type: 'button', 'aria-label': 'One drink more', onclick: (() => set(servings + 1)) as EventListener }, '+');
  const water = h('input', { type: 'checkbox', checked: canWater, onchange: (() => update()) as EventListener });

  function update() {
    const p = planBatch(c, { servings, water: water.checked });
    less.disabled = servings <= 1;
    more.disabled = servings >= MAX_SERVINGS;
    out.replaceChildren(...results(p, c.method));
    live.textContent = `${plural(servings, 'drink')}: ${formatOz(p.batchMl)} batch, ${formatOz(p.pourMl)} per drink.`;
  }
  function set(n: number) {
    servings = clampServings(n);
    input.value = String(servings);
    input.removeAttribute('aria-invalid');
    update();
  }
  // While typing, keep the last good result until the box holds a usable number; tidy up on leaving it.
  input.addEventListener('input', () => {
    const n = input.valueAsNumber;
    const ok = Number.isInteger(n) && n >= 1 && n <= MAX_SERVINGS;
    if (ok) {
      servings = n;
      input.removeAttribute('aria-invalid');
      update();
    } else {
      input.setAttribute('aria-invalid', 'true');
    }
  });
  input.addEventListener('change', () => set(Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : servings));

  update();
  return h('details', { class: 'batch detail__section' },
    h('summary', { class: 'batch__summary' },
      h('span', { class: 'batch__title' }, 'Make a batch'),
      h('span', { class: 'muted' }, 'Scale it up for a party')),
    h('div', { class: 'batch__controls' },
      h('div', { class: 'field' },
        h('label', { for: 'batch-servings' }, 'Drinks'),
        h('div', { class: 'stepper batch__stepper' }, less, input, more)),
      canWater ? h('label', { class: 'switch' }, water, h('span', {}, 'Add the water now, so it pours ready to drink')) : null),
    live, out);
}
