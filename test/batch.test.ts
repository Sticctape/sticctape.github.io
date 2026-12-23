import { describe, expect, it } from 'vitest';
import { canBatch, clampServings, formatMl, formatOz, fruitFor, kindOf, planBatch, toMl, type BatchSource } from '../src/lib/batch';
import type { Ingredient } from '../src/lib/types';

const ing = (name: string, amount: number | null, units: string | null = 'oz', extra: Partial<Ingredient> = {}): Ingredient =>
  ({ name, amount, units, optional: false, amount_max: null, note: null, ...extra });
const drink = (dilution_percentage: number | null | undefined, ...ingredients: Ingredient[]): BatchSource => ({ dilution_percentage, ingredients });
const line = (p: ReturnType<typeof planBatch>, name: string) => p.lines.find(l => l.name === name)!;
const codes = (p: ReturnType<typeof planBatch>) => p.warnings.map(w => w.code);

const MANHATTAN = drink(20, ing('Rittenhouse Rye Whiskey', 2), ing('Sweet Vermouth', 1), ing('Angostura Bitters', 2, 'dashes'), ing('Cherry', 1, null));
const FINAL_WARD = drink(25, ing('Rittenhouse Rye Whiskey', 0.75), ing('Green Chartreuse', 0.75), ing('Maraschino Liqueur', 0.75), ing('Lemon Juice', 0.75));
const FRENCH_75 = drink(25, ing('New Holland Gin', 1), ing('Lemon Juice', 0.5), ing('Simple Syrup', 0.5), ing('Champagne', 3));
const WHISKEY_SOUR = drink(25, ing('Woodford Reserve Bourbon', 2), ing('Lemon Juice', 0.75), ing('Simple Syrup', 0.75), ing('Egg White', 0.5));

describe('stirred drink', () => {
  const p = planBatch(MANHATTAN, { servings: 10, water: true });
  it('scales every amount', () => {
    expect(line(p, 'Rittenhouse Rye Whiskey').ml).toBe(600);
    expect(line(p, 'Sweet Vermouth').ml).toBe(300);
    expect(line(p, 'Angostura Bitters').ml).toBeCloseTo(18);
    expect(line(p, 'Angostura Bitters').count).toEqual({ amount: 20, units: 'dashes' });
  });
  it('adds the method dilution to the whole bottle', () => {
    expect(p.water).toMatchObject({ pct: 20, reason: 'on' });
    expect(p.water.ml).toBeCloseTo(918 * 0.2);
    expect(p.batchMl).toBeCloseTo(918 * 1.2);
    expect(p.pourMl).toBeCloseTo(91.8 * 1.2);
    expect(p.storeBottles).toBe(2);
  });
  it('counts bottles for spirits and vermouth but not bitters', () => {
    expect(line(p, 'Rittenhouse Rye Whiskey').bottles).toBe(1);
    expect(line(p, 'Angostura Bitters').bottles).toBeNull();
    expect(line(planBatch(MANHATTAN, { servings: 13, water: true }), 'Rittenhouse Rye Whiskey').bottles).toBe(2);
  });
  it('leaves the cherry for the glass and has nothing to warn about', () => {
    expect(line(p, 'Cherry')).toMatchObject({ stage: 'glass', ml: null, count: { amount: 10, units: null } });
    expect(p.warnings).toEqual([]);
  });
});

describe('shaken drink with citrus', () => {
  const p = planBatch(FINAL_WARD, { servings: 8, water: true });
  it('holds the lemon back until the day, but dilutes for it', () => {
    expect(line(p, 'Lemon Juice')).toMatchObject({ stage: 'same-day', kind: 'citrus', ml: 180, bottles: null, fruit: { name: 'lemons', count: 5 } });
    expect(line(p, 'Green Chartreuse')).toMatchObject({ stage: 'ahead', bottles: 1 });
    expect(p.water.ml).toBe(180);
    expect(p.batchMl).toBe(900);
    expect(codes(p)).toEqual(['citrus']);
  });
  it('adds no water when it will still be shaken', () => {
    const dry = planBatch(FINAL_WARD, { servings: 8, water: false });
    expect(dry.water).toEqual({ ml: 0, pct: 25, reason: 'off' });
    expect(dry.batchMl).toBe(720);
    expect(dry.storeBottles).toBe(1);
  });
});

