// Owner switches for drink options (/api/v2/options).
import { api, photo } from './api';
import type { Offer } from './options';

export interface OptionsDrink {
  id: string;
  slug: string;
  name: string;
  thumb: string | null;
  on: boolean;
  /** Null: nothing about this drink can be changed anyway. */
  offer: Offer | null;
}
/** A base spirit in stock. Off: guests can't swap it into anything. */
export interface SwapBottle { id: string; name: string; kind: string; on: boolean }
export interface OptionsPage {
  on: boolean;
  party: { name: string } | null;
  categories: { name: string; items: OptionsDrink[] }[];
  bottles: SwapBottle[];
}

export const ALL_DRINKS = '*';

export const getOptions = () => api<OptionsPage>('/options').then((p): OptionsPage => ({
  ...p, bottles: p.bottles ?? [], categories: p.categories.map(c => ({ ...c, items: c.items.map(i => ({ ...i, thumb: photo(i.thumb) })) })),
}));
const save = (body: object) => api<{ ok: true }>('/options', { method: 'POST', body });
export const switchOptions = (cocktail_id: string, on: boolean) => save({ cocktail_id, on });
export const switchBottle = (bottle_id: string, on: boolean) => save({ bottle_id, on });
