import { drinkMedia, h } from './dom';
import type { Cocktail } from './types';

export const cocktailUrl = (slug: string) => `/cocktail/?s=${encodeURIComponent(slug)}`;

export interface CardOptions {
  orderable?: boolean;
  onOrder?: (c: { slug: string; name: string }) => void;
  /** Set when guests may change the drink: opens the options. */
  onTweak?: () => void;
  eager?: boolean;
  showStock?: boolean;
  /** Words for the card, from cardText in menu-text.ts. */
  text?: { line: string | null; allergy: string | null };
  /** 86'd tonight: greyed with "Out tonight", cannot be added. */
  out?: boolean;
  /** How many of this drink are already in the guest's round. */
  inRound?: number;
}

/** Refreshes the "2 in your round" hints on cards without re-rendering them (keeps focus where it is). */
export function updateInRound(counts: Map<string, number>, root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-inround]')) {
    const n = counts.get(el.dataset.inround ?? '') ?? 0;
    el.hidden = !n;
    el.textContent = `${n} in your round`;
  }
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
  const card = h('article', { class: `card${opts.out ? ' card--out' : ''}`, 'aria-labelledby': titleId },
    drinkMedia('card__media', { src: c.thumb || c.image, placeholder: c.placeholder }, '', { eager: opts.eager }),
  );
  const main = h('div', { class: 'card__main' },
    h('div', { class: 'card__body' },
      h('h3', { class: 'card__title', id: titleId },
        h('a', { href: cocktailUrl(c.slug), class: 'card__link' }, c.name)),
      opts.out ? h('span', { class: 'badge badge--out' }, 'Out tonight') : null,
      opts.showStock && !c.in_stock ? h('span', { class: 'badge badge--muted' }, 'Not on the shelf') : null,
      tagList(c.tags),
      opts.text?.line ? h('p', { class: 'card__desc' }, opts.text.line) : null,
      c.ingredients.length ? h('p', { class: 'card__ingredients' }, ingredientLine(c)) : null,
      opts.text?.allergy ? h('p', { class: 'card__allergy' }, opts.text.allergy) : null,
    ),
  );
  card.append(main);
  if (opts.orderable && opts.onOrder) {
    const n = opts.inRound ?? 0;
    main.append(h('div', { class: 'card__actions' },
      opts.out
        ? h('button', { class: 'btn btn--sm', type: 'button', disabled: true, 'aria-label': `${c.name} is out tonight` }, 'Out tonight')
        : h('button', {
          class: 'btn btn--primary btn--sm',
          type: 'button',
          'aria-label': `Add a ${c.name} to your round`,
          onclick: (() => opts.onOrder!({ slug: c.slug, name: c.name })) as EventListener,
        }, 'Add to round'),
      opts.out || !opts.onTweak ? null : h('button', {
        class: 'btn btn--ghost btn--sm', type: 'button', 'aria-label': `Make it yours: change the ${c.name}`, onclick: opts.onTweak as EventListener,
      }, 'Make it yours'),
      opts.out ? null : h('span', { class: 'card__inround', 'data-inround': c.slug, hidden: !n }, `${n} in your round`),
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
