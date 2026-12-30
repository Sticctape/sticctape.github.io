// The words on a menu card, besides the drink's name and what is in it. No DOM in here, so it can be tested.
import type { Menu, MenuItem } from './types';

/** The allergy note in a drink's description, like "Contains egg and dairy." Null when there is none. */
export function allergyNote(description: string | null | undefined): string | null {
  const sentences = description?.match(/\S.*?(?:[.!?](?=[\s*_]|$)|$)/gm) ?? [];
  return sentences.filter(s => /\bcontains?\b|\ballerg/i.test(s)).map(s => s.replace(/[*_]+/g, '').trim()).join(' ') || null;
}

/**
 * A card says what is in the drink, and the story stays on the drink's own page. Two things still go on the card: the line
 * the owner wrote for it on a seasonal or party menu, and an allergy note, because guests can order without opening the page.
 * On Bar Assistant's own menu a drink's description is just its ingredients again, so that one is never used.
 */
export function cardText(menu: Menu, item: MenuItem): { line: string | null; allergy: string | null } {
  const line = (menu.party && item.description) || null;
  const allergy = allergyNote(item.cocktail?.description);
  return { line, allergy: allergy && line?.includes(allergy) ? null : allergy };
}
