// Best next bottle for the mock API. The real numbers come from InventoryAPI src/unlock-engine.ts; these are fixed answers
// in the same shape, so filters and hiding work but nothing is computed.

const book = (name, citation, extra = {}) => ({ name, citation, make: [], pick_up: [], ...extra });
const OURS = [
  { key: '12', label: 'Sweet Vermouth', type: 'wine', drinks: ['the-canon', 'woodward-avenue'] },
  { key: '40', label: 'Green Chartreuse', type: 'liqueur', drinks: ['final-ward'] },
  { key: '41', label: 'Lillet Blanc', type: 'wine', drinks: ['corpse-reviver-2'] },
  { key: '42', label: 'Maraschino', type: 'liqueur', similar: 'Maraschino Liqueur', drinks: ['final-ward'] },
  { key: '43', label: 'Peach Bitters', type: 'bitters', drinks: ['redzone-flip'] },
  { key: '44', label: 'Coconut Cream', type: 'other', drinks: ['painkiller'] },
];
const BOOKS = [
  { key: 'sweet_vermouth', label: 'sweet vermouth', type: 'wine', unlocks: 57, drinks: [
    book('Manhattan', 'Example Bar Book, p. 12'), book('Martinez', 'Example Bar Book, p. 31', { make: ['Orange-cherry bitters'] }),
    book('Blood and Sand', 'Another Bar Book, p. 88', { pick_up: ['orange juice'] })] },
  { key: 'sparkling_wine', label: 'sparkling wine', type: 'wine', unlocks: 43, drinks: [book('French 75', 'Example Bar Book, p. 40')] },
  { key: 'aquavit', label: 'aquavit', type: 'spirit', unlocks: 9, drinks: [book('Trident', 'Another Bar Book, p. 102')] },
];

/** @param {{ cocktails: any[], viewFor: (c: any, role: string|null) => any }} deps */
export function createUnlocks({ cocktails, viewFor }) {
  let hidden = [];
  const drink = slug => {
    const v = viewFor(cocktails.find(c => c.slug === slug), null);
    return { slug, name: v.name, thumb: v.thumb, placeholder: v.placeholder, pick_up: [] };
  };
  const ours = () => OURS.map(b => ({ ...b, unlocks: b.drinks.length, drinks: b.drinks.map(drink) }));
  const all = source => (source === 'books' ? BOOKS : ours());
  const bare = ({ drinks: _d, unlocks: _u, ...b }) => b;

  function report(source, types) {
    const off = hidden.filter(x => x.source === source);
    const singles = all(source).filter(b => !off.some(x => x.key === b.key) && (!types.length || types.includes(b.type)));
    const pairs = singles.flatMap((a, i) => singles.slice(i + 1).map(b => ({
      bottles: [bare(a), bare(b)], unlocks: a.unlocks + b.unlocks, only_together: 0, drinks: [...a.drinks, ...b.drinks],
    }))).sort((a, b) => b.unlocks - a.unlocks).slice(0, 10);
    let running_total = 0;
    return {
      source, stale: false, as_of: null, unknown_shelf: [], shelf_count: 40, hidden: off.map(({ key, label }) => ({ key, label })),
      bottles: OURS.map(b => b.label), drinks_total: source === 'books' ? 1767 : cocktails.length, makeable_now: source === 'books' ? 378 : 14,
      singles, pairs, next_three: singles.slice(0, 3).map(b => ({ ...b, running_total: running_total += b.unlocks })),
    };
  }

  async function handle({ method, path, url, role, send, body }) {
    if (!role) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (method === 'GET' && path === '/unlocks/bring') {
      if (role === 'customer') return send(403, { error: 'Friends of the bar only', code: 'forbidden' });
      return send(200, { items: ours().filter(b => b.type !== 'other').slice(0, 5).map(b => ({
        label: b.label, type: b.type, source: 'ours', unlocks: b.unlocks, drinks: b.drinks.slice(0, 3).map(({ name, slug }) => ({ name, slug })),
      })) });
    }
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (method === 'GET' && path === '/unlocks') {
      return send(200, report(url.searchParams.get('source') ?? 'ours', (url.searchParams.get('types') ?? '').split(',').filter(Boolean)));
    }
    if (method === 'GET' && path === '/unlocks/what-if') {
      const asked = (url.searchParams.get('bottle') ?? '').trim();
      const find = source => {
        const b = all(source).find(x => x.label.toLowerCase().includes(asked.toLowerCase()));
        return b ? { ...b, on_shelf: false } : null;
      };
      return send(200, { asked, ours: find('ours'), books: find('books'), books_offline: false });
    }
    if (method === 'POST' && path === '/unlocks/hidden') {
      const b = await body();
      hidden = hidden.filter(x => !(x.source === b.source && x.key === b.key));
      if (b.hidden) hidden.push({ source: b.source, key: b.key, label: b.label });
      return send(200, { ok: true });
    }
    return send(404, { error: 'Not found' });
  }
  return { handle, reset: () => { hidden = []; } };
}
