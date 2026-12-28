// "Make it yours": the chips for changing a menu drink. Only shows what the drink offers.
import { openDialog, setupDialog } from './dialogs';
import { $, h } from './dom';
import { keepOffered, orNull, type DrinkOptions, type Offer } from './options';

let onDone: ((o: DrinkOptions | null) => void) | null = null;
let offer: Offer | null = null;

const dialog = () => $<HTMLDialogElement>('#options-dialog')!;

function group(name: string, legend: string, picked: string, choices: [value: string, label: string][]) {
  return h('fieldset', { class: 'chip-group' }, h('legend', {}, legend),
    h('div', { class: 'chip-row' }, ...choices.map(([value, label]) => {
      const input: HTMLInputElement = h('input', { type: 'radio', name, value });
      input.checked = value === picked;
      return h('label', { class: 'chip-input' }, input, h('span', {}, label));
    })));
}

export function openOptionsDialog(d: { name: string; offer: Offer; chosen?: DrinkOptions | null; editing?: boolean; submit?: string; then: (o: DrinkOptions | null) => void }) {
  const el = dialog();
  const now = keepOffered(d.chosen ?? null, d.offer);
  onDone = d.then;
  offer = d.offer;
  $('[data-options-title]', el)!.textContent = d.name;
  $('[data-options-groups]', el)!.replaceChildren(...[
    d.offer.less_sweet ? group('sweet', 'Sweetness', now?.sweet ?? '', [['', 'As made'], ['less', 'Less sweet']]) : null,
    d.offer.lighter || d.offer.stronger ? group('strength', 'Strength', now?.strength ?? '', [
      ...(d.offer.lighter ? [['lighter', 'Lighter'] as [string, string]] : []),
      ['', 'As made'],
      ...(d.offer.stronger ? [['stronger', 'Stronger'] as [string, string]] : []),
    ]) : null,
    d.offer.base ? group('base', `Swap the ${d.offer.base}`, now?.base?.name ?? '', [['', 'Keep it'], ...d.offer.swaps.map((s): [string, string] => [s, s])]) : null,
  ].filter(x => x !== null));
  $('[data-options-submit]', el)!.textContent = d.editing ? 'Save changes' : d.submit ?? 'Add to my round';
  openDialog(el, $<HTMLInputElement>('[data-options-groups] input:checked', el));
}

export function setupOptionsDialog() {
  const el = dialog();
  setupDialog(el);
  $<HTMLFormElement>('[data-options-form]', el)!.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const base = String(fd.get('base') ?? '');
    const picked = keepOffered(orNull({
      sweet: fd.get('sweet') === 'less' ? 'less' : null,
      strength: (String(fd.get('strength') ?? '') || null) as DrinkOptions['strength'],
      base: base ? { name: base, from: '' } : null,
    }), offer);
    const fn = onDone;
    onDone = null;
    el.close('ok');
    fn?.(picked);
  });
}
