// Shapes returned by the streeter-api Worker (see InventoryAPI/src/views.ts and orders.ts).

import type { Offer } from './options';

export type Role = 'owner' | 'staff' | 'friend' | 'customer';

export interface Ingredient {
  name: string;
  optional: boolean;
  amount?: number | null;
  amount_max?: number | null;
  units?: string | null;
  note?: string | null;
}

export interface Cocktail {
  slug: string;
  name: string;
  description: string | null;
  // Photos are served by the API: /api/v2/photos/<slug>/<id>-<version> (full size) and .../thumb (~400px webp).
  image: string | null;
  thumb: string | null;
  placeholder: string | null; // Bar Assistant ThumbHash, base64
  tags: string[];
  in_stock: boolean; // the bar can make it right now
  ingredients: Ingredient[];
  // Only present for friend / staff / owner:
  instructions?: string | null;
  garnish?: string | null;
  glass?: string | null;
  method?: string | null;
  dilution_percentage?: number | null; // water the method adds, % of volume
  abv?: number | null;
  year?: number | null;
  author?: string | null;
}

export interface Bar {
  name: string | null;
  subtitle: string | null;
  description: string | null;
  open: boolean;
  opened_at: string | null;
  // POS v2 (BarState). Optional so an older API still type-checks.
  night_id?: string | null;
  paused?: boolean;
  pause_message?: string | null;
  eighty_six?: string[];
  /** The seasonal or party menu that is on tonight. Null: Bar Assistant's own. Undefined with an older API. */
  party?: PartyInfo | null;
  /** Guests may also order what isn't on tonight's menu, as long as the bar can make it. Undefined with an older API. */
  off_menu?: boolean;
  /** The song on the owner's Spotify. Null while the bar is closed or nothing is playing; undefined when signed out. */
  now_playing?: Song | null;
}

export interface Song {
  title: string;
  artists: string;
  album: string;
  art: string | null;
  url: string;
}

export type PartyTheme = 'house' | 'spring' | 'summer' | 'fall' | 'winter' | 'nye' | 'tiki' | 'spooky';
/** A season stays on until another one takes over. A party goes on top of it for the night. */
export type PartyKind = 'party' | 'season';

export interface PartyInfo {
  slug: string;
  kind: PartyKind;
  name: string;
  tagline: string | null;
  theme: PartyTheme;
  starts_on: string | null; // YYYY-MM-DD
  ends_on: string | null;
  /** It is tonight's menu: guests can order from it. */
  live: boolean;
  version: number;
}

export interface MenuItem {
  type: string;
  id: number | string | null;
  slug: string | null;
  name: string;
  description: string | null;
  price: unknown;
  cocktail: Cocktail | null;
  /** POS v2: out of stock tonight. Still listed, greyed "Out tonight", cannot be ordered. */
  eighty_six?: boolean;
  /** What guests may change about it. Null: nothing. Undefined with an older API. */
  options?: Offer | null;
}

export interface Menu {
  updated_at: string | null;
  /** Set when this is a seasonal or party menu. */
  party?: PartyInfo | null;
  categories: { name: string; items: MenuItem[] }[];
}

export interface CocktailPage {
  data: Cocktail[];
  /** `preview`: a few drinks for a visitor who isn't signed in, whatever was asked for. `total` still counts them all. */
  meta: { page: number; last_page: number; total: number | null; preview?: boolean };
}

export const SPEC_ROLES: Role[] = ['owner', 'staff', 'friend'];
export const ORDER_ROLES: Role[] = ['owner', 'staff', 'friend', 'customer'];
export const QUEUE_ROLES: Role[] = ['owner', 'staff'];
