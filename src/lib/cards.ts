import { drinkMedia, h } from './dom';
import type { Cocktail } from './types';

export const cocktailUrl = (slug: string) => `/cocktail/?s=${encodeURIComponent(slug)}`;

export interface CardOptions {
  orderable?: boolean;
  onOrder?: (c: { slug: string; name: string }) => void;
  eager?: boolean;
  showStock?: boolean;
  description?: string | null;
}

export function ingredientLine(c: Cocktail) {
  return c.ingredients.filter(i => !i.optional).map(i => i.name).join(' · ');
}

export function tagList(tags: string[], max = 3) {
  if (!tags.length) return null;
  return h('ul', { class: 'tags', 'aria-label': 'Flavor' }, ...tags.slice(0, max).map(t => h('li', { class: 'tag' }, t)));
}

let uid = 0;

export function cocktailCard(c: Cocktail, opts: CardOptions = {}) {
  const titleId = `c-${c.slug}-${++uid}`;
  const card = h('article', { class: 'card', 'aria-labelledby': titleId },
    drinkMedia('card__media', { src: c.thumb || c.image, placeholder: c.placeholder }, '', { eager: opts.eager }),
  );
  const main = h('div', { class: 'card__main' },
    h('div', { class: 'card__body' },
      h('h3', { class: 'card__title', id: titleId },
        h('a', { href: cocktailUrl(c.slug), class: 'card__link' }, c.name)),
      opts.showStock && !c.in_stock ? h('span', { class: 'badge badge--muted' }, 'Not on the shelf') : null,
      tagList(c.tags),
      opts.description ? h('p', { class: 'card__desc' }, opts.description) : null,
      c.ingredients.length ? h('p', { class: 'card__ingredients' }, ingredientLine(c)) : null,
    ),
  );
  card.append(main);
  if (opts.orderable && opts.onOrder) {
    main.append(h('div', { class: 'card__actions' },
      h('button', {
        class: 'btn btn--primary btn--sm',
        type: 'button',
        'aria-label': `Order a ${c.name}`,
        onclick: (() => opts.onOrder!({ slug: c.slug, name: c.name })) as EventListener,
      }, 'Order'),
    ));
  }
  return card;
}

// Menu items can be non-cocktail entries (e.g. a beer) or a cocktail BA could not resolve.
export function plainMenuCard(name: string, description: string | null) {
  return h('article', { class: 'card card--plain' },
    h('div', { class: 'card__body' },
      h('h3', { class: 'card__title' }, name),
      description ? h('p', { class: 'card__desc' }, description) : null,
    ),
  );
}
