// Stand-in for Bar Assistant v6: the bar's cocktails, its ingredients and what is in stock, tonight's menu and photos.
// It reads the same made-up drinks as the site's mock (mock/cocktails.json). Tests change it directly, for example
// `stack.ba.setStock('Sweet Vermouth', false)` or `stack.ba.down = true`.
//
// streeter-api keeps Bar Assistant's answers for a while: cocktails and the menu for two minutes, stock for 15 seconds (the
// stock page), one minute (bottles), five (the shelf page, drink options) or ten (the cocktail creator). So change them before the first page load of a test: a change made
// later is not seen, and a check that "nothing happened" would prove nothing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR } from '../paths.ts';
import { FakeServer, sleep, type FakeReply, type FakeRequest } from './server.ts';

interface SourceIngredient { name: string; amount: number | null; amount_max?: number | null; units: string | null; optional?: boolean; note?: string | null }
interface SourceCocktail {
  slug: string; name: string; description: string | null; instructions?: string | null; garnish?: string | null;
  glass?: string | null; method?: string | null; abv?: number | null; image?: string | null; placeholder?: string | null;
  tags?: string[]; in_stock?: boolean; ingredients: SourceIngredient[];
}

export interface BaIngredient {
  id: number; name: string; in_bar_shelf: boolean; strength: number;
  /** The ids it is under, broadest first: "12/34/". */
  materialized_path: string | null;
  ingredient_parts: never[];
  images: { id: number; file_path: string; url: string; thumb_url: string; placeholder_hash: string | null }[];
}
export interface BaCocktail {
  id: number; bar_id: number; slug: string; name: string; description: string | null; instructions: string | null;
  garnish: string | null; glass: { id: number; name: string } | null; method: { id: number; name: string; dilution_percentage: number } | null;
  abv: number | null; updated_at: string; tags: { id: number; name: string }[];
  images: { id: number; file_path: string; url: string; thumb_url: string; placeholder_hash: string | null; sort: number }[];
  ingredients: { ingredient: { id: number; name: string }; amount: number | null; amount_max: number | null; units: string | null; optional: boolean; note: string | null; substitutes: never[]; variants_in_shelf: never[] }[];
  /** false: Bar Assistant counts it as not makeable whatever the shelf says (the mock's "in_stock": false drinks). */
  makeable: boolean;
}
export interface BaMenuCategory { name: string; slugs: string[] }
export interface StockWrite { action: 'store' | 'delete'; ingredients: number[]; authorization: string }

const DILUTION: Record<string, number> = { Shake: 25, Stir: 20 };
const PHOTOS = join(SITE_DIR, 'mock', 'photos');

export interface BarAssistantOptions {
  /** Add two drinks with hostile names (markup, quotes, a very long name) to check they stay text. Default false. */
  nasty?: boolean;
}

