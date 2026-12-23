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
  in_stock: boolean;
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
  /** The party whose menu is tonight's menu. Undefined with an older API. */
  party?: PartyInfo | null;
  /** The song on the owner's Spotify. Null while the bar is closed or nothing is playing; undefined with an older API. */
  now_playing?: Song | null;
}

export interface Song {
  title: string;
  artists: string;
  album: string;
  art: string | null;
  url: string;
}

export type PartyTheme = 'house' | 'nye' | 'tiki' | 'spooky' | 'winter';

export interface PartyInfo {
  slug: string;
  name: string;
  tagline: string | null;
  theme: PartyTheme;
  starts_on: string | null; // YYYY-MM-DD
  ends_on: string | null;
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
  /** Set when this is a party menu. */
  party?: PartyInfo | null;
  categories: { name: string; items: MenuItem[] }[];
}

export interface CocktailPage {
  data: Cocktail[];
  meta: { page: number; last_page: number; total: number | null };
}

export type OrderStatus = 'Received' | 'Making' | 'Ready' | 'Picked Up' | 'Declined' | 'Cancelled';

export interface Order {
  id: string;
  guest_name: string;
  cocktail_slug: string;
  cocktail_name: string;
  qty: number;
  notes: string;
  status: OrderStatus;
  status_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface QueueSnapshot {
  open: boolean;
  opened_at?: string;
  orders: { open: Order[]; done: Order[] };
}

export const SPEC_ROLES: Role[] = ['owner', 'staff', 'friend'];
export const ORDER_ROLES: Role[] = ['owner', 'staff', 'friend', 'customer'];
export const QUEUE_ROLES: Role[] = ['owner', 'staff'];
export const OPEN_STATUSES: OrderStatus[] = ['Received', 'Making', 'Ready'];
