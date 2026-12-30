// The words on a menu card, besides the drink's name and what is in it. No DOM in here, so it can be tested.
import type { Menu, MenuItem } from './types';

const NOTE = /\bcontains?\b|\ballerg/i;
/** A heading over the list instead of the note itself: "Allergens", "Contains:". */
const LABEL = /:$|^(?:contains|allerg\w*(?: \w+)?)\W*$/i;
const SHORT_WORD = /^\W*(?:st|dr|mr|mrs|e\.g|i\.e|incl|approx|vs)\.$/i;

/** Cuts a paragraph where a full stop is followed by a capital or a number. When in doubt a sentence gets longer, not shorter. */
function sentences(paragraph: string): string[] {
  const out: string[][] = [[]];
  const words = paragraph.split(/\s+/).filter(Boolean);
  words.forEach((word, n) => {
    out[out.length - 1]!.push(word);
    if (/[.!?]["')\]]*$/.test(word) && !SHORT_WORD.test(word) && /^["'([]*[\p{Lu}\d]/u.test(words[n + 1] ?? '')) out.push([]);
  });
  return out.map(s => s.join(' ')).filter(Boolean);
}

/** The allergy note in a drink's description, like "Contains egg and dairy." Null when there is none. */
export function allergyNote(description: string | null | undefined): string | null {
  // Bar Assistant descriptions are Markdown: list items become a comma list, bold and italic marks go.
  const text = (description ?? '').split('\n').map(line => line.trim()).join('\n');
  const paragraphs = text.split(/\n{2,}/).map(p => p
    .replace(/^(?:#+|[-*+\u2022])\s+/, '')
    .replace(/([,:]?)\n[-*+\u2022]\s+/g, (_m, end: string) => `${end || ','} `)
    .replace(/[*_]+/g, '').trim());
  const notes = paragraphs.flatMap((p, n) => sentences(p).filter(s => NOTE.test(s))
    .map(s => (LABEL.test(s) && paragraphs[n + 1] ? `${s.replace(/\W+$/, '')}: ${paragraphs[n + 1]!.replace(/\s+/g, ' ')}` : s)));
  return notes.join(' ') || null;
}

/**
 * A card says what is in the drink, and the story stays on the drink's own page. Two things still go on the card: the line
 * the owner wrote for it on a seasonal or party menu, and an allergy note, because guests can order without opening the page.
 * On Bar Assistant's own menu a drink's description is the names of its ingredients again, so that one is never used.
 */
export function cardText(menu: Menu, item: MenuItem): { line: string | null; allergy: string | null } {
  const line = (menu.party && item.description) || null;
  const allergy = allergyNote(item.cocktail?.description);
  return { line, allergy: allergy && line?.includes(allergy) ? null : allergy };
}

/** For the small cards on the home page: no room for the owner's line, but an allergy note in it counts too. */
export function allergyText(menu: Menu, item: MenuItem): { line: null; allergy: string | null } {
  const { line, allergy } = cardText(menu, item);
  return { line: null, allergy: [allergyNote(line), allergy].filter(Boolean).join(' ') || null };
}