/** Laravel's e(). */
const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
const escaped = (text: string | null) => text?.replace(/[&<>"']/g, c => HTML[c]!) ?? null;

export class FakeBarAssistant extends FakeServer {
  readonly cocktails: BaCocktail[] = [];
  /**
   * Cocktails in another bar that the API's token can also see (like the owner's private one). As in the real Bar
   * Assistant, only the single-cocktail address answers for them; the list and the menu are this bar's own.
   */
  readonly otherBars: BaCocktail[] = [];
  readonly ingredients: BaIngredient[] = [];
  /** Tonight's menu. Default: one category, "Tonight", with every cocktail. */
  menu: BaMenuCategory[];
  barName = 'Streeters Distillery';
  /** Wait this long before answering for a single cocktail (a slow homelab). */
  slowCocktailMs = 0;
  /** true: stock changes are refused with 403, like a token without the right. */
  forbidStockWrites = false;
  /** What somebody added over the API, as it was sent. */
  readonly added: { name: string; parent_ingredient_id?: number; strength?: number; images?: number[]; authorization: string }[] = [];
  /** Pictures somebody uploaded over the API, by image id. */
  readonly pictures = new Map<number, Buffer>();
  /** Every stock change the API asked for. */
  readonly stockWrites: StockWrite[] = [];

  constructor(opts: BarAssistantOptions = {}) {
    super();
    const source = JSON.parse(readFileSync(join(SITE_DIR, 'mock', 'cocktails.json'), 'utf8')) as SourceCocktail[];
    if (opts.nasty) {
      source.push({ ...source[0]!, slug: 'xss-test', name: '<img src=x onerror=alert(1)> "Quote" & Co \u202Eevil', description: '<script>alert(2)</script>', tags: ['<b>bold</b>'], in_stock: true });
      source.push({ ...source[1]!, slug: 'very-long', name: 'The Extraordinarily Long Named Cocktail Of Doom And Destiny Featuring Several Liqueurs Number Nine', in_stock: true });
    }
    source.forEach((c, i) => this.cocktails.push(this.build(c, 100 + i)));
    this.menu = [{ name: 'Tonight', slugs: this.cocktails.map(c => c.slug) }];
  }

  private build(c: SourceCocktail, id: number): BaCocktail {
    const file = c.image?.split('/').pop();
    return {
      id, bar_id: 1, slug: c.slug, name: c.name, description: c.description, instructions: c.instructions ?? null,
      garnish: c.garnish ?? null, glass: c.glass ? { id: 1, name: c.glass } : null,
      method: c.method ? { id: 1, name: c.method, dilution_percentage: DILUTION[c.method] ?? 0 } : null,
      abv: c.abv ?? null, updated_at: '2026-12-01T00:00:00Z', tags: (c.tags ?? []).map((name, j) => ({ id: j + 1, name })),
      images: file ? [{ id: 400 + id, file_path: `cocktails/1/${file}`, url: '', thumb_url: `/api/images/${400 + id}/thumb`, placeholder_hash: c.placeholder ?? null, sort: 1 }] : [],
      ingredients: c.ingredients.map(g => ({
        ingredient: { id: this.ingredient(g.name).id, name: g.name }, amount: g.amount, amount_max: g.amount_max ?? null,
        units: g.units, optional: !!g.optional, note: g.note ?? null, substitutes: [], variants_in_shelf: [],
      })),
      makeable: c.in_stock !== false,
    };
  }

  /** The ingredient with this name; a new one (in stock) is added when it is not known yet. */
  ingredient(name: string, inStock = true): BaIngredient {
    let found = this.ingredients.find(i => i.name === name);
    if (!found) {
      found = { id: 500 + this.ingredients.length, name, in_bar_shelf: inStock, strength: 0, materialized_path: null, ingredient_parts: [], images: [] };
      this.ingredients.push(found);
    }
    return found;
  }

  /** Put an ingredient under a broader one: `under('Tanqueray', 'Gin')`. */
  under(name: string, parent: string): void {
    const p = this.ingredient(parent);
    this.ingredient(name).materialized_path = `${p.materialized_path ?? ''}${p.id}/`;
  }

  /** Put ingredients in stock or take them out, by name. */
  setStock(names: string | string[], inStock: boolean): void {
    for (const name of [names].flat()) this.ingredient(name, inStock).in_bar_shelf = inStock;
  }

  cocktail(slug: string): BaCocktail {
    const c = this.cocktails.find(x => x.slug === slug);
    if (!c) throw new Error(`The fake Bar Assistant has no cocktail "${slug}"`);
    return c;
  }

  /** Slugs Bar Assistant would call makeable right now. */
  makeable(): string[] { return this.cocktails.filter(c => this.inShelf(c)).map(c => c.slug); }

  private inShelf(c: BaCocktail): boolean {
    // A recipe that asks for "Gin" can use any gin that is there.
    const have = new Set(this.ingredients.filter(i => i.in_bar_shelf).flatMap(i => [i.id, ...(i.materialized_path ?? '').split('/').filter(Boolean).map(Number)]));
    return c.makeable && c.ingredients.every(i => i.optional || have.has(i.ingredient.id));
  }

  /** The drink as the real one sends it: these three texts come escaped for HTML ("Captain&#039;s"). */
  private shown(c: BaCocktail) {
    const { makeable: _makeable, ...rest } = c;
    const texts = { description: escaped(c.description), instructions: escaped(c.instructions), garnish: escaped(c.garnish) };
    return { ...rest, ...texts, images: c.images.map(i => ({ ...i, url: `${this.url}/uploads/${i.file_path}` })), in_bar_shelf: this.inShelf(c) };
  }

  protected async handle(req: FakeRequest): Promise<FakeReply | void> {
    const p = req.path.replace(/^\/api/, '');
    let m: RegExpExecArray | null;

    if ((m = /^\/images\/(\d+)\/thumb$/.exec(p))) {
      const picture = this.pictures.get(Number(m[1]));
      if (picture) return { raw: picture, type: 'image/webp' };
      const img = this.cocktails.flatMap(c => c.images).find(i => String(i.id) === m![1]);
      return img ? this.photo(img.file_path.split('/').pop()!) : undefined;
    }
    if ((m = /^\/uploads\/cocktails\/1\/([\w.-]+)$/.exec(req.path))) return this.photo(m[1]!);

    if (p === '/menu') {
      return { json: { data: { updated_at: '2026-12-01T00:00:00Z', categories: this.menu.map(cat => ({
        name: cat.name, is_enabled: true,
        items: cat.slugs.map(s => this.cocktail(s)).map(c => ({ id: c.id, type: 'cocktail', name: c.name, is_bar_inventory_aware: true, in_shelf: this.inShelf(c), price: null })),
      })) } } };
    }
    if (p === '/bars/1') return { json: { data: { id: 1, name: this.barName, description: 'Local test bar', images: [] } } };

    // The answer to a new ingredient is empty: its id is only in the address it gives. It is not in stock yet.
    if (p === '/ingredients' && req.method === 'POST') {
      if (this.forbidStockWrites) return { status: 403, json: {} };
      const body = req.json<{ name: string; parent_ingredient_id?: number; strength?: number; images?: number[] }>();
      this.added.push({ ...body, authorization: String(req.headers.authorization ?? '') });
      const parent = this.ingredients.find(i => i.id === body.parent_ingredient_id);
      if (body.parent_ingredient_id && !parent) return { status: 422, json: {} };
      const made: BaIngredient = {
        id: 500 + this.ingredients.length, name: body.name, in_bar_shelf: false, strength: body.strength ?? 0, ingredient_parts: [],
        materialized_path: parent ? `${parent.materialized_path ?? ''}${parent.id}/` : null,
        images: (body.images ?? []).map(id => ({ id, file_path: `ingredients/1/${id}.webp`, url: '', thumb_url: `/api/images/${id}/thumb`, placeholder_hash: null })),
      };
      this.ingredients.push(made);
      return { status: 201, raw: '', headers: { Location: `/api/ingredients/${made.id}` } };
    }
    if (p === '/images' && req.method === 'POST') {
      const data = /^data:image\/[a-z]+;base64,(.+)$/.exec(req.json<{ images?: { image: string }[] }>().images?.[0]?.image ?? '');
      if (!data) return { status: 422, json: {} };
      const id = 9000 + this.pictures.size;
      this.pictures.set(id, Buffer.from(data[1]!, 'base64'));
      return { status: 201, json: { data: [{ id }] } };
    }
    if (p === '/ingredients') {
      const data = req.query.get('filter[bar_shelf]') ? this.ingredients.filter(i => i.in_bar_shelf) : this.ingredients;
      return { json: { data, meta: { current_page: 1, last_page: 1, total: data.length } } };
    }
    if ((m = /^\/bars\/1\/inventory\/ingredients\/batch-(store|delete)$/.exec(p)) && req.method === 'POST') {
      const ids = req.json<{ ingredients?: number[] }>().ingredients ?? [];
      this.stockWrites.push({ action: m[1] as 'store' | 'delete', ingredients: ids, authorization: String(req.headers.authorization ?? '') });
      if (this.forbidStockWrites) return { status: 403, json: {} };
      if (ids.some(id => !this.ingredients.some(i => i.id === id))) return { status: 422, json: {} };
      for (const i of this.ingredients) if (ids.includes(i.id)) i.in_bar_shelf = m[1] === 'store';
      return { status: 204, raw: '' };
    }

    if (p === '/cocktails' && req.method === 'GET') {
      let list = this.cocktails;
      const ids = req.query.get('filter[id]');
      // Word by word, in the name or in the slug, so "captains" finds Captain's. The real one also tries each word without its ending.
      const words = (req.query.get('filter[name]') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const slug = (w: string) => w.normalize('NFD').replace(/[^a-z0-9-]/g, '');
      list = list.filter(c => words.every(w => c.name.toLowerCase().includes(w) || (slug(w) && c.slug.includes(slug(w)))));
      if (ids) { const want = new Set(ids.split('|')); list = list.filter(c => want.has(String(c.id))); }
      return { json: { data: list.map(c => this.shown(c)), meta: { current_page: 1, last_page: 1, total: list.length } } };
    }
    if ((m = /^\/cocktails\/([^/]+)$/.exec(p)) && req.method === 'GET') {
      if (this.slowCocktailMs) await sleep(this.slowCocktailMs);
      const key = decodeURIComponent(m[1]!);
      const c = [...this.cocktails, ...this.otherBars].find(x => x.slug === key || String(x.id) === key);
      return c ? { json: { data: this.shown(c) } } : undefined;
    }
  }

  private photo(file: string): FakeReply | void {
    try {
      return { raw: readFileSync(join(PHOTOS, file)), type: 'image/webp' };
    } catch {
      return undefined;
    }
  }
}
