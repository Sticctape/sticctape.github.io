import { describe, expect, it } from 'vitest';
import { allergyNote, allergyText, cardText } from '../src/lib/menu-text';
import type { Menu, MenuItem } from '../src/lib/types';

const STORY = 'Gin, genepy and lime under a white cacao foam. An evergreen with snow on it, descended from the Last Word.';
const RECIPE = '\n\n**White cacao foam**\n\nMakes one load.\n\n1. Stir together 3 oz egg whites and 3/4 oz simple syrup. Don\'t whip it.\n2. Fine strain into the whipper.';

describe('allergyNote', () => {
  it('takes the note out of a long description', () => {
    expect(allergyNote(`${STORY} Contains egg and dairy.${RECIPE}`)).toBe('Contains egg and dairy.');
    expect(allergyNote(`${STORY} Contains sulfites`)).toBe('Contains sulfites');
  });
  it('is not there without one', () => {
    for (const text of [null, undefined, '', '   ', STORY, STORY + RECIPE]) expect(allergyNote(text)).toBeNull();
  });
  it('reads the other ways to write one', () => {
    expect(allergyNote('**Contains nuts.** Nutty.')).toBe('Contains nuts.');
    expect(allergyNote('CONTAINS EGG\n\nShaken hard.')).toBe('CONTAINS EGG');
    expect(allergyNote('Creamy. May contain nuts! Serve cold.')).toBe('May contain nuts!');
    expect(allergyNote('The foam contains egg white. Shake it.')).toBe('The foam contains egg white.');
    expect(allergyNote('Smoky.\r\nAllergens: egg, dairy.\r\nServe cold.')).toBe('Allergens: egg, dairy.');
    expect(allergyNote('Contains 0.5 oz egg white. Shake it.')).toBe('Contains 0.5 oz egg white.');
  });
  it('finds it behind any Markdown mark', () => {
    for (const mark of ['*', '_', '**', '__']) {
      expect(allergyNote(`${STORY} ${mark}Contains egg and dairy.${mark}`)).toBe('Contains egg and dairy.');
      expect(allergyNote(`${STORY}\n\n${mark}Allergens:${mark} egg, dairy`)).toBe('Allergens: egg, dairy');
    }
  });
  it('never shows half a list', () => {
    expect(allergyNote('Contains egg,\ndairy and tree nuts.')).toBe('Contains egg, dairy and tree nuts.');
    expect(allergyNote('Creamy.\r\n\r\nContains:\r\n- egg\r\n- dairy\r\n\r\nServe cold.')).toBe('Contains: egg, dairy');
    expect(allergyNote('**Contains:**\n\n* egg\n* dairy\n\nServe cold.')).toBe('Contains: egg, dairy');
    expect(allergyNote('## Allergens\n\nEgg, dairy, tree nuts\n\nServe cold.')).toBe('Allergens: Egg, dairy, tree nuts');
    expect(allergyNote('Contains nuts (e.g. almond) and dairy. Rich.')).toBe('Contains nuts (e.g. almond) and dairy.');
    expect(allergyNote('Contains raw egg, St. Elizabeth Allspice Dram and walnuts. Rich.')).toBe('Contains raw egg, St. Elizabeth Allspice Dram and walnuts.');
  });
  it('keeps every note when there are two', () => {
    expect(allergyNote('Contains egg. Frothy. Contains almond.')).toBe('Contains egg. Contains almond.');
  });
});

describe('cardText', () => {
  const item = (description: string | null, library: string | null) =>
    ({ type: 'cocktail', id: 1, slug: 'a', name: 'A', description, price: null, cocktail: { description: library, ingredients: [] } }) as unknown as MenuItem;
  const party = { party: { slug: 'nye' }, categories: [] } as unknown as Menu;
  const regular = { party: null, categories: [] } as unknown as Menu;

  it('leaves the library description off, but not its allergy note', () => {
    for (const menu of [party, regular]) {
      expect(cardText(menu, item(null, STORY))).toEqual({ line: null, allergy: null });
      expect(cardText(menu, item(null, `${STORY} Contains egg.`))).toEqual({ line: null, allergy: 'Contains egg.' });
    }
  });
  it('shows the line the owner wrote on a seasonal or party menu', () => {
    expect(cardText(party, item('Bubbles at midnight.', `${STORY} Contains egg.`))).toEqual({ line: 'Bubbles at midnight.', allergy: 'Contains egg.' });
    expect(cardText(party, item('Bubbles. Contains egg.', 'Contains egg.'))).toEqual({ line: 'Bubbles. Contains egg.', allergy: null });
  });
  it('keeps only the allergy notes for the home page, the owner\'s own included', () => {
    expect(allergyText(party, item('Bubbles at midnight.', `${STORY} Contains egg.`))).toEqual({ line: null, allergy: 'Contains egg.' });
    expect(allergyText(party, item('Bubbles. Contains egg.', 'Contains egg.'))).toEqual({ line: null, allergy: 'Contains egg.' });
    expect(allergyText(party, item('Now with peanuts. Contains nuts.', 'Contains egg.'))).toEqual({ line: null, allergy: 'Contains nuts. Contains egg.' });
    expect(allergyText(party, item(null, STORY))).toEqual({ line: null, allergy: null });
  });
  it('does not list the ingredients twice on Bar Assistant\'s own menu', () => {
    expect(cardText(regular, item('Gin, Lime juice', null))).toEqual({ line: null, allergy: null });
  });
});
