// POS v2 types. Mirrors /mnt/project-files/pos/pos-api-contract.md (keep in sync with streeter-api).
import type { DrinkOptions, toOrder } from './options';
import type { PartyInfo } from './types';

export type ItemStatus = 'received' | 'making' | 'needs_reply' | 'ready' | 'completed' | 'declined' | 'cancelled';
export const OPEN_ITEM_STATUSES: ItemStatus[] = ['received', 'needs_reply', 'making', 'ready'];

/** Guest-facing wording for each status. */
export const STATUS_LABEL: Record<ItemStatus, string> = {
  received: 'Received',
  making: 'In the works',
  needs_reply: 'Bartender has a question',
  ready: 'Ready - come grab it',
  completed: 'Enjoyed',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export const BASES = ['gin', 'whiskey', 'rum', 'tequila', 'mezcal', 'vodka', 'brandy', 'surprise', 'none'] as const;
export const VIBES = ['citrusy', 'boozy', 'sweet', 'bitter', 'tiki', 'smoky', 'herbal', 'fizzy', 'creamy', 'fruity', 'spicy'] as const;
export type Base = (typeof BASES)[number];
export type Vibe = (typeof VIBES)[number];

export interface Tab {
  id: string;
  name: string;
  code: string; // 4 chars, shown as #K7QD
  has_pin: boolean;
  banned: boolean;
  kiosk?: boolean;
  created_at: string;
  drinks_tonight: number;
}

export interface CustomSpec {
  base: Base | null;
  vibes: Vibe[];
  strength: 'light' | 'normal' | 'strong' | null;
  avoid: string; // <=120
  description: string; // <=280
  bartenders_choice: boolean;
  no_alcohol: boolean;
}

export interface ItemMessage { from: 'bar' | 'guest'; body: string; at: string }

export interface Item {
  id: string;
  round_id: string;
  type: 'menu' | 'custom';
  cocktail_slug: string | null;
  cocktail_name: string;
  custom: CustomSpec | null;
  /** Undefined with an older API. */
  options?: DrinkOptions | null;
  made_slug: string | null;
  made_name: string | null;
  for_name: string | null;
  notes: string;
  status: ItemStatus;
  status_reason: string | null;
  version: number;
  rating: -1 | 0 | 1;
  messages: ItemMessage[];
  ba_cocktail_id: number | null;
  created_at: string;
  updated_at: string;
  ready_at: string | null;
  completed_at: string | null;
}

/** `kiosk`: ordered on the tablet by the bar, so no phone hears about it. Undefined with an older API. */
export interface RoundTab { id: string; name: string; code: string; drinks_tonight: number; kiosk?: boolean }
export interface Round { id: string; night_id: string; tab: RoundTab; priority: boolean; created_at: string; items: Item[] }

export interface BarState {
  open: boolean;
  night_id: string | null;
  opened_at: string | null;
  paused: boolean;
  pause_message: string | null;
  eighty_six: string[];
  party?: PartyInfo | null;
  /** Undefined with an older API. */
  off_menu?: boolean;
}

export type NewItem =
  | { type: 'menu'; cocktail: string; options?: ReturnType<typeof toOrder>; for_name?: string; notes?: string }
  | { type: 'custom'; custom: CustomSpec; for_name?: string; notes?: string };

export interface MyRounds {
  tab: Tab;
  open: Round[];
  history: { night_id: string; opened_at: string; rounds: Round[] }[];
}

export interface ReceiptSums {
  subtotal: number;
  tax_label: string;
  tax: number;
  tip_label: string;
  tip: number;
  total: number;
  footer: string[];
}
export interface Receipt extends ReceiptSums {
  tab: Tab;
  night: { id: string; opened_at: string } | null;
  lines: { name: string; for_name: string | null; qty: number; price: number }[];
}
/** Everybody's drinks of one night. Owner only: it has what they cost to pour. */
export interface PartyReceipt extends ReceiptSums {
  night: { id: string; opened_at: string; closed_at: string | null };
  lines: { name: string; qty: number; price: number; cost: number | null }[]; // cost: of all of them together
  tabs: { name: string; qty: number; total: number }[];
  /** `unknown`: drinks without a recipe. The names are the bottles counted at what was paid, at Bar Assistant's price, and at a guess. */
  cost: { total: number; unknown: number; paid: string[]; listed: string[]; guessed: string[] };
}

/** An ingredient poured tonight with one pour or less left, by the countdown. Staff only. */
export interface LowStock { name: string; empty: boolean }
export interface QueueV2 { bar: BarState; open: Round[]; done: Round[]; low?: LowStock[] }

export interface NightSummary { id: string; opened_at: string; closed_at: string | null; items_completed: number; tabs: number }
export interface NightStats {
  night: NightSummary;
  totals: { rounds: number; items: number; completed: number; declined: number; cancelled: number; customs: number };
  avg_make_seconds: number | null;
  top_drinks: { name: string; count: number }[];
  top_tabs: { name: string; code: string; count: number }[];
  by_hour: { hour: string | number; count: number }[]; // API: ISO start of the UTC hour
}

/** Realtime events on the queue socket. Unknown events mean "refetch". */
export type QueueEventV2 =
  | { type: 'round.created'; round: Round }
  | { type: 'round.updated'; round: Round }
  | { type: 'item.updated'; item: Item; round_id: string }
  | { type: 'bar.updated'; bar: BarState }
  | { type: 'stock.updated'; low: LowStock[] };
