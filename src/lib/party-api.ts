// Owner side of the seasonal and party menus (/api/v2/parties). Contract: InventoryAPI README, "Seasonal and party menus".
import { api, CREATE_TIMEOUT_MS, photo } from './api';
import type { PartyInfo, PartyKind, PartyTheme } from './types';

export interface PartySummary extends PartyInfo {
  id: string;
  /** Switched on. A season that is on is not tonight's menu (`live`) while a party is on. */
  on: boolean;
  /** A party that is on and goes off by itself the morning after its last day. */
  ends_itself: boolean;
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
  kind: PartyKind;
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
/** An API from before seasonal menus only knows parties, and one of them can be on. Without this its list looks empty. */
const complete = <T extends PartySummary>(p: T): T => ({ ...p, kind: p.kind ?? 'party', on: p.on ?? p.live, ends_itself: p.ends_itself ?? false });
const list = (r: { parties: PartySummary[] }) => r.parties.map(complete);
const withPhotos = ({ party }: { party: Party }): Party => ({
  ...complete(party),
  sections: party.sections.map(s => ({ ...s, items: s.items.map(i => ({ ...i, thumb: photo(i.thumb) })) })),
});

export const listParties = (signal?: AbortSignal) => api<{ parties: PartySummary[] }>('/parties', { signal }).then(list);
export const getParty = (id: string, signal?: AbortSignal) => api<{ party: Party }>(path(id), { signal }).then(withPhotos);
export const createParty = (body: PartyBody) => api<{ party: Party }>('/parties', { method: 'POST', body, timeoutMs: CREATE_TIMEOUT_MS }).then(withPhotos);
export const saveParty = (id: string, version: number, body: PartyBody) =>
  api<{ party: Party }>(path(id), { method: 'PATCH', body: { ...body, version } }).then(withPhotos);
export const setPartyLive = (id: string, live: boolean) =>
  api<{ parties: PartySummary[] }>(`${path(id)}/live`, { method: 'POST', body: { live } }).then(list);
export const deleteParty = (id: string) => api<{ ok: true }>(path(id), { method: 'DELETE' });
