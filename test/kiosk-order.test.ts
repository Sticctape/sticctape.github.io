import { describe, expect, it } from 'vitest';
import { fitToMenu, idleStep, listNames, toItems, type KioskItem } from '../src/lib/kiosk-order';
import type { Offer } from '../src/lib/options';
import type { Menu } from '../src/lib/types';

const offer: Offer = { less_sweet: true, lighter: true, stronger: true, base: 'Rye', swaps: ['Vida Mezcal'] };
const menu = (drinks: Record<string, Offer | null>) => ({
  updated_at: null, categories: [{ name: 'All', items: Object.entries(drinks).map(([slug, options]) => ({ name: slug, cocktail: { slug, name: slug }, options })) }],
}) as unknown as Menu;
const ward: KioskItem = { slug: 'ward', name: 'Final Ward', options: { sweet: 'less', strength: null, base: { name: 'Vida Mezcal', from: 'Rye' } } };
const pain: KioskItem = { slug: 'pain', name: 'Painkiller', options: null };

describe('kiosk order', () => {
  it('sends slugs, only what was changed, and the note on every drink', () => {
    expect(toItems([ward, pain], 'No nuts')).toEqual([
      { type: 'menu', cocktail: 'ward', options: { sweet: 'less', base: 'Vida Mezcal' }, notes: 'No nuts' }, { type: 'menu', cocktail: 'pain', notes: 'No nuts' },
    ]);
    expect(toItems([pain], '')).toEqual([{ type: 'menu', cocktail: 'pain' }]);
  });
  it('follows the menu: gone drinks go, changes that are not offered anymore are undone', () => {
    expect(fitToMenu([ward, pain], menu({ ward: offer, pain: null }))).toEqual({ items: [ward, pain], gone: [], reset: [] });
    expect(fitToMenu([ward, pain], menu({ ward: { ...offer, swaps: [] } }))).toEqual({
      items: [{ ...ward, options: { sweet: 'less', strength: null, base: null } }], gone: ['Painkiller'], reset: ['Final Ward'],
    });
    expect(fitToMenu([ward], menu({ ward: null })).items[0]!.options).toBeNull();
  });
  it('asks at 45 seconds and clears at 60', () => {
    expect([0, 44_999, 45_000, 59_999, 60_000, 9e9].map(idleStep)).toEqual(['wait', 'wait', 'warn', 'warn', 'clear', 'clear']);
  });
  it('lists names once each', () => {
    expect([[], ['A'], ['A', 'A'], ['A', 'B'], ['A', 'B', 'C']].map(listNames)).toEqual(['', 'A', 'A', 'A and B', 'A, B and C']);
  });
});
