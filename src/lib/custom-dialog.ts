// Custom request builder. Adds (or edits) a custom item in the cart.
import { $, $$ } from './dom';
import { openDialog, setupDialog } from './dialogs';
import { BASES, VIBES, type Base, type CustomSpec, type Vibe } from './pos-types';
import { emptyCustom } from './pos-api';

// Invisible / control characters the API strips from free text (InventoryAPI src/text.ts STRIP), so a line made only
// of them counts as empty here too.
const STRIP = /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/gu;
const hasText = (s: string) => s.normalize('NFC').replace(STRIP, ' ').trim().length > 0;

/** Same rule as the API (parseCustomSpec): a description, a base, a vibe, no alcohol or bartender's choice.
 * Strength or allergies alone are not enough - the server would reject the whole round. */
export const saidSomething = (c: CustomSpec) =>
  hasText(c.description) || c.bartenders_choice || !!c.base || c.vibes.length > 0 || c.no_alcohol;

let onDone: ((spec: CustomSpec) => void) | null = null;

function els() {
  const dialog = $<HTMLDialogElement>('#custom-dialog')!;
  const form = $<HTMLFormElement>('[data-custom-form]', dialog)!;
  return {
    dialog, form,
    avoid: $<HTMLInputElement>('#custom-avoid', dialog)!,
    desc: $<HTMLTextAreaElement>('#custom-desc', dialog)!,
    count: $<HTMLElement>('[data-custom-count]', dialog)!,
    noalc: $<HTMLInputElement>('[data-custom-noalc]', dialog)!,
    baseSet: $<HTMLFieldSetElement>('[data-custom-base]', dialog)!,
    strengthSet: $<HTMLFieldSetElement>('[data-custom-strength]', dialog)!,
    error: $<HTMLElement>('[data-error]', dialog)!,
    submit: $<HTMLButtonElement>('[data-submit]', dialog)!,
  };
}

function syncNoAlcohol() {
  const e = els();
  e.baseSet.disabled = e.noalc.checked;
  e.strengthSet.disabled = e.noalc.checked;
  e.baseSet.classList.toggle('is-off', e.noalc.checked);
  e.strengthSet.classList.toggle('is-off', e.noalc.checked);
}

function fill(spec: CustomSpec) {
  const e = els();
  e.form.reset();
  e.avoid.value = spec.avoid;
  e.desc.value = spec.description;
  e.noalc.checked = spec.no_alcohol;
  for (const r of $$<HTMLInputElement>('input[name="base"]', e.form)) r.checked = r.value === spec.base;
  for (const r of $$<HTMLInputElement>('input[name="strength"]', e.form)) r.checked = r.value === spec.strength;
  for (const c of $$<HTMLInputElement>('input[name="vibes"]', e.form)) c.checked = spec.vibes.includes(c.value as Vibe);
  e.count.textContent = `${e.desc.value.length} / 280`;
  e.error.textContent = '';
  syncNoAlcohol();
}

function read(bartendersChoice = false): CustomSpec {
  const e = els();
  const fd = new FormData(e.form);
  const noAlc = e.noalc.checked;
  const base = noAlc ? 'none' : ((fd.get('base') as string | null) ?? null);
  const strength = noAlc ? null : ((fd.get('strength') as string | null) ?? null);
  return {
    ...emptyCustom(),
    base: base && (BASES as readonly string[]).includes(base) ? (base as Base) : null,
    vibes: (fd.getAll('vibes') as string[]).filter((v): v is Vibe => (VIBES as readonly string[]).includes(v)),
    strength: strength === 'light' || strength === 'normal' || strength === 'strong' ? strength : null,
    avoid: e.avoid.value.trim().slice(0, 120),
    description: e.desc.value.trim().slice(0, 280),
    bartenders_choice: bartendersChoice,
    no_alcohol: noAlc,
  };
}

/** Opens the builder, optionally pre-filled (editing a cart item, or "request again" from history). */
export function openCustomDialog(opts: { spec?: CustomSpec; editing?: boolean; then: (spec: CustomSpec) => void }) {
  const e = els();
  onDone = opts.then;
  fill(opts.spec ?? emptyCustom());
  e.submit.textContent = opts.editing ? 'Save changes' : 'Add to my round';
  openDialog(e.dialog, e.avoid);
}

function finish(spec: CustomSpec) {
  const e = els();
  const fn = onDone;
  onDone = null;
  e.dialog.close('ok');
  fn?.(spec);
}

export function setupCustomDialog() {
  const e = els();
  setupDialog(e.dialog);
  e.noalc.addEventListener('change', syncNoAlcohol);
  e.desc.addEventListener('input', () => { e.count.textContent = `${e.desc.value.length} / 280`; });
  $('[data-custom-surprise]', e.dialog)!.addEventListener('click', () => {
    const spec = read(true);
    // One tap: keep allergies, the no-alcohol switch and anything already picked, and let the bartender decide.
    finish(spec);
  });
  e.form.addEventListener('submit', ev => {
    ev.preventDefault();
    const spec = read(false);
    if (!saidSomething(spec)) {
      e.error.textContent = 'Pick a spirit or a vibe, write a line, or tap Surprise me.';
      return;
    }
    finish(spec);
  });
}
