// Rendering for the cocktail creator: one drink card used by /create, /creations and the owner review page.
// Everything goes through h()/textContent (model-written text is untrusted).
import { h } from './dom';
import type { FoundDrink, HousePrep, PublicDrink, SpecDrink, SpecLine } from './creator-api';
import { isSpec } from './creator-api';

const UNIT: Record<string, [string, string]> = {
  dash: ['dash', 'dashes'], dashes: ['dash', 'dashes'], drop: ['drop', 'drops'], drops: ['drop', 'drops'],
  barspoon: ['barspoon', 'barspoons'], bsp: ['barspoon', 'barspoons'], tsp: ['tsp', 'tsp'], oz: ['oz', 'oz'],
  ml: ['ml', 'ml'], whole: ['', ''],
};

/** "1.5 oz London dry gin", "2 dashes Angostura", "Top with soda water", "Rinse: Islay Scotch". */
export function specLine(l: SpecLine): string {
  const unit = l.unit.trim().toLowerCase();
  if (unit === 'top') return `Top with ${l.item}`;
  if (unit === 'rinse') return `Rinse: ${l.item}`;
  const n = Number(l.amount);
  const [one, many] = UNIT[unit] ?? [l.unit, l.unit];
  const u = n === 1 ? one : many;
  return [l.amount, u, l.item].filter(Boolean).join(' ');
}

function prepBlock(p: HousePrep) {
  return h('div', { class: 'cr-prep' },
    h('p', { class: 'cr-label' }, `House ${p.kind === 'other' ? 'prep' : p.kind}: ${p.name}`),
    h('ul', { class: 'cr-spec cr-spec--small' }, ...p.ingredients.map(l => h('li', {}, specLine(l)))),
    p.method ? h('p', { class: 'cr-small' }, p.method) : null,
  );
}

export function riffLine(d: PublicDrink) {
  if (!d.riffed_from) return null;
  return h('p', { class: 'cr-riff' },
    h('span', { class: 'cr-riff__k' }, 'Riffed from '),
    h('strong', {}, d.riffed_from.name),
    h('span', { class: 'cr-riff__src' }, ` - ${d.riffed_from.citation}`));
}

/** Full card. `compact` hides the long text (gallery grid). */
export function drinkCard(d: PublicDrink | SpecDrink, opts: { compact?: boolean; extra?: Node | null } = {}) {
  const spec = isSpec(d);
  const body = h('div', { class: 'cr-card__body' },
    h('p', { class: 'eyebrow' }, 'Streeters original'),
    h('h3', { class: 'cr-card__title' }, d.name),
    d.description ? h('p', { class: 'cr-card__desc' }, d.description) : null,
    riffLine(d),
  );
  if (spec) {
    body.append(
      h('ul', { class: 'cr-spec' }, ...d.ingredients.map(l => h('li', {}, specLine(l)))),
      h('p', { class: 'cr-method' }, d.method),
      h('p', { class: 'cr-meta' },
        d.glass ? h('span', {}, d.glass) : null,
        d.garnish ? h('span', {}, `Garnish: ${d.garnish}`) : null,
        d.abv != null ? h('span', {}, `about ${d.abv}% ABV`) : null),
      ...d.house_prep.map(prepBlock),
    );
    if (!opts.compact) {
      if (d.why_it_works) body.append(h('div', { class: 'cr-why' }, h('p', { class: 'cr-label' }, 'Why it works'), h('p', {}, d.why_it_works)));
      if (d.changes.length) body.append(h('div', { class: 'cr-why' }, h('p', { class: 'cr-label' }, 'What changed from the original'),
        h('ul', { class: 'cr-changes' }, ...d.changes.map(c => h('li', {}, c)))));
      const sources = [d.also_influenced_by ? `${d.also_influenced_by.name} (${d.also_influenced_by.citation})` : null,
        ...d.notes_cited.map(n => n.citation)].filter(Boolean) as string[];
      if (sources.length) body.append(h('p', { class: 'cr-small' }, `Also drawing on: ${[...new Set(sources)].join('; ')}`));
    }
  } else {
    body.append(h('p', { class: 'card__ingredients' }, (d.ingredients as string[]).join(', ')));
    if (d.glass) body.append(h('p', { class: 'cr-meta' }, h('span', {}, d.glass)));
  }
  if (opts.extra) body.append(opts.extra);
  return h('article', { class: `cr-card${opts.compact ? ' cr-card--compact' : ''}` }, body);
}

/** A cocktail straight from the books: exact spec, citation, and why it was picked. */
export function foundCard(d: FoundDrink, rank?: number) {
  return h('article', { class: 'cr-card' },
    h('div', { class: 'cr-card__body' },
      h('p', { class: 'eyebrow' }, rank && rank > 1 ? `Also try` : 'From the books'),
      h('h3', { class: 'cr-card__title' }, d.name),
      h('p', { class: 'cr-riff' }, h('span', { class: 'cr-riff__k' }, 'As printed in '), h('strong', {}, d.citation)),
      d.why ? h('p', { class: 'cr-card__desc' }, d.why) : null,
      h('ul', { class: 'cr-spec' }, ...d.ingredients.map(l => h('li', {}, specLine(l)))),
      d.method ? h('p', { class: 'cr-method' }, d.method) : null,
      (d.glass || d.garnish) ? h('p', { class: 'cr-meta' },
        d.glass ? h('span', {}, d.glass) : null,
        d.garnish ? h('span', {}, `Garnish: ${d.garnish}`) : null) : null,
    ));
}
