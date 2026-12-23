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
export interface OptionsPage {
  on: boolean;
  party: { name: string } | null;
  categories: { name: string; items: OptionsDrink[] }[];
}

export const ALL_DRINKS = '*';

export const getOptions = () => api<OptionsPage>('/options').then((p): OptionsPage => ({
  ...p, categories: p.categories.map(c => ({ ...c, items: c.items.map(i => ({ ...i, thumb: photo(i.thumb) })) })),
}));
export const switchOptions = (cocktail_id: string, on: boolean) => api<{ ok: true }>('/options', { method: 'POST', body: { cocktail_id, on } });
