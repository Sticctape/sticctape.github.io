// Drink options for the mock API. Mirrors InventoryAPI src/options.ts: same shapes and codes, a made-up shelf.
const SHELF = [
  ['Bulleit Bourbon', 'bourbon'], ['Rittenhouse Rye', 'rye'], ['Del Maguey Vida Mezcal', 'mezcal'], ['Adictivo Reposado Tequila', 'tequila'],
  ['Citadelle Gin', 'gin'], ['Doorlys 12 Year Rum', 'rum'], ['Pierre Ferrand 1840 Cognac', 'cognac'],
];
const SPIRIT = /\b(bourbon|rye|mezcal|tequila|gin|rum|cognac|vodka|whiskey|scotch)\b/i;
const SWEET = /syrup|liqueur|honey|sugar|cream|juice|chartreuse|cola|agave/i;

/** @param {{ cocktails: any[], onMenu: () => any }} deps */
export function createOptions({ cocktails, onMenu }) {
  let off = new Set(), kept = new Set();
  const reset = () => { off = new Set(); kept = new Set(); };
  const find = slug => cocktails.find(c => c.slug === slug);
  const idOf = slug => String(cocktails.indexOf(find(slug)) + 1);

  function offerOf(slug) {
    const names = find(slug).ingredients.filter(i => !i.optional).map(i => i.name);
    const base = names.find(n => SPIRIT.test(n));
    const less_sweet = names.some(n => SWEET.test(n));
    if (!base) return less_sweet ? { less_sweet, lighter: false, stronger: false, base: null, swaps: [] } : null;
    const kind = SPIRIT.exec(base)[0].toLowerCase();
    return { less_sweet, lighter: true, stronger: true, base, swaps: SHELF.filter(([n, k]) => k !== kind && !kept.has(n)).map(([n]) => n) };
  }
  const live = slug => (off.has('*') || off.has(idOf(slug)) ? null : offerOf(slug));

  /** Adds `options` to every drink of a menu. */
  const decorate = m => ({ ...m, categories: m.categories.map(c => ({ ...c, items: c.items.map(i => ({ ...i, options: i.slug ? live(i.slug) : null })) })) });

  /** What POST /rounds stores for a drink: null without options, undefined when something isn't offered. */
  function resolve(slug, o) {
    if (!o || !(o.sweet || o.strength || o.base)) return null;
    const offer = live(slug);
    if (!offer || (o.sweet && !offer.less_sweet) || (o.strength && !offer[o.strength]) || (o.base && !offer.swaps.includes(o.base))) return undefined;
    return { sweet: o.sweet ?? null, strength: o.strength ?? null, base: o.base ? { name: o.base, from: offer.base } : null };
  }

  async function handle({ method, role, session, body, send }) {
    if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (method === 'POST') {
      const { cocktail_id, bottle_id, on } = (await body()) ?? {};
      if (SHELF[bottle_id] && typeof on === 'boolean') {
        kept[on ? 'delete' : 'add'](SHELF[bottle_id][0]);
        return send(200, { ok: true });
      }
      if (typeof cocktail_id !== 'string' || typeof on !== 'boolean') return send(400, { error: 'cocktail_id and on are required', code: 'bad_request' });
      if (on) off.delete(cocktail_id);
      else off.add(cocktail_id);
      return send(200, { ok: true });
    }
    const m = onMenu();
    return send(200, {
      on: !off.has('*'), party: m.party && { name: m.party.name },
      categories: m.categories.map(c => ({
        name: c.name,
        items: c.items.map(i => ({ id: idOf(i.slug), slug: i.slug, name: i.name, thumb: i.cocktail.thumb, on: !off.has(idOf(i.slug)), offer: offerOf(i.slug) })),
      })),
      bottles: SHELF.map(([name, kind], n) => ({ id: String(n), name, kind, on: !kept.has(name) })),
    });
  }

  return { handle, decorate, resolve, reset };
}
