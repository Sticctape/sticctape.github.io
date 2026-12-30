// Shortcuts for getting the bar into a state through the API, so a spec can start where its story starts.
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { ApiAnswer, Role, Stack } from './stack.ts';

/** Open the bar for the night. */
export async function openBar(stack: Stack): Promise<void> {
  const r = await stack.api('/bar/open', { method: 'POST', as: 'staff' });
  expect(r.status, r.text).toBeLessThan(300);
}

/** The address in the QR code of a menu (tonight's without a slug), as it is right now. */
export async function scanAddress(stack: Stack, slug?: string): Promise<string> {
  const r = await stack.api<{ on: boolean; code: string }>('/guest-link', { as: 'staff' });
  expect(r.body, r.text).toEqual({ on: true, code: expect.stringMatching(/^[0-9a-f]{24}$/) });
  return `https://streeter.cc/menu/?${slug ? `m=${slug}&` : ''}signin#g=${r.body.code}`;
}

export interface NewBottle {
  brand: string; name: string; kind: string; size_ml?: number;
  /** 0 to 4 quarters, or null for "not counted". Default 4 (full). */
  level?: number | null;
  spares?: number;
  /** Name of the Bar Assistant ingredient it is linked to. Without it the bottle is not linked. */
  ingredient?: string;
  [field: string]: unknown;
}
export interface Bottle { id: string; brand: string; name: string; level_ml: number | null; spares: number; version: number; [field: string]: unknown }

/** Add a bottle to the owner's shelf. */
export async function addBottle(stack: Stack, bottle: NewBottle): Promise<Bottle> {
  const { ingredient, ...rest } = bottle;
  const known = ingredient === undefined ? undefined : stack.ba.ingredients.find(i => i.name === ingredient);
  if (ingredient !== undefined && !known) throw new Error(`The fake Bar Assistant has no ingredient "${ingredient}"`);
  const r = await stack.api<{ bottle: Bottle }>('/bottles', {
    method: 'POST', as: 'owner', body: { size_ml: 750, level: 4, spares: 0, ...rest, ...(known ? { ingredient_id: known.id } : {}) },
  });
  expect(r.status, r.text).toBe(201);
  return r.body.bottle;
}

export async function bottles(stack: Stack): Promise<Bottle[]> {
  return (await stack.api<{ bottles: Bottle[] }>('/bottles', { as: 'owner' })).body.bottles;
}

/** What is left in each open bottle, in ml, by "Brand Name". */
export async function bottleLevels(stack: Stack): Promise<Record<string, number | null>> {
  return Object.fromEntries((await bottles(stack)).map(b => [`${b.brand} ${b.name}`, b.level_ml]));
}

/** One drink in a round: a menu slug, or the full item the API takes. */
export type OrderItem = string | Record<string, unknown>;

export interface Guest {
  key: string;
  code: string;
  as: Role;
  /** Send a round and return the raw answer (for refusals too). */
  send(items: OrderItem[], idempotencyKey?: string): Promise<ApiAnswer<any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Send a round that must be accepted. Returns its drinks. */
  order(...items: OrderItem[]): Promise<{ id: string; version: number; [field: string]: any }[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** A guest with an open tab, ordering straight through the API. */
export async function newGuest(stack: Stack, name = 'Mike', as: Role = 'customer'): Promise<Guest> {
  const t = await stack.api('/tabs', { method: 'POST', as, body: { name } });
  expect(t.status, t.text).toBe(201);
  const send: Guest['send'] = (items, idempotencyKey = randomUUID()) => stack.api('/rounds', {
    method: 'POST', as, tab: t.body.tab_key, headers: { 'Idempotency-Key': idempotencyKey },
    body: { items: items.map(i => (typeof i === 'string' ? { type: 'menu', cocktail: i } : i)) },
  });
  return {
    key: t.body.tab_key, code: t.body.tab.code, as, send,
    order: async (...items) => {
      const r = await send(items);
      expect(r.status, r.text).toBe(201);
      return r.body.round.items;
    },
  };
}

/**
 * Press Undo on the bar queue. "All 3 ready" leaves one Undo for the whole round, and it is only there for ten seconds.
 * `label` picks one by its text when several are showing, for example "3 ready".
 */
export async function undo(queue: Page, label?: string | RegExp): Promise<void> {
  const item = queue.locator('.q-undo__item', label === undefined ? {} : { hasText: label }).last();
  await item.locator('.q-undo__btn').click();
}
