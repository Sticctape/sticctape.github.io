// The shopping list (/shopping/, owner). Contract: InventoryAPI README, "Shopping list".
import { api, photo } from './api';
import type { BottleKind } from './bottles';

/** In the order a store is walked; the ids are SECTIONS in streeter-api's src/shopping.ts. */
export const SECTIONS = [
  { id: 'spirits', label: 'Spirits' },
  { id: 'liqueurs', label: 'Liqueurs and amari' },
  { id: 'wine', label: 'Vermouth and wine' },
  { id: 'bitters', label: 'Bitters' },
  { id: 'fresh', label: 'Fresh' },
  { id: 'mixers', label: 'Mixers and pantry' },
  { id: 'other', label: 'Everything else' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export interface ShoppingLine {
  id: string;
  /** Set for a bottle we keep a record of. */
  bottle_id: string | null;
  label: string;
  section: SectionId;
  ingredient_id: number | null;
  photo: string | null;
  size_ml: number | null;
  /** How many to get. */
  qty: number;
  /** How many it is short of its target. 0: it is here because someone asked for it. */
  need: number;
  have: number | null;
  /** What is in the open bottle: `have` leaves it out once it is nearly empty. */
  level_ml: number | null;
  target: number | null;
  note: string | null;
}
export interface Purchase { id: string; bottle_id: string | null; label: string; qty: number; new_bottle: boolean; bought_at: string }
export interface Watched { id: string; label: string; kind: BottleKind; have: number; target: number | null }
export interface Shopping {
  lines: ShoppingLine[];
  /** The last day's, newest first. */
  bought: Purchase[];
  /** Every bottle, for setting how many to keep. */
  bottles: Watched[];
}
export interface NewLine { label: string; qty?: number; section?: SectionId; note?: string; ingredient_id?: number }

const view = <T extends Shopping>(p: Promise<T>) => p.then(r => ({ ...r, lines: r.lines.map(l => ({ ...l, photo: photo(l.photo) })) }));
const path = (id: string) => `/shopping/${encodeURIComponent(id)}`;

export const getShopping = (signal?: AbortSignal) => view(api<Shopping>('/shopping', { signal }));
export const addLine = (body: NewLine) => view(api<Shopping & { line: string | null; already: boolean }>('/shopping', { method: 'POST', body }));
export const editLine = (id: string, body: { qty?: number; note?: string | null; label?: string; section?: SectionId }) => view(api<Shopping>(path(id), { method: 'PATCH', body }));
export const removeLine = (id: string) => view(api<Shopping>(path(id), { method: 'DELETE' }));
export const setTargets = (ids: string[], target: number | null) => view(api<Shopping>('/shopping/targets', { method: 'POST', body: { ids, target } }));
/** Send the same `op` again when a tap may not have arrived: it only counts once. */
export const buyLine = (op: string, line: string, qty: number) => view(api<Shopping>('/shopping/bought', { method: 'POST', body: { op, line, qty } }));
export const undoPurchase = (id: string) => view(api<Shopping>(`/shopping/bought/${encodeURIComponent(id)}`, { method: 'DELETE' }));

/** Lines by section, in store order, without the empty ones. */
export const bySection = <T extends { section: string }>(lines: T[]) =>
  SECTIONS.map(s => ({ ...s, lines: lines.filter(l => l.section === s.id) })).filter(s => s.lines.length);
