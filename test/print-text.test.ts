import { describe, expect, it } from 'vitest';
import { cutColumns, menuParts, shortText, splitParts, type MenuPart } from '../src/lib/print-text';
import type { Menu } from '../src/lib/types';

const item = (name: string, extra = {}) => ({ type: 'cocktail', id: 1, slug: name, name, description: null, price: null, cocktail: null, ...extra });
const menu = (...categories: [string, ReturnType<typeof item>[]][]): Menu => ({ updated_at: null, categories: categories.map(([name, items]) => ({ name, items })) }) as Menu;

describe('menuParts', () => {
  it('carries names only, never amounts, notes, method or price', () => {
    const cocktail = {
      slug: 'final-ward', name: 'Final Ward', description: 'Sharp.', instructions: 'SECRET shake', garnish: 'SECRET cherry', method: 'SECRET', abv: 27.77,
      ingredients: [{ name: 'Rye', optional: false, amount: 0.77, units: 'oz', note: 'SECRET' }, { name: 'Mint', optional: true, amount: 6, units: 'leaves' }],
    };
    const parts = menuParts(menu(['Bar', [item('Final Ward', { cocktail, price: 12.34 })]], ['Empty', []]));
    expect(parts).toEqual([{ name: 'Bar', lines: [{ name: 'Final Ward', text: 'Sharp.', ingredients: 'Rye' }] }]);
    expect(JSON.stringify(parts)).not.toMatch(/SECRET|0\.77|27\.77|12\.34|oz|leaves/);
  });
  it('prefers the blurb over the library description and copes with a line that has neither', () => {
    const parts = menuParts(menu(['Bar', [item('A', { description: 'Blurb', cocktail: { description: 'Library', ingredients: [] } }), item('Lager')]]));
    expect(parts[0]!.lines).toEqual([{ name: 'A', text: 'Blurb', ingredients: '' }, { name: 'Lager', text: null, ingredients: '' }]);
  });
});

describe('shortText', () => {
  it('keeps short text and the first sentence of long text', () => {
    expect(shortText('Rye,  sharp\nand herbal.')).toBe('Rye, sharp and herbal.');
    expect(shortText(`A sharp little number from Detroit. ${'More history. '.repeat(20)}`)).toBe('A sharp little number from Detroit.');
  });
  it('cuts on a word when there is no usable sentence', () => {
    const t = shortText('word '.repeat(60))!;
    expect(t.length).toBeLessThanOrEqual(150);
    expect(t).toMatch(/word\.\.\.$/);
  });
  it('ignores anything that is not text', () => {
    expect(shortText({ html: 'x' })).toBeNull();
    expect(shortText('  ')).toBeNull();
  });
});

describe('splitParts', () => {
  const parts: MenuPart[] = [{ name: 'One', lines: ['a', 'b', 'c'] }, { name: 'Two', lines: ['d'] }].map(p => ({ name: p.name, lines: p.lines.map(name => ({ name, text: null, ingredients: '' })) }));
  const flat = (pages: MenuPart[][]) => pages.map(pg => pg.map(p => `${p.name}:${p.lines.map(l => l.name).join('')}`));
  it('keeps every drink, in order, with its section', () => {
    expect(flat(splitParts(parts, 1))).toEqual([['One:abc', 'Two:d']]);
    expect(flat(splitParts(parts, 2))).toEqual([['One:ab'], ['One:c', 'Two:d']]);
  });
});

describe('cutColumns', () => {
  it('balances the columns without changing the order', () => {
    expect(cutColumns([10, 10, 10, 10], 2)).toEqual([0, 2, 4]);
    expect(cutColumns([30, 10, 10, 10], 2)).toEqual([0, 1, 4]);
    expect(cutColumns([10, 10, 10, 10, 10], 3)).toEqual([0, 2, 4, 5]);
  });
  it('covers every block exactly once, whatever the numbers', () => {
    for (let n = 0; n < 40; n++) {
      const heights = Array.from({ length: n }, (_, i) => ((i * 37) % 23) + 1.3);
      for (const cols of [1, 2, 3]) {
        const cuts = cutColumns(heights, cols);
        expect(cuts).toHaveLength(cols + 1);
        expect(cuts[0]).toBe(0);
        expect(cuts[cols]).toBe(n);
        expect([...cuts].sort((a, b) => a - b)).toEqual(cuts);
      }
    }
  });
});
