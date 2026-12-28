// Owner side of party menus (/api/v2/parties). Contract: InventoryAPI README, "Party menus".
import { api, CREATE_TIMEOUT_MS, photo } from './api';
import type { PartyInfo, PartyTheme } from './types';

export interface PartySummary extends PartyInfo {
  id: string;
  listed: boolean;
  drinks: number;
  updated_at: string;
}
export interface PartyDrink {
  slug: string;
  name: string;
  blurb: string | null;
  thumb: string | null;
  placeholder: string | null;
  /** Null when Bar Assistant could not be asked. */
  in_stock: boolean | null;
  /** No longer in the library: guests don't see it. */
  missing: boolean;
}
export interface Party extends PartySummary {
  stock_checked: boolean;
  sections: { name: string; items: PartyDrink[] }[];
}
export interface PartyBody {
  name: string;
  slug?: string;
  tagline: string | null;
  theme: PartyTheme;
  starts_on: string | null;
  ends_on: string | null;
  listed: boolean;
  sections: { name: string; items: { slug: string; blurb: string | null }[] }[];
}

const path = (id: string) => `/parties/${encodeURIComponent(id)}`;
const withPhotos = ({ party }: { party: Party }): Party => ({
  ...party,
  sections: party.sections.map(s => ({ ...s, items: s.items.map(i => ({ ...i, thumb: photo(i.thumb) })) })),
});

export const listParties = (signal?: AbortSignal) => api<{ parties: PartySummary[] }>('/parties', { signal }).then(r => r.parties);
export const getParty = (id: string, signal?: AbortSignal) => api<{ party: Party }>(path(id), { signal }).then(withPhotos);
export const createParty = (body: PartyBody) => api<{ party: Party }>('/parties', { method: 'POST', body, timeoutMs: CREATE_TIMEOUT_MS }).then(withPhotos);
export const saveParty = (id: string, version: number, body: PartyBody) =>
  api<{ party: Party }>(path(id), { method: 'PATCH', body: { ...body, version } }).then(withPhotos);
export const setPartyLive = (id: string, live: boolean) =>
  api<{ parties: PartySummary[] }>(`${path(id)}/live`, { method: 'POST', body: { live } }).then(r => r.parties);
export const deleteParty = (id: string) => api<{ ok: true }>(path(id), { method: 'DELETE' });
