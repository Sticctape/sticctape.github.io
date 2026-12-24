import { beforeEach, describe, expect, it } from 'vitest';
import { keepOffered, optionLines, saneOptions, toOrder, type DrinkOptions, type Offer } from '../src/lib/options';

const offer: Offer = { less_sweet: true, lighter: true, stronger: true, base: 'Rye', swaps: ['Vida Mezcal', 'Citadelle Gin'] };
const all: DrinkOptions = { sweet: 'less', strength: 'stronger', base: { name: 'Vida Mezcal', from: 'Rye' } };

describe('drink options', () => {
  it('reads as one line per change', () => {
    expect(optionLines(all)).toEqual(['Less sweet', 'Stronger', 'Vida Mezcal instead of Rye']);
    expect(optionLines(null)).toEqual([]);
    expect(optionLines(undefined)).toEqual([]); // an older API
  });
  it('sends only what was changed', () => {
    expect(toOrder(all)).toEqual({ sweet: 'less', strength: 'stronger', base: 'Vida Mezcal' });
    expect(toOrder({ sweet: null, strength: 'lighter', base: null })).toEqual({ strength: 'lighter' });
  });
  it('drops what is not offered anymore and keeps the rest', () => {
    expect(keepOffered(all, offer)).toEqual(all);
    expect(keepOffered(all, { ...offer, swaps: ['Citadelle Gin'] })).toEqual({ ...all, base: null });
    expect(keepOffered(all, { less_sweet: false, lighter: false, stronger: false, base: null, swaps: [] })).toBeNull();
    expect(keepOffered(all, null)).toBeNull();
  });
  it('trusts nothing it finds on the device', () => {
    for (const bad of [undefined, null, 'less', {}, { sweet: 'more', strength: 5, base: 'gin' }, { base: { name: 1, from: 'Rye' } }]) expect(saneOptions(bad)).toBeNull();
    expect(saneOptions({ ...all, extra: 1 })).toEqual(all);
  });
});

describe('in the round', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) } });
  });
  it('travels with the drink, its copy and the order, and a change makes it a new round', async () => {
    const cart = await import('../src/lib/cart');
    cart.addMenuItem({ slug: 'final-ward', name: 'Final Ward' }, { options: all });
    const key = cart.cartItems()[0]!.key;
    cart.duplicateItem(key);
    const sent = { type: 'menu', cocktail: 'final-ward', options: toOrder(all) };
    expect(cart.toNewItems()).toEqual([sent, sent]);
    const idem = cart.idempotencyKey();
    expect(cart.idempotencyKey()).toBe(idem);
    cart.replaceOptions(key, null);
    expect(cart.toNewItems()).toEqual([{ type: 'menu', cocktail: 'final-ward' }, sent]);
    expect(cart.idempotencyKey()).not.toBe(idem);
  });
});
