// Batch math: turns one cocktail spec into a batch for N servings. No DOM and no API calls in here, so the
// cocktail page and any prep sheet can share it. All volumes are milliliters; format at the edge.
import type { Cocktail, Ingredient } from './types';

/** Bar Assistant converts at a flat 30 ml per ounce, so 0.75 oz and 22.5 ml are the same pour here too. */
export const ML_PER_OZ = 30;
export const BOTTLE_ML = 750;
export const MAX_SERVINGS = 200;

/** ahead: goes in the bottle early. same-day: goes in the bottle on the day. glass: added to each drink. */
export type Stage = 'ahead' | 'same-day' | 'glass';
export type Kind = 'bottle' | 'mixer' | 'citrus' | 'juice' | 'dairy' | 'sparkling' | 'egg' | 'other';

export interface BatchLine {
  name: string;
  note: string | null;
  optional: boolean;
  kind: Kind;
  stage: Stage;
  /** Total for the batch, or null when the recipe gives no volume (2 dashes has one, 6 mint leaves does not). */
  ml: number | null;
  /** Total in the recipe's own unit when that is not ml, cl or oz: 16 dashes, 8 eggs, 48 leaves. */
  count: { amount: number; units: string | null } | null;
  /** 750 ml bottles to have on hand, or null when it is not sold that way (syrup, juice, bitters, soda). */
  bottles: number | null;
  /** Rough number of fruit to juice, citrus only. */
  fruit: { name: string; count: number } | null;
}

export type WaterReason = 'on' | 'off' | 'egg' | 'unknown' | 'none';

export interface BatchPlan {
  servings: number;
  lines: BatchLine[];
  water: { ml: number; pct: number | null; reason: WaterReason };
  /** Everything that goes in the bottle, water included. */
  batchMl: number;
  /** How much of the bottle goes in each drink. */
  pourMl: number;
  /** 750 ml bottles needed to store the batch. */
  storeBottles: number;
  warnings: { code: 'citrus' | 'juice' | 'dairy' | 'sparkling' | 'egg' | 'range'; text: string }[];
}

export type BatchSource = Pick<Cocktail, 'ingredients' | 'dilution_percentage'>;

// ---- units ----------------------------------------------------------------

const UNIT_ML = new Map<string, number>(Object.entries({
  ml: 1, cl: 10, dl: 100, l: 1000, liter: 1000, litre: 1000,
  oz: ML_PER_OZ, ounce: ML_PER_OZ, 'fl oz': ML_PER_OZ,
  tsp: 5, teaspoon: 5, barspoon: 5, 'bar spoon': 5, bsp: 5, tbsp: 15, tablespoon: 15,
  cup: 240, shot: 45, jigger: 45, splash: 5, dash: 0.9, drop: 0.05,
}));
// Bar Assistant units are free text. These say how to add something, not how much, so "1 Topped" has no count.
const HOW_UNITS = /^(top(ped)?( ?(up|off))?|to top|rinsed?|rim|spritz|mist|float)$/;
const VOLUME_UNITS = new Set(['ml', 'cl', 'dl', 'l', 'liter', 'litre', 'oz', 'ounce', 'fl oz']);

function unitKey(units: string | null | undefined) {
  const u = (units ?? '').trim().toLowerCase().replace(/\./g, '');
  if (UNIT_ML.has(u)) return u;
  const singular = u.replace(/(sh)es$/, '$1').replace(/s$/, '');
  return UNIT_ML.has(singular) ? singular : u;
}

/** Milliliters for an amount, or null when the unit is not a volume (leaves, slices, none at all). */
export function toMl(amount: number | null | undefined, units: string | null | undefined): number | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  const per = UNIT_ML.get(unitKey(units));
  return per === undefined ? null : amount * per;
}

// ---- what is it -----------------------------------------------------------

// Names are matched as whole words with accents removed, so "gin" never matches "ginger beer".
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and');