describe('sparkling drink', () => {
  const p = planBatch(FRENCH_75, { servings: 12, water: true });
  it('keeps the bubbles out of the bottle and out of the dilution', () => {
    expect(line(p, 'Champagne')).toMatchObject({ stage: 'glass', kind: 'sparkling', ml: 1080, bottles: 2 });
    expect(p.water.ml).toBe(180);
    expect(p.batchMl).toBe(900);
    expect(codes(p)).toEqual(['citrus', 'sparkling']);
  });
  it('warns about soda that has no amount', () => {
    const highball = planBatch(drink(10, ing('Scotch', 2), ing('Soda Water', null, 'topup')), { servings: 4, water: true });
    expect(line(highball, 'Soda Water')).toMatchObject({ stage: 'glass', ml: null, count: null, bottles: null });
    expect(codes(highball)).toEqual(['sparkling']);
  });
});

describe('egg drink', () => {
  const p = planBatch(WHISKEY_SOUR, { servings: 6, water: true });
  it('never batches the egg, and never pre-dilutes what still gets shaken', () => {
    expect(line(p, 'Egg White')).toMatchObject({ stage: 'glass', kind: 'egg', ml: 90 });
    expect(p.water).toEqual({ ml: 0, pct: 25, reason: 'egg' });
    expect(p.batchMl).toBe(630);
    expect(codes(p)).toEqual(['citrus', 'egg']);
  });
  it('counts whole eggs', () => {
    const flip = planBatch(drink(25, ing('Rum', 1.5), ing('Egg', 1, null)), { servings: 6, water: true });
    expect(line(flip, 'Egg')).toMatchObject({ kind: 'egg', stage: 'glass', ml: null, count: { amount: 6, units: null } });
    expect(flip.water.reason).toBe('egg');
  });
});

describe('specs with gaps', () => {
  it('adds no water when the method has no dilution', () => {
    expect(planBatch({ ...FINAL_WARD, dilution_percentage: null }, { servings: 4, water: true }).water).toEqual({ ml: 0, pct: null, reason: 'unknown' });
    expect(planBatch({ ingredients: FINAL_WARD.ingredients }, { servings: 4, water: true }).water.reason).toBe('unknown');
    expect(planBatch({ ...FINAL_WARD, dilution_percentage: 0 }, { servings: 4, water: true }).water.reason).toBe('none');
  });
  it('has nothing to offer a guest, whose ingredients carry no amounts', () => {
    expect(canBatch({ ingredients: [{ name: 'Rye', optional: false }, { name: 'Green Chartreuse', optional: false }] })).toBe(false);
    expect(canBatch(FINAL_WARD)).toBe(true);
  });
  it('keeps optional and floated pours out of the bottle', () => {
    const p = planBatch(drink(20, ing('Bourbon', 2), ing('Overproof Rum', 0.5, 'oz', { optional: true }), ing('Red Wine', 0.5, 'oz', { note: 'float on top' })), { servings: 2, water: false });
    expect(p.batchMl).toBe(120);
    expect(line(p, 'Overproof Rum').stage).toBe('glass');
    expect(line(p, 'Red Wine').stage).toBe('glass');
  });
  it('does not count units that say how, not how much', () => {
    const p = planBatch(drink(20, ing('Gin', 2), ing('Dry Champagne', 1, 'Topped'), ing('Absinthe', 1, 'Rinse'), ing('Tajin', 1, 'Rim'), ing('Lemon', 1, 'wheel')), { servings: 8, water: true });
    for (const name of ['Dry Champagne', 'Absinthe', 'Tajin']) expect(line(p, name)).toMatchObject({ stage: 'glass', ml: null, count: null });
    expect(line(p, 'Lemon').count).toEqual({ amount: 8, units: 'wheel' });
    expect(codes(p)).toEqual(['sparkling']);
  });
  it('uses the low end of a range and says so', () => {
    const p = planBatch(drink(20, ing('Bourbon', 2, 'oz', { amount_max: 2.5 })), { servings: 1, water: false });
    expect(p.batchMl).toBe(60);
    expect(codes(p)).toEqual(['range']);
  });
  it('keeps servings to a sane whole number', () => {
    expect([0, -3, 2.4, 9999, NaN].map(clampServings)).toEqual([1, 1, 2, 200, 1]);
  });
});

