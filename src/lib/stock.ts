// The stock screen (/stock/): everything Bar Assistant knows, in or out. Contract: InventoryAPI README, "Stock".
import { api, CREATE_TIMEOUT_MS, photo } from './api';
import { KINDS, type BottleKind } from './bottles';

export interface StockBottle { id: string; label: string; size_ml: number; level_ml: number | null; spares: number }
export interface StockItem {
  id: number;
  name: string;
  in_stock: boolean;
  abv: number | null;
  /** The broader ingredients it is under in Bar Assistant, broadest first. */
  up: number[];
  /** Null: not a bottle, like juice or eggs. */
  kind: BottleKind | null;
  /** The broadest of `up`, by name: "Juices". */
  group: string | null;
  photo: string | null;
  /** Guests see it on the Shelf page while it is in stock. */
  on_shelf: boolean;
  /** The bottles we count that pour as this. Null for staff, who don't get to see those. */
  bottles: StockBottle[] | null;
}
export interface Stock {
  items: StockItem[];
  /** False when Bar Assistant is away and this is what it last said. */
  checked: boolean;
  can_mark: boolean;
  can_add: boolean;
  ba_url: string | null;
}
export interface NewItem { name: string; kind: BottleKind | null; abv: number | null; parent_id: number | null; in_stock: boolean; photo: string | null }

const withPhoto = (i: StockItem): StockItem => ({ ...i, photo: photo(i.photo) });
/** Marking waits for Bar Assistant, one change after another. */
const MARK_TIMEOUT_MS = 30_000;

export const getStock = (signal?: AbortSignal) => api<Stock>('/stock', { signal }).then(r => ({ ...r, items: r.items.map(withPhoto) }));
/** Answers with everything that changed: "Gin" goes out along with the last gin. */
export const markItem = (id: number, in_stock: boolean) =>
  api<{ items: StockItem[]; bottles: 'emptied' | 'restored' | 'full' | null }>(`/stock/${id}`, { method: 'POST', body: { in_stock }, timeoutMs: MARK_TIMEOUT_MS })
    .then(r => ({ ...r, items: r.items.map(withPhoto) }));
export const addItem = (body: NewItem) =>
  api<{ item: StockItem | null; id: number; in_stock: boolean; photo_saved: boolean }>('/stock', { method: 'POST', body, timeoutMs: CREATE_TIMEOUT_MS })
    .then(r => ({ ...r, item: r.item && withPhoto(r.item) }));
export const showItem = (id: number, pick: { shown?: boolean; kind?: BottleKind | null }) =>
  api<{ item: StockItem }>(`/stock/${id}/shelf`, { method: 'POST', body: pick }).then(r => withPhoto(r.item));

// ---------------------------------------------------------------- the list

const REST = 'Everything else';
export interface StockGroup { id: string; label: string; items: StockItem[] }

/** Bottles first, in shelf order, then what isn't a bottle: juices, syrups, and at the end whatever is under nothing. */
export function groups(items: StockItem[]): StockGroup[] {
  const byName = (list: StockItem[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));
  const bottles = KINDS.map(k => ({ id: k.id as string, label: k.id === 'other' ? 'Other bottles' : k.label as string, items: byName(items.filter(i => i.kind === k.id)) }));
  const rest = new Map<string, StockItem[]>();
  for (const i of items) if (i.kind === null) rest.set(i.group ?? REST, [...(rest.get(i.group ?? REST) ?? []), i]);
  const others = [...rest].sort(([a], [b]) => Number(a === REST) - Number(b === REST) || a.localeCompare(b))
    .map(([label, list], n) => ({ id: `more-${n}`, label, items: byName(list) }));
  return [...bottles, ...others].filter(g => g.items.length);
}

/** "Juices" and "Spirits" only hold others together. They are in the way until somebody looks for them, or marks them in. */
export function headings(items: StockItem[]) {
  const above = new Set(items.flatMap(i => i.up));
  return new Set(items.filter(i => !i.up.length && !i.in_stock && above.has(i.id)).map(i => i.id));
}