const SPIRIT = /\b(whiske?y|bourbon|rye|scotch|gin|rum|rhum|vodka|tequila|mezcal|cognac|armagnac|brandy|pisco|cachaca|absinthe|aquavit|liqueur|schnapps|amaro|vermouth|sherry|port|triple sec|curacao)\b/;
const MADE = /\b(syrup|bitters|shrub|cordial|vinegar|tincture|grenadine|orgeat|gomme|oleo|saline|foam|extract|cream of coconut)\b/;
const EGG = /\b(eggs?|aquafaba)\b/;
const NOG = /\b(egg ?nog)\b/;
const WINE = /\b(champagne|prosecco|cava|cremant|sekt|lambrusco|asti|brut|sparkling (?:\w+ )?(?:wine|rose))\b/;
const FIZZ = /\b(sparkling|soda|seltzer|tonic|(?:ginger |root )?beer|(?:ginger )?ale|lager|stout|pilsner|ipa|hard cider|cola(?!.*\btea\b)|coke|sprite)\b/;
const DAIRY = /\b(milk|buttermilk|cream|half and half|yogh?urt|egg ?nog)\b/;
const CITRUS = /\b(lemon|lime|orange|grapefruit|yuzu|tangerine|mandarin|clementine|pomelo|calamansi)\b/;
const JUICE = /\b(juice|verdita|sangrita|puree|cider|sour mix)\b/;
const KITCHEN = /\b(honey|agave|nectar|water|tea|coffee|espresso|cold brew|brine|sugar|simple|demerara|coconut|jam|preserves|marmalade|maple|salt)\b/;
const AT_GLASS = /\b(float|rinse|spritz|mist|garnish|to top|top (?:up|off|with))\b/;

export function kindOf(name: string): Kind {
  const n = fold(name);
  const made = MADE.test(n);
  const spirit = SPIRIT.test(n);
  if (EGG.test(n) && !NOG.test(n) && !spirit && !made) return 'egg';
  if (!spirit && !made && (WINE.test(n) || FIZZ.test(n))) return 'sparkling';
  if (made) return 'mixer';
  if (spirit) return 'bottle';
  if (DAIRY.test(n)) return 'dairy';
  if (JUICE.test(n)) return CITRUS.test(n) ? 'citrus' : 'juice';
  // "Lemon, 0.75 oz" is lemon juice. Twists and wedges have no volume, so they never get this far as juice.
  if (/^(fresh )?(lemon|lime|orange|grapefruit)s?$/.test(n.trim())) return 'citrus';
  if (KITCHEN.test(n)) return 'mixer';
  return 'bottle';
}

// Ounces of juice per fruit, on the low side so nobody runs out.
const FRUIT: [RegExp, string, string, number][] = [
  [/\blemon\b/, 'lemon', 'lemons', 1.25],
  [/\blime\b/, 'lime', 'limes', 0.75],
  [/\borange\b/, 'orange', 'oranges', 2.5],
  [/\bgrapefruit\b/, 'grapefruit', 'grapefruits', 5],
];

/** Round up, ignoring floating point dust (750.0000001 ml is one bottle). */
const up = (n: number) => Math.ceil(n - 1e-6);

export const bottlesFor = (ml: number) => up(ml / BOTTLE_ML);

export function fruitFor(name: string, ml: number): BatchLine['fruit'] {
  const hit = FRUIT.find(([re]) => re.test(fold(name)));
  if (!hit) return null;
  const count = up(ml / (hit[3] * ML_PER_OZ));
  return { name: count === 1 ? hit[1] : hit[2], count };
}

// ---- the plan -------------------------------------------------------------

export function clampServings(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_SERVINGS, Math.max(1, Math.round(n))) : 1;
}

function lineFor(i: Ingredient, servings: number): BatchLine {
  const each = toMl(i.amount, i.units);
  const ml = each == null ? null : each * servings;
  const kind = each == null && !['egg', 'sparkling'].includes(kindOf(i.name)) ? 'other' : kindOf(i.name);
  const name = fold(i.name);
  const atGlass = ml == null || i.optional || kind === 'sparkling' || kind === 'egg'
    || AT_GLASS.test(fold(i.note ?? '')) || /^(float|rinse|spritz|top)\b/.test(name);
  const perDrink = i.amount != null && Number.isFinite(i.amount) && i.amount > 0 ? i.amount : null;
  return {
    name: i.name,
    note: i.note ?? null,
    optional: i.optional,
    kind,
    stage: atGlass ? 'glass' : kind === 'citrus' || kind === 'juice' || kind === 'dairy' ? 'same-day' : 'ahead',
    ml,
    count: perDrink != null && !VOLUME_UNITS.has(unitKey(i.units)) && !HOW_UNITS.test(unitKey(i.units)) ? { amount: perDrink * servings, units: i.units?.trim() || null } : null,
    bottles: ml != null && (kind === 'bottle' || (kind === 'sparkling' && WINE.test(name))) ? bottlesFor(ml) : null,
    fruit: ml != null && kind === 'citrus' ? fruitFor(i.name, ml) : null,
  };
}

