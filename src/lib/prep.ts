// Prep sheet math: what a whole menu needs for a party. No DOM and no API calls in here.
// Amounts are added up across every drink first and only then turned into bottles and fruit: rounding each drink up on
// its own would buy a bottle of gin per gin drink.
import { bottlesFor, fruitFor, planBatch, type BatchLine, type Kind } from './batch';
import type { Cocktail } from './types';

export interface PrepDrink {
  name: string;
  /** Null for menu lines without a recipe, like a beer. */
  cocktail: Cocktail | null;
  servings: number;
}

export interface PrepRow {
  name: string;
  kind: Kind;
  /** Total volume, or null when no recipe gives one. */
  ml: number | null;
  /** Totals that are not a volume: 24 leaves, 6 eggs. */
  counts: { amount: number; units: string | null }[];
  /** 750 ml bottles, for things sold that way. */
  bottles: number | null;
  /** Every drink that uses it lists it as optional. */
  optional: boolean;
}

export type GroupId = 'bottles' | 'mixers' | 'fresh' | 'bubbles' | 'glass';
export interface PrepPlan {
  drinks: number;
  bottles: number;
  groups: { id: GroupId; title: string; rows: PrepRow[] }[];
  /** Whole fruit to buy for all the juice on the menu. */
  fruit: { name: string; count: number }[];
  /** On the menu, but with no recipe amounts to add up. */
  uncounted: string[];
  /** Drinks whose recipe gives a range. The lower end was used. */
  ranges: string[];
}

const GROUPS: { id: GroupId; title: string; kinds: Kind[] }[] = [
  { id: 'bottles', title: 'Bottles', kinds: ['bottle'] },
  { id: 'mixers', title: 'Syrups, bitters and mixers', kinds: ['mixer'] },
  { id: 'fresh', title: 'Fresh, on the day', kinds: ['citrus', 'juice', 'dairy', 'egg'] },
  { id: 'bubbles', title: 'Bubbles', kinds: ['sparkling'] },
  { id: 'glass', title: 'At the glass', kinds: ['other'] },
];

/**
 * Shares `total` drinks over the menu. A number in `fixed` is kept as it is and null means "an even share of the rest".
 * Shares differ by at most one, with the extra ones going to the top of the menu.
 */
export function splitDrinks(total: number, fixed: (number | null)[]): number[] {
  const open = fixed.filter(f => f == null).length;
  const left = Math.max(0, total - fixed.reduce<number>((n, f) => n + (f ?? 0), 0));
  let extra = open ? left % open : 0;
  return fixed.map(f => f ?? Math.floor(left / open) + (extra-- > 0 ? 1 : 0));
}

const keyOf = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function planPrep(drinks: PrepDrink[]): PrepPlan {
  const rows = new Map<string, PrepRow & { bottled: boolean }>();
  const fruit = new Map<string, number>();
  const uncounted: string[] = [];
  const ranges: string[] = [];

  const add = (l: BatchLine, servings: number) => {
    const key = keyOf(l.name);
    let row = rows.get(key);
    if (!row) rows.set(key, row = { name: l.name, kind: l.kind, ml: null, counts: [], bottles: null, optional: true, bottled: false });
    if (row.kind === 'other') row.kind = l.kind; // a rinse in one drink, a pour in the next: file it under the pour
    row.optional &&= l.optional;
    row.bottled ||= l.bottles != null;
    if (l.ml != null) {
      row.ml = (row.ml ?? 0) + l.ml * servings;
      if (l.kind === 'citrus') {
        const type = fruitFor(l.name, l.ml * servings)?.name.replace(/s$/, '');
        if (type) fruit.set(type, (fruit.get(type) ?? 0) + l.ml * servings);
      }
    } else if (l.count) {
      const units = l.count.units;
      const same = row.counts.find(c => (c.units ?? '').toLowerCase() === (units ?? '').toLowerCase());
      if (same) same.amount += l.count.amount * servings;
      else row.counts.push({ amount: l.count.amount * servings, units });
    }
  };

  let total = 0;
  for (const d of drinks) {
    total += d.servings;
    if (d.servings <= 0) continue;
    // One serving, scaled here: planBatch stops at 200 drinks and a big party on a short menu goes past that.
    const one = d.cocktail ? planBatch(d.cocktail, { servings: 1, water: false }) : null;
    if (!one || !one.lines.some(l => l.ml != null || l.count)) {
      uncounted.push(d.name);
      continue;
    }
    for (const l of one.lines) add(l, d.servings);
    if (one.warnings.some(w => w.code === 'range')) ranges.push(d.name);
  }

  const done = [...rows.values()].map(({ bottled, ...r }): PrepRow => ({ ...r, bottles: bottled && r.ml != null ? bottlesFor(r.ml) : null }));
  const size = (r: PrepRow) => r.ml ?? 0;
  return {
    drinks: total,
    bottles: done.reduce((n, r) => n + (r.bottles ?? 0), 0),
    groups: GROUPS
      .map(g => ({ id: g.id, title: g.title, rows: done.filter(r => g.kinds.includes(r.kind)).sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name)) }))
      .filter(g => g.rows.length),
    fruit: [...fruit].map(([name, ml]) => fruitFor(name, ml)!).sort((a, b) => b.count - a.count),
    uncounted, ranges,
  };
}