/** Lower case, no accents, only words: "Crème de Cacao (White)" is found with "creme cacao". */
export const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f'\u2019.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------------------------------------------------------------- adding

const WORDS: [RegExp, BottleKind | null][] = [
  [/\b(non alcoholic|alcohol free|zero proof|alternative|seedlip|lyres|ritual)\b/, 'zero'],
  [/\b(syrup|juice|puree|shrub|cordial|soda|tonic|cola|beer|cream of coconut|milk|eggs?|sugar|honey|salt|brine|tea|coffee beans|foam|garnish|cherries|mint|lemons?|limes?|oranges?)$/, null],
  [/\bbitters\b/, 'bitters'],
  [/\b(amar[oi]|aperitivo|aperol|campari|fernet|cynar|montenegro)\b/, 'amaro'],
  [/\b(vermouth|sherry|port|madeira|marsala|lillet)\b/, 'fortified'],
  [/\b(liqueurs?|creme de|curacao|triple sec|schnapps|amaretto|limoncello|cointreau|chartreuse|falernum|kahlua|baileys)\b/, 'liqueur'],
  [/\bbourbon\b/, 'bourbon'], [/\brye\b/, 'rye'], [/\bscotch\b/, 'scotch'], [/\bwhiske?y\b/, 'whiskey'], [/\b(gin|genever)\b/, 'gin'], [/\bvodka\b/, 'vodka'],
  [/\b(rh?um|cachaca)\b/, 'rum'], [/\btequila\b/, 'tequila'], [/\bmezcal\b/, 'mezcal'], [/\b(brandy|cognac|armagnac|calvados|pisco|grappa)\b/, 'brandy'],
];
/** What a name says it is: a kind of bottle, null for no bottle at all, or undefined when it doesn't say. */
export const kindFromName = (name: string) => WORDS.find(([re]) => re.test(plain(name)))?.[1];

/** One word for the same thing: "Syrups" and "syrup", "whisky" and "whiskey". */
const stem = (w: string) => (w === 'whisky' ? 'whiskey' : w.length > 3 ? w.replace(/s$/, '') : w);
const stems = (s: string) => plain(s).split(' ').filter(Boolean).map(stem);
// How Bar Assistant names what a kind of bottle is under.
const UNDER: Partial<Record<BottleKind, string>> = {
  bourbon: 'bourbon whiskey', rye: 'rye whiskey', scotch: 'scotch whiskey', whiskey: 'whiskey', gin: 'gin', vodka: 'vodka', rum: 'rum', tequila: 'tequila',
  mezcal: 'mezcal', brandy: 'brandy', liqueur: 'liqueur', amaro: 'amaro', fortified: 'fortified wine', bitters: 'bitters',
};

/** What a new ingredient counts as, so recipes that ask for gin can use it. The one that says most about it wins. */
export function countsAs(name: string, kind: BottleKind | null | undefined, items: StockItem[]): StockItem | null {
  if (kind === undefined || !plain(name)) return null;
  const words = new Set([...stems(name), ...stems((kind && UNDER[kind]) ?? '')]);
  let best: { item: StockItem; score: number } | null = null;
  const own = stems(name).join(' ');
  for (const item of items) {
    const w = stems(item.name);
    // Nothing without alcohol may count as the real thing, and "Lemon" the fruit is no lemon syrup.
    if ((kind === 'zero') !== (item.kind === 'zero') || (kind === null) !== (item.kind === null)) continue;
    if (!w.length || w.join(' ') === own || !w.every(x => words.has(x))) continue;
    if (kind === null && !w.includes(stems(name).at(-1)!)) continue;
    const score = w.length * 10 - item.up.length;
    if (!best || score > best.score) best = { item, score };
  }
  return best?.item ?? null;
}
