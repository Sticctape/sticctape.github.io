// The order being put together on a kiosk. Pure helpers, no DOM and no requests. It only ever lives in memory:
// nothing one guest picks or types is stored on the tablet.
import { keepOffered, optionLines, toOrder, type DrinkOptions } from './options';
import type { NewItem } from './pos-types';
import type { Menu, MenuItem } from './types';

export interface KioskItem { slug: string; name: string; options: DrinkOptions | null }

export const findDrink = (menu: Menu, slug: string): MenuItem | undefined =>
  menu.categories.flatMap(c => c.items).find(i => i.cocktail?.slug === slug);

/** What POST /kiosk/rounds takes. The one note a guest can leave goes on every drink, so it can't be missed on any. */
export const toItems = (items: KioskItem[], notes: string): NewItem[] => items.map(i => ({
  type: 'menu', cocktail: i.slug, ...(i.options ? { options: toOrder(i.options) } : {}), ...(notes ? { notes } : {}),
}));

/** Fits an order to the menu as it is now: drinks that left it are dropped, changes it stopped offering are undone. */
export function fitToMenu(items: KioskItem[], menu: Menu) {
  const kept: KioskItem[] = [];
  const gone: string[] = [];
  const reset: string[] = [];
  for (const i of items) {
    const d = findDrink(menu, i.slug);
    if (!d) { gone.push(i.name); continue; }
    const options = keepOffered(i.options, d.options);
    if (optionLines(options).length < optionLines(i.options).length) reset.push(i.name);
    kept.push({ ...i, options });
  }
  return { items: kept, gone, reset };
}

export const IDLE_WARN_MS = 45_000;
export const IDLE_CLEAR_MS = 60_000;

/** What to do after nobody touched the screen for this long. */
export const idleStep = (ms: number): 'wait' | 'warn' | 'clear' => (ms >= IDLE_CLEAR_MS ? 'clear' : ms >= IDLE_WARN_MS ? 'warn' : 'wait');

/** "Final Ward", "Final Ward and Painkiller", "A, B and C". */
export const listNames = (names: string[]) => {
  const n = [...new Set(names)];
  return n.length < 2 ? n[0] ?? '' : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};
