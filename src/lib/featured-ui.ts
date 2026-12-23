// The drink of the week on the home page.
import { cocktailUrl, ingredientLine } from './cards';
import { drinkMedia, h } from './dom';
import type { Featured } from './featured';
import { site } from '../content/site';

/** Fills the home page's spot, or hides it when nothing is running. `onOrder` only when the drink can be ordered now. */
export function renderFeatured(host: HTMLElement, featured: Featured | null, onOrder: (() => void) | null) {
  host.hidden = !featured;
  if (!featured) return host.replaceChildren();
  const { cocktail: c, blurb } = featured;
  const text = blurb ?? c.description;
  host.replaceChildren(h('div', { class: 'container' }, h('div', { class: 'featured__card' },
    drinkMedia('featured__media', { src: c.image, small: c.thumb, placeholder: c.placeholder }, ''),
    h('div', { class: 'featured__body' },
      h('p', { class: 'eyebrow' }, site.featured.eyebrow),
      h('h2', { class: 'featured__name', id: 'featured-title' }, c.name),
      text ? h('p', { class: 'featured__blurb' }, text) : null,
      c.ingredients.length ? h('p', { class: 'featured__ingredients' }, ingredientLine(c)) : null,
      h('div', { class: 'featured__actions' },
        onOrder ? h('button', { class: 'btn btn--primary', type: 'button', 'data-featured-order': true, 'aria-label': `Add a ${c.name} to your round`, onclick: onOrder as EventListener }, 'Add to round') : null,
        h('a', { class: 'btn btn--ghost', href: cocktailUrl(c.slug), 'aria-label': `${site.featured.cta}: ${c.name}` }, site.featured.cta))))));
}
