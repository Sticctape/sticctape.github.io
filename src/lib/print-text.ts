// Words on the printed sheets. No DOM in here, so it can be tested.
import type { Menu } from './types';

export interface MenuLine { name: string; text: string | null; ingredients: string }
export interface MenuPart { name: string; lines: MenuLine[] }

const DESC_MAX = 150;

/** A party blurb fits as it is. Bar Assistant descriptions can run to paragraphs: keep the first sentence. */
export function shortText(raw: unknown, max = DESC_MAX): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t || null;
  const sentence = /^.{20,}?[.!?](?=\s)/.exec(t)?.[0];
  if (sentence && sentence.length <= max) return sentence;
  return `${t.slice(0, max - 3).replace(/\s+\S*$/, '').replace(/[,;:.\s-]+$/, '')}...`;
}

/** Names and ingredient names only. The owner's copy of a menu has amounts in it; none of them may reach a guest's card. */
export function menuParts(menu: Menu): MenuPart[] {
  return menu.categories.filter(c => c.items.length).map(c => ({
    name: c.name,
    lines: c.items.map(i => ({
      name: i.name,
      text: shortText(i.description ?? i.cocktail?.description),
      ingredients: (i.cocktail?.ingredients ?? []).filter(x => !x.optional).map(x => x.name).join(', '),
    })),
  }));
}

/** Cuts a menu into `pages` runs of roughly equal length. A section that is cut keeps its name on both sides. */
export function splitParts(parts: MenuPart[], pages: number): MenuPart[][] {
  const total = parts.reduce((n, p) => n + p.lines.length, 0);
  const out: MenuPart[][] = Array.from({ length: pages }, () => []);
  let n = 0;
  for (const p of parts) {
    for (const line of p.lines) {
      const page = out[Math.min(pages - 1, Math.floor((n++ * pages) / total))]!;
      const last = page[page.length - 1];
      if (last && last.name === p.name) last.lines.push(line);
      else page.push({ name: p.name, lines: [line] });
    }
  }
  return out.filter(p => p.length);
}

/**
 * Splits a run of block heights into `cols` columns, in order, keeping the tallest column as short as possible.
 * Returns the start of each column plus the end: [0, 3, 5] is blocks 0-2 and 3-4.
 */
export function cutColumns(heights: number[], cols: number): number[] {
  const fill = (cap: number) => {
    const cuts = [0];
    let sum = 0;
    heights.forEach((x, n) => {
      if (sum && sum + x > cap) {
        cuts.push(n);
        sum = 0;
      }
      sum += x;
    });
    return cuts;
  };
  let low = Math.max(0, ...heights);
  let high = heights.reduce((a, b) => a + b, 0);
  while (high - low > 0.5) {
    const mid = (low + high) / 2;
    if (fill(mid).length <= cols) high = mid; else low = mid;
  }
  const cuts = fill(high);
  while (cuts.length <= cols) cuts.push(heights.length);
  return cuts;
}
