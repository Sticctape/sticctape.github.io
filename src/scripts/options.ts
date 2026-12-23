// /options/ (owner): which drinks on tonight's menu guests may change.
import { cocktailUrl } from '../lib/cards';
import { $, drinkImage, h, stateBlock, toast } from '../lib/dom';
import type { Offer } from '../lib/options';
import { ALL_DRINKS, getOptions, switchOptions, type OptionsDrink, type OptionsPage } from '../lib/options-api';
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
function toggle(label: string, on: boolean, id: string, done: (on: boolean) => void, hideLabel = false) {
  const box: HTMLInputElement = h('input', { type: 'checkbox', role: 'switch', 'aria-label': hideLabel ? label : null });
  box.checked = on;
  box.addEventListener('change', async () => {
    const next = box.checked;
    box.disabled = true;
    try {
      await switchOptions(id, next);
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
  return h('li', { class: 'pm-pick__row' },
    h('div', { class: 'pm-drink__pic' }, drinkImage(d.thumb, '')),
    h('div', { class: 'pm-drink__main' },
      h('div', { class: 'pm-drink__name' }, h('a', { href: cocktailUrl(d.slug) }, d.name)),
      h('p', { class: 'pm-pick__ing' }, offerText(d.offer))),
    d.offer ? toggle(`Guests can change ${d.name}`, d.on, d.id, on => { d.on = on; }, true) : null);
}

function render() {
  const p = page!;
  const drinks = h('div', { class: 'opt-drinks' }, ...p.categories.map(c =>
    h('section', {}, h('h2', {}, c.name), h('ul', { class: 'pm-pick' }, ...c.items.map(row)))));
  const all = (on: boolean) => {
    p.on = on;
    drinks.inert = !on;
    drinks.classList.toggle('is-off', !on);
  };
  all(p.on);
  host.replaceChildren(
    h('section', { class: 'pm-panel' },
      toggle('Guests can change their drinks', p.on, ALL_DRINKS, all),
      h('p', { class: 'hint' }, 'One switch for the whole menu. Turn it off when the bar gets too busy. The switches below stay as they are.')),
    p.categories.length ? h('p', { class: 'muted' }, p.party ? `On the menu for ${p.party.name}:` : 'On tonight\'s menu:') : stateBlock('empty', 'Nothing on the menu yet'),
    drinks);
}

onSessionChange(() => { page = null; void load(); });
void load();