function names(lines: BatchLine[]) {
  const all = [...new Set(lines.map(l => l.name))];
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
}

/**
 * Scale a spec to `servings` drinks. `water: true` adds the method's dilution so the batch pours straight
 * from the fridge; false is for a batch that still gets shaken or stirred over ice.
 */
export function planBatch(c: BatchSource, opts: { servings: number; water: boolean }): BatchPlan {
  const servings = clampServings(opts.servings);
  const lines = c.ingredients.map(i => lineFor(i, servings));
  const inBottle = lines.filter(l => l.stage !== 'glass');
  const base = inBottle.reduce((sum, l) => sum + (l.ml ?? 0), 0);

  // Dilution applies to what gets shaken or stirred, which is the bottle and not the soda on top.
  const pct = typeof c.dilution_percentage === 'number' && Number.isFinite(c.dilution_percentage) ? c.dilution_percentage : null;
  const egg = lines.some(l => l.kind === 'egg' && !l.optional);
  let reason: WaterReason = opts.water ? 'on' : 'off';
  if (egg) reason = 'egg'; // each drink still gets shaken with its egg, and that adds the water
  else if (pct == null) reason = 'unknown';
  else if (pct <= 0 || base <= 0) reason = 'none';
  const water = reason === 'on' ? base * (pct! / 100) : 0;
  const batchMl = base + water;

  const warnings: BatchPlan['warnings'] = [];
  const of = (kind: Kind) => lines.filter(l => l.kind === kind);
  const bottled = (kind: Kind) => of(kind).filter(l => l.stage === 'same-day');
  if (bottled('citrus').length) warnings.push({ code: 'citrus', text: `Add the ${names(bottled('citrus'))} the day you serve. Citrus loses its brightness overnight.` });
  if (bottled('juice').length) warnings.push({ code: 'juice', text: `Add the ${names(bottled('juice'))} the day you serve, so it stays fresh.` });
  if (bottled('dairy').length) warnings.push({ code: 'dairy', text: `Add the ${names(bottled('dairy'))} the day you serve, and keep the batch cold.` });
  if (of('sparkling').length) warnings.push({ code: 'sparkling', text: `Keep the ${names(of('sparkling'))} out of the bottle. Top each glass with it so it stays fizzy.` });
  if (of('egg').length) warnings.push({ code: 'egg', text: `Don't batch the ${names(of('egg'))}. Shake it into each drink.` });
  if (c.ingredients.some(i => i.amount != null && i.amount_max != null && i.amount_max > i.amount)) {
    warnings.push({ code: 'range', text: 'The recipe gives a range for one amount. This uses the lower end, so taste and adjust.' });
  }

  return {
    servings, lines, water: { ml: water, pct, reason }, batchMl,
    pourMl: batchMl / servings, storeBottles: batchMl > 0 ? bottlesFor(batchMl) : 0, warnings,
  };
}

/** False when a spec has nothing measurable to put in a bottle, so there is no batch to offer. */
export const canBatch = (c: BatchSource) => planBatch(c, { servings: 1, water: false }).batchMl > 0;

// ---- formatting -----------------------------------------------------------

export function formatOz(ml: number) {
  const oz = ml / ML_PER_OZ;
  const places = oz >= 10 ? 1 : 2;
  return `${Number(oz.toFixed(places))} oz`;
}

export function formatMl(ml: number) {
  return `${ml < 10 ? Number(ml.toFixed(1)) : Math.round(ml)} ml`;
}