describe('units', () => {
  it('converts volumes and refuses the rest', () => {
    expect(toMl(0.75, 'oz')).toBe(22.5);
    expect(toMl(2, 'cl')).toBe(20);
    expect(toMl(1, 'Barspoon')).toBe(5);
    expect(toMl(2, 'dashes')).toBeCloseTo(1.8);
    expect(toMl(1, 'splash')).toBe(5);
    for (const u of ['leaves', 'slices', '', null, 'topup', 'constructor']) expect(toMl(1, u)).toBeNull();
    for (const n of [null, undefined, 0, -1, NaN]) expect(toMl(n, 'oz')).toBeNull();
  });
  it('formats for a jigger', () => {
    expect([formatOz(22.5), formatOz(158.4), formatOz(1000)]).toEqual(['0.75 oz', '5.28 oz', '33.3 oz']);
    expect([formatMl(1.8), formatMl(158.4)]).toEqual(['1.8 ml', '158 ml']);
  });
  it('estimates fruit', () => {
    expect(fruitFor('Fresh Lime Juice', 22.5)).toEqual({ name: 'lime', count: 1 });
    expect(fruitFor('Yuzu Juice', 100)).toBeNull();
  });
});

describe('kindOf', () => {
  const cases: Record<string, string[]> = {
    bottle: ['New Holland Beer Barrel Bourbon', 'Gin', 'Lillet Blanc', 'Campari', 'Mr. Black Coffee Liqueur', 'Tempus Fugit Dark Crème de Cacao', 'Velvet Falernum', 'Fine Champagne Cognac', 'Orange Liqueur', 'Ginger Liqueur', 'Irish Cream Liqueur'],
    mixer: ['Simple Syrup', 'Honey Syrup', 'Orange Bitters', 'Grenadine', 'Campfire Shrub (Peach & Habanero Puree)', 'Lime Cordial', 'Champagne Vinegar', 'Ginger Beer Syrup', 'Cold Brew Coffee', 'Cream of Coconut Syrup', 'Cream of Coconut', 'Vanilla Extract', 'Cola Spice Tea'],
    citrus: ['Lemon Juice', 'Fresh Lime Juice', 'Ruby Red Grapefruit Juice', 'Lemon'],
    juice: ['Pineapple Juice', 'Blackberry Puree', 'Apple Cider', 'Verdita'],
    dairy: ['Heavy Cream', 'Whole Milk', 'Coconut Cream'],
    sparkling: ['Champagne', 'Prosecco', 'Crémant', 'Sparkling Wine', 'Club Soda', 'Ginger Beer', 'Ginger Ale', 'Tonic Water', 'Coca-Cola', 'Hard Cider', 'Milk Stout'],
    egg: ['Egg', 'Egg White', 'Whole Eggs', 'Aquafaba'],
  };
  for (const [kind, list] of Object.entries(cases)) {
    it(kind, () => expect(Object.fromEntries(list.map(n => [n, kindOf(n)]))).toEqual(Object.fromEntries(list.map(n => [n, kind]))));
  }
});
