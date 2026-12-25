// Best next bottle (/api/v2/unlocks). Contract: InventoryAPI README, "Best next bottle".
import { api, photo } from './api';

export type Source = 'ours' | 'books';
export type BottleType = 'spirit' | 'liqueur' | 'wine' | 'bitters' | 'other';

export interface Bottle {
  key: string;
  label: string;
  type: BottleType | null;
  /** Something on the shelf with nearly the same name: maybe the same bottle entered twice. */
  similar?: string;
}
/** Ours has a slug and maybe a photo, the books have a citation and things to make first. */
export interface UnlockedDrink {
  name: string;
  pick_up: string[];
  slug?: string;
  thumb?: string | null;
  placeholder?: string | null;
  citation?: string;
  make?: string[];
}
export interface BottleUnlock extends Bottle { unlocks: number; drinks: UnlockedDrink[] }
export interface PairUnlock { bottles: Bottle[]; unlocks: number; only_together: number; drinks: UnlockedDrink[] }
export interface StepUnlock extends BottleUnlock { running_total: number }
export interface Unlocks {
  source: Source;
  /** Old numbers, because the book service can't be reached. */
  stale: boolean;
  as_of: string | null;
  drinks_total: number;
  makeable_now: number;
  shelf_count: number;
  unknown_shelf: string[];
  hidden: { key: string; label: string }[];
  /** Names for the what-if suggestions. */
  bottles: string[];
  singles: BottleUnlock[];
  pairs: PairUnlock[];
  next_three: StepUnlock[];
  /** Ours only: recipes the API has not read yet (it reads a few per visit), so counts can be a little low. */
  recipes_unread?: number;
}
export interface WhatIfSide extends BottleUnlock { on_shelf: boolean }
export interface WhatIf { asked: string; ours: WhatIfSide | null; books: WhatIfSide | null; books_offline: boolean; recipes_unread?: number }
export interface BringItem { label: string; type: BottleType | null; source: Source; unlocks: number; drinks: { name: string; slug: string | null }[] }

// The books list kinds in lower case ("sweet vermouth"), Bar Assistant doesn't.
const cap = <T extends { label: string }>(b: T): T => ({ ...b, label: b.label.charAt(0).toUpperCase() + b.label.slice(1) });
const photos = <T extends { label: string; drinks: UnlockedDrink[] }>(b: T): T => ({ ...cap(b), drinks: b.drinks.map(d => ({ ...d, thumb: photo(d.thumb) })) });

/** The first visit after a change reads every recipe and the books, which takes a while. */
const SLOW_MS = 45_000;

export const getUnlocks = (q: { source: Source; types: BottleType[]; groceries: boolean }, signal?: AbortSignal) =>
  api<Unlocks>(`/unlocks?source=${q.source}&types=${q.types.join(',')}${q.groceries ? '&groceries=1' : ''}`, { signal, timeoutMs: SLOW_MS })
    .then(r => ({ ...r, singles: r.singles.map(photos), pairs: r.pairs.map(p => ({ ...p, bottles: p.bottles.map(cap), drinks: p.drinks.map(d => ({ ...d, thumb: photo(d.thumb) })) })), next_three: r.next_three.map(photos) }));
export const whatIf = (bottle: string, groceries: boolean, signal?: AbortSignal) =>
  api<WhatIf>(`/unlocks/what-if?bottle=${encodeURIComponent(bottle)}${groceries ? '&groceries=1' : ''}`, { signal, timeoutMs: SLOW_MS })
    .then(r => ({ ...r, ours: r.ours && photos(r.ours), books: r.books && cap(r.books) }));
export const setHidden = (source: Source, b: { key: string; label: string }, hidden: boolean) =>
  api<{ ok: true }>('/unlocks/hidden', { method: 'POST', body: { source, key: b.key, label: b.label, hidden } });
export const getBringList = (signal?: AbortSignal) => api<{ items: BringItem[] }>('/unlocks/bring', { signal, timeoutMs: SLOW_MS }).then(r => r.items.map(cap));
