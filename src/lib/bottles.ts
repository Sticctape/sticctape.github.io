// Bottles (/shelf/ and /bottles/). Contract: InventoryAPI README, "Bottles".
import { api, CREATE_TIMEOUT_MS, photo } from './api';

/** In shelf order; the ids are KINDS in streeter-api's src/bottles.ts. */
export const KINDS = [
  { id: 'bourbon', label: 'Bourbon' },
  { id: 'rye', label: 'Rye' },
  { id: 'scotch', label: 'Scotch' },
  { id: 'whiskey', label: 'Other whiskey' },
  { id: 'gin', label: 'Gin' },
  { id: 'vodka', label: 'Vodka' },
  { id: 'rum', label: 'Rum' },
  { id: 'tequila', label: 'Tequila' },
  { id: 'mezcal', label: 'Mezcal' },
  { id: 'brandy', label: 'Brandy' },
  { id: 'liqueur', label: 'Liqueurs' },
  { id: 'amaro', label: 'Amari' },
  { id: 'fortified', label: 'Fortified wine' },
  { id: 'bitters', label: 'Bitters' },
  { id: 'zero', label: 'Non-alcoholic' },
  { id: 'other', label: 'Everything else' },
] as const;
export type BottleKind = (typeof KINDS)[number]['id'];

/** What anyone signed in may see. */
export interface ShelfBottle {
  /** Empty when all we know is the ingredient's name in Bar Assistant. */
  brand: string;
  name: string;
  kind: BottleKind;
  style: string | null;
  abv: number | null;
  photo: string | null;
}
export interface Bottle extends ShelfBottle {
  id: string;
  size_ml: number;
  /** Left in the bottle being poured from. Null: nobody has counted it yet. */
  level_ml: number | null;
  spares: number;
  counted_at: string | null;
  /** Drinks poured since it was last counted. Above 0, `level_ml` is the countdown's estimate. */
  pours: number;
  listed: boolean;
  /** `in_stock` is null when Bar Assistant could not be asked; `missing` when the ingredient was deleted there. */
  ingredient: { id: number; name: string; in_stock: boolean | null; missing: boolean } | null;
  suggestion: { id: number; name: string } | null;
  /** The change to Bar Assistant's stock worth asking about. */
  offer: 'in' | 'out' | null;
  /** How many to keep on hand; below it, it goes on the shopping list. Null: not watched. */
  target: number | null;
  price_cents: number | null;
  bought_on: string | null;
  upc: string | null;
  notes: string | null;
  version: number;
}
export interface OwnerShelf {
  bottles: Bottle[];
  stock_checked: boolean;
  can_mark: boolean;
  ba_url: string | null;
}
export interface BottleBody {
  brand: string;
  name: string;
  kind: BottleKind;
  style: string | null;
  abv: number | null;
  size_ml: number;
  spares?: number;
  target?: number | null;
  listed: boolean;
  ingredient_id?: number | null;
  price_cents: number | null;
  bought_on: string | null;
  upc: string | null;
  notes: string | null;
  /** Quarters, 0 to 4. New bottles only. */
  level?: number;
}

/** Bottles by kind, in shelf order, without the empty kinds. */
export function byKind<T extends { kind: string }>(bottles: T[]) {
  return KINDS.map(k => ({ ...k, bottles: bottles.filter(b => b.kind === k.id) })).filter(k => k.bottles.length);
}

/** Level in whole quarters, for the buttons. A bottle that isn't finished never shows as empty. */
export const quarters = (b: Pick<Bottle, 'level_ml' | 'size_ml'>) =>
  b.level_ml === null ? null : b.level_ml === 0 ? 0 : Math.max(1, Math.round(4 * b.level_ml / b.size_ml));

/** "about 40% left", in steps of 5 because no free pour is more exact than that. */
export function leftText(b: Pick<Bottle, 'level_ml' | 'size_ml'>) {
  if (b.level_ml === null) return 'not counted yet';
  if (b.level_ml === 0) return 'should be empty';
  const pct = Math.round(20 * b.level_ml / b.size_ml) * 5;
  return pct < 5 ? 'nearly empty' : `about ${pct}% left`;
}

/** What the recount page asks about: bottles poured from since the last count, most drinks first, then never counted ones. */
export function toRecount<T extends Pick<Bottle, 'pours' | 'level_ml' | 'ingredient'>>(bottles: T[]) {
  return [...bottles.filter(b => b.pours > 0).sort((a, b) => b.pours - a.pours), ...bottles.filter(b => b.level_ml === null && b.ingredient)];
}

const withPhoto = <T extends ShelfBottle>(b: T): T => ({ ...b, photo: photo(b.photo) });
/** These may change Bar Assistant too, one after another. */
export const STOCK_TIMEOUT_MS = 30_000;
const path = (id: string, rest = '') => `/bottles/${encodeURIComponent(id)}${rest}`;
const one = (p: Promise<{ bottle: Bottle }>) => p.then(r => withPhoto(r.bottle));

export const getShelf = (signal?: AbortSignal) => api<{ bottles: ShelfBottle[] }>('/shelf', { signal }).then(r => r.bottles.map(withPhoto));
export const listBottles = (signal?: AbortSignal) => api<OwnerShelf>('/bottles', { signal }).then(r => ({ ...r, bottles: r.bottles.map(b => withPhoto({ ...b, pours: b.pours ?? 0 })) }));
export const listIngredients = (signal?: AbortSignal) => api<{ ingredients: { id: number; name: string }[] }>('/bottles/ingredients', { signal }).then(r => r.ingredients);
export const createBottle = (body: BottleBody) => one(api('/bottles', { method: 'POST', body, timeoutMs: CREATE_TIMEOUT_MS }));
export const saveBottle = (id: string, version: number, body: Partial<BottleBody>) => one(api(path(id), { method: 'PATCH', body: { ...body, version }, timeoutMs: STOCK_TIMEOUT_MS }));
export const deleteBottle = (id: string) => api<{ ok: true }>(path(id), { method: 'DELETE' });
export const setLevel = (id: string, level: number) => one(api(path(id, '/level'), { method: 'POST', body: { level }, timeoutMs: STOCK_TIMEOUT_MS }));
/** The countdown's level looks right: starts its count over without changing it. */
export const confirmLevel = (id: string) => one(api(path(id, '/level'), { method: 'POST', body: { confirm: true }, timeoutMs: STOCK_TIMEOUT_MS }));
export const openSpare = (id: string) => one(api(path(id, '/level'), { method: 'POST', body: { open_spare: true }, timeoutMs: STOCK_TIMEOUT_MS }));
export const markStock = (id: string, in_stock: boolean) => one(api(path(id, '/stock'), { method: 'POST', body: { in_stock }, timeoutMs: STOCK_TIMEOUT_MS }));
export const uploadPhoto = (id: string, blob: Blob) => one(api(path(id, '/photo'), { method: 'POST', body: blob }));
export const removePhoto = (id: string) => one(api(path(id, '/photo'), { method: 'DELETE' }));

const PHOTO_BOX = 1000; // px
/** Shrinks a photo in the browser, so a 12 megapixel phone picture never reaches the shelf page. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_BOX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const g = canvas.getContext('2d')!;
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const encode = (type: string) => new Promise<Blob | null>(done => { canvas.toBlob(done, type, 0.85); });
  const webp = await encode('image/webp');
  if (webp?.type === 'image/webp') return webp;
  // Safari can't write WebP. JPEG has no transparency, so a cut-out bottle goes on white.
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const jpeg = await encode('image/jpeg');
  if (!jpeg) throw new Error('Could not encode the photo');
  return jpeg;
}
