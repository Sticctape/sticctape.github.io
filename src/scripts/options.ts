// /options/ (owner): which drinks on tonight's menu guests may change, and which bottles they may swap in.
import { cocktailUrl } from '../lib/cards';
import { $, $$, drinkImage, h, stateBlock, toast } from '../lib/dom';
import type { Offer } from '../lib/options';
import { ALL_DRINKS, getOptions, switchBottle, switchOptions, type OptionsDrink, type OptionsPage, type SwapBottle } from '../lib/options-api';
import { staffError } from '../lib/queue-ui';
import { getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';

const host = $('[data-options-page]')!;
let page: OptionsPage | null = null;

async function load() {
  if (getSession()?.role !== 'owner') {
    host.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (!page) host.replaceChildren(stateBlock('loading', 'Loading...'));
  try {
    page = await getOptions();
    render();
  } catch (err) {
    host.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

/** A switch that saves right away and goes back when that fails. */
function toggle(label: string, on: boolean, save: (on: boolean) => Promise<unknown>, done: (on: boolean) => void, hideLabel = false) {
  const box: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', 'aria-label': hideLabel ? label : null });
  box.checked = on;
  box.addEventListener('change', async () => {
    const next = box.checked;
    box.disabled = true;
    try {
      await save(next);
      done(next);
    } catch (err) {
      box.checked = !next;
      toast(staffError(err), 'error');
    } finally {
      box.disabled = false;
      box.focus();
    }
  });
  return h('label', { class: 'switch' }, box, hideLabel ? null : h('span', {}, label));
}

function offerText(o: Offer | null) {
  if (!o) return 'Nothing to change on this one.';
  const parts = [o.less_sweet ? 'less sweet' : '', o.lighter ? 'lighter' : '', o.stronger ? 'stronger' : ''].filter(Boolean).join(', ');
  const text = [parts, o.base ? `swap ${o.base} for ${o.swaps.join(', ')}` : ''].filter(Boolean).join('; ');
  return text[0]!.toUpperCase() + text.slice(1);
}

function row(d: OptionsDrink) {
  return h('li', { class: 'pm-pick__row', 'data-drink': d.id },
    h('div', { class: 'pm-drink__pic' }, drinkImage(d.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' }, h('a', { href: cocktailUrl(d.slug) }, d.name)),
      h('p', { class: 'pm-pick__ing' }, offerText(d.offer))),
    d.offer ? toggle(`Guests can change ${d.name}`, d.on, on => switchOptions(d.id, on), on => { d.on = on; }, true) : null);
}

const drinkLists = (p: OptionsPage) => p.categories.map(c =>
  h('section', {}, h('h2', {}, c.name), h('ul', { class: 'pm-pick' }, ...c.items.map(row))));

function bottleSwitch(b: SwapBottle, changed: () => void) {
  const label = toggle(b.name, b.on, on => switchBottle(b.id, on), on => { b.on = on; changed(); });
  label.dataset.bottle = b.id;
  return label;
}

function bottleList(bottles: SwapBottle[], changed: () => void) {
  const kinds = [...new Set(bottles.map(b => b.kind))];
  return h('section', { class: 'opt-bottles' },
    h('h2', {}, 'Bottles to swap in'),
    h('p', { class: 'hint' }, 'The spirits you have in stock. Switch off the ones you would rather keep back. A drink shows up to two of each kind and ten in all, so a bottle can be on and still not show.'),
    ...kinds.map(kind => h('div', { class: 'opt-kind', role: 'group', 'aria-label': kind },
      h('h3', {}, kind),
      ...bottles.filter(b => b.kind === kind).map(b => bottleSwitch(b, changed)))));
}

function render() {
  const p = page!;
  const drinks = h('div', { class: 'opt-drinks' }, ...drinkLists(p));
  // What the drinks offer follows from the bottles, and a bottle that is in Bar Assistant twice has one switch under two
  // names, so read it again. The switch is saved already: trouble here can wait. Rows stay in place, so a switch keeps
  // its focus, and one that is being saved is left alone.
  let reads = 0;
  const refresh = async () => {
    const read = ++reads;
    try {
      const now = await getOptions();
      if (page !== p || read !== reads) return; // another bottle was switched since: its own read is newer
      for (const d of now.categories.flatMap(c => c.items)) {
        // All of them: a drink can stand in two categories.
        for (const text of $$(`[data-drink="${d.id}"] .pm-pick__ing`, drinks)) text.textContent = offerText(d.offer);
      }
      for (const b of now.bottles) {
        const box = $<HTMLInputElement>(`[data-bottle="${b.id}"] input`, host);
        if (box && !box.disabled) box.checked = b.on;
      }
    } catch (err) {
      toast(staffError(err), 'error');
    }
  };
  const all = (on: boolean) => {
    p.on = on;
    drinks.inert = !on;
    drinks.classList.toggle('is-off', !on);
  };
  all(p.on);
  host.replaceChildren(
    h('section', { class: 'pm-panel' },
      toggle('Guests can change their drinks', p.on, on => switchOptions(ALL_DRINKS, on), all),
      h('p', { class: 'hint' }, 'One switch for the whole menu. Turn it off when the bar gets too busy. The switches below stay as they are.')),
    p.categories.length ? h('p', { class: 'muted' }, p.party ? `On the menu for ${p.party.name}:` : 'On tonight\'s menu:') : stateBlock('empty', 'Nothing on the menu yet'),
    drinks,
    ...(p.bottles.length ? [bottleList(p.bottles, () => void refresh())] : []));
}

onSessionChange(() => { page = null; void load(); });
void load();
