import { describe, expect, it } from 'vitest';
import { countsAs, groups, headings, kindFromName, plain, type StockItem } from '../src/lib/stock';

let n = 0;
const item = (name: string, x: Partial<StockItem> = {}): StockItem =>
  ({ id: ++n, name, in_stock: false, abv: null, up: [], kind: null, group: null, photo: null, on_shelf: false, bottles: null, ...x });

const spirits = item('Spirits', { kind: 'other' });
const under = (parent: StockItem, name: string, x: Partial<StockItem> = {}) => item(name, { up: [...parent.up, parent.id], ...x });
const gin = under(spirits, 'Gin', { kind: 'gin' });
const vodka = under(spirits, 'Vodka', { kind: 'vodka' });
const whiskey = under(spirits, 'Whiskey', { kind: 'whiskey' });
const bourbon = under(whiskey, 'Bourbon Whiskey', { kind: 'bourbon' });
const tequila = under(spirits, 'Tequila', { kind: 'tequila' });
const blanco = under(tequila, 'Tequila Blanco', { kind: 'tequila' });
const liqueurs = item('Liqueurs', { kind: 'liqueur' });
const orange = under(liqueurs, 'Orange Liqueur', { kind: 'liqueur' });
const juices = item('Juices');
const lime = under(juices, 'Lime juice', { group: 'Juices', in_stock: true });
const syrups = item('Syrups', { group: 'Sweeteners', up: [999] });
const fruit = item('Orange', { group: 'Fruits and vegetables', up: [998] });
const salt = item('Salt', { in_stock: true });
const all = [spirits, gin, vodka, whiskey, bourbon, tequila, blanco, liqueurs, orange, juices, lime, syrups, fruit, salt];

describe('the stock list', () => {
  it('puts bottles first in shelf order, then the rest by group, and what is under nothing last', () => {
    expect(groups(all).map(g => g.label)).toEqual(['Bourbon', 'Other whiskey', 'Gin', 'Vodka', 'Tequila', 'Liqueurs', 'Other bottles', 'Fruits and vegetables', 'Juices', 'Sweeteners', 'Everything else']);
    expect(groups(all).find(g => g.label === 'Tequila')!.items.map(i => i.name)).toEqual(['Tequila', 'Tequila Blanco']);
  });
  it('knows which ones only hold others together', () => {
    expect([...headings(all)].sort((a, b) => a - b)).toEqual([spirits.id, liqueurs.id, juices.id]);
    expect(headings([...all, { ...juices, in_stock: true }].filter(i => i !== juices)).has(juices.id)).toBe(false);
  });
  it('finds accents and punctuation without typing them', () => {
    expect(plain('Crème de Cacao (White)')).toBe('creme de cacao white');
    expect(plain('Tito\u2019s')).toBe('titos');
  });
});

describe('a new ingredient', () => {
  it('guesses what it is from its name', () => {
    expect(['Corner Shop Vodka', 'Rye Whiskey', 'Orange bitters', 'Banana Liqueur', 'Ginger syrup', 'Lime Juice', 'Seedlip Garden', 'Ritual Tequila Alternative', 'Dry Vermouth', 'Sloe Gin', 'Lemons'].map(kindFromName))
      .toEqual(['vodka', 'rye', 'bitters', 'liqueur', null, null, 'zero', 'zero', 'fortified', 'gin', null]);
    expect(kindFromName('Pfeffer')).toBeUndefined();
  });
  it('guesses what it counts as, the closest first', () => {
    const say = (name: string, kind = kindFromName(name)) => countsAs(name, kind, all)?.name ?? null;
    expect(say('Corner Shop Vodka')).toBe('Vodka');
    expect(say('Corner Shop Tequila')).toBe('Tequila');
    expect(say('Corner Shop Blanco Tequila')).toBe('Tequila Blanco');
    expect(say('Small Batch', 'bourbon')).toBe('Bourbon Whiskey');
    expect(say('Lavender Syrup')).toBe('Syrups');
    expect(say('Blood Orange Juice')).toBe('Juices');
    expect(say('Grand Orange', 'liqueur')).toBe('Orange Liqueur');
  });
  it('never lets something without alcohol count as the real thing, and leaves the rest open', () => {
    expect(countsAs('Ritual Tequila Alternative', 'zero', all)).toBeNull();
    expect(countsAs('Pfeffer', undefined, all)).toBeNull();
    expect(countsAs('Gin', 'gin', all)).toBeNull();
  });
});
