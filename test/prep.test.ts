import { describe, expect, it } from 'vitest';
import { planPrep, splitDrinks, type PrepDrink } from '../src/lib/prep';
import type { Cocktail, Ingredient } from '../src/lib/types';

const ing = (name: string, amount: number | null, units: string | null = 'oz', extra: Partial<Ingredient> = {}): Ingredient =>
  ({ name, amount, units, optional: false, amount_max: null, note: null, ...extra });
const drink = (name: string, servings: number, ...ingredients: Ingredient[]): PrepDrink =>
  ({ name, servings, cocktail: { name, slug: name, ingredients } as unknown as Cocktail });
const row = (p: ReturnType<typeof planPrep>, name: string) => p.groups.flatMap(g => g.rows).find(r => r.name === name)!;
const group = (p: ReturnType<typeof planPrep>, id: string) => p.groups.find(g => g.id === id)?.rows.map(r => r.name);

const ward = (n: number) => drink('Final Ward', n, ing('Rittenhouse Rye', 0.75), ing('Green Chartreuse', 0.75), ing('Maraschino Liqueur', 0.75), ing('Lemon Juice', 0.75));
const sour = (n: number) => drink('Rye Sour', n, ing('Rittenhouse Rye', 2), ing('Lemon Juice', 0.75), ing('Simple Syrup', 0.75), ing('Egg White', 0.5));

describe('splitDrinks', () => {
  it('always adds up to the total', () => {
    expect(splitDrinks(36, [null, null, null, null, null])).toEqual([8, 7, 7, 7, 7]);
    expect(splitDrinks(2, [null, null, null])).toEqual([1, 1, 0]);
  });
  it('keeps what was set by hand and shares out the rest', () => {
    expect(splitDrinks(30, [null, 20, null])).toEqual([5, 20, 5]);
    expect(splitDrinks(10, [12, null])).toEqual([12, 0]);
    expect(splitDrinks(10, [4, 0])).toEqual([4, 0]);
    expect(splitDrinks(10, [])).toEqual([]);
  });
});

describe('planPrep', () => {
  it('adds up across drinks before rounding to bottles', () => {
    // 10 x 0.75 oz + 6 x 2 oz = 19.5 oz = 585 ml: one bottle, where rounding per drink would say two.
    const p = planPrep([ward(10), sour(6)]);
    expect(row(p, 'Rittenhouse Rye')).toMatchObject({ ml: 585, bottles: 1 });
    expect(p.drinks).toBe(16);
    expect(p.bottles).toBe(3); // rye, Chartreuse, maraschino
  });
  it('rounds fruit up once, for all the juice of a kind', () => {
    // 16 x 0.75 oz = 12 oz of lemon at 1.25 oz each: 10 lemons.
    const p = planPrep([ward(10), sour(6), drink('Daiquiri', 4, ing('Rum', 2), ing('Fresh Lime Juice', 1))]);
    expect(p.fruit).toEqual([{ name: 'lemons', count: 10 }, { name: 'limes', count: 6 }]);
  });
  it('merges two names for the same juice in the fruit count', () => {
    const p = planPrep([drink('A', 4, ing('Lime Juice', 0.75)), drink('B', 4, ing('Fresh lime juice', 0.75))]);
    expect(p.fruit).toEqual([{ name: 'limes', count: 8 }]);
  });
  it('goes past the 200 drinks one batch allows', () => {
    expect(row(planPrep([ward(400)]), 'Green Chartreuse')).toMatchObject({ ml: 9000, bottles: 12 });
  });
  it('sorts each thing into its group', () => {
    const p = planPrep([sour(6), drink('Spritz', 6, ing('Aperol', 2), ing('Prosecco', 3), ing('Soda Water', 1), ing('Orange Slice', 1, null), ing('Olive', null, null))]);
    expect(group(p, 'bottles')).toEqual(['Aperol', 'Rittenhouse Rye']);
    expect(group(p, 'mixers')).toEqual(['Simple Syrup']);
    expect(group(p, 'fresh')).toEqual(['Lemon Juice', 'Egg White']);
    expect(group(p, 'bubbles')).toEqual(['Prosecco', 'Soda Water']);
    expect(group(p, 'glass')).toEqual(['Olive', 'Orange Slice']);
    expect(row(p, 'Prosecco').bottles).toBe(1);
    expect(row(p, 'Soda Water').bottles).toBeNull();
    expect(row(p, 'Orange Slice')).toMatchObject({ ml: null, counts: [{ amount: 6, units: null }] });
  });
  it('files a bottle that is a rinse in one drink and a pour in another under bottles', () => {
    const p = planPrep([drink('Sazerac', 4, ing('Absinthe', null, null), ing('Rye', 2)), drink('Other', 4, ing('Absinthe', 0.5))]);
    expect(row(p, 'Absinthe')).toMatchObject({ kind: 'bottle', ml: 60, bottles: 1 });
  });
  it('leaves out drinks set to zero, and names the ones it could not count', () => {
    const p = planPrep([ward(0), { name: 'Lager', cocktail: null, servings: 5 }, drink('Mystery', 2, ing('Gin', null, null))]);
    expect(p.groups).toEqual([]);
    expect(p.uncounted).toEqual(['Lager', 'Mystery']);
    expect(p.drinks).toBe(7);
  });
  it('flags recipes that give a range', () => {
    expect(planPrep([drink('Loose', 2, ing('Gin', 1.5, 'oz', { amount_max: 2 }))]).ranges).toEqual(['Loose']);
  });
});
