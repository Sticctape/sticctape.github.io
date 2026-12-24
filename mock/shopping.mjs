// The shopping list for the mock API. Mirrors InventoryAPI src/shopping.ts closely enough to build the page against:
// same shapes and codes, a cruder guess at sections, lighter validation.
import { randomBytes } from 'node:crypto';

const ORDER = ['spirits', 'liqueurs', 'wine', 'bitters', 'fresh', 'mixers', 'other'];
const BY_KIND = { liqueur: 'liqueurs', amaro: 'liqueurs', fortified: 'wine', bitters: 'bitters', other: 'other' };
const GUESS = [[/bitters/i, 'bitters'], [/vermouth|sherry|wine|lillet/i, 'wine'], [/liqueur|chartreuse|amaro|maraschino/i, 'liqueurs'],
  [/gin\b|rum|rye|bourbon|whisk|tequila|mezcal|vodka/i, 'spirits'], [/lime|lemon|orange|mint|egg|cream|milk/i, 'fresh']];
const NEW_KIND = { spirits: 'other', liqueurs: 'liqueur', wine: 'fortified', bitters: 'bitters' };

const newId = () => randomBytes(5).toString('hex').toUpperCase();
const title = b => (b.name.toLowerCase().includes(b.brand.toLowerCase()) ? b.name : `${b.brand} ${b.name}`);
const have = b => b.spares + (b.level_ml === null || b.level_ml > Math.ceil(b.size_ml / 4) ? 1 : 0);
const copy = v => JSON.parse(JSON.stringify(v));

export function createShopping({ bottles }) {
  let items, bought, ops;
  function reset() {
    items = [
      { id: newId(), label: 'Limes', section: 'fresh', qty: 12, note: null },
      { id: newId(), label: 'Orgeat', section: 'mixers', qty: 1, note: 'The one in the glass bottle' },
      { id: newId(), label: 'Sweet Vermouth', section: 'wine', qty: 1, note: '+2 drinks' },
    ];
    bought = [];
    ops = new Map();
  }
  reset();

  const said = b => items.find(i => i.bottle_id === b.id);
  function lines() {
    const low = bottles.all().map(b => {
      const i = said(b);
      const need = i?.skip ? 0 : Math.max(0, (b.target ?? 0) - have(b));
      return { id: `b-${b.id}`, bottle_id: b.id, label: title(b), section: BY_KIND[b.kind] ?? 'spirits', kind: b.kind, ingredient_id: b.ingredient_id, photo: b.photo,
        size_ml: b.size_ml, qty: Math.max(need, i?.qty ?? 0), need, have: have(b), level_ml: b.level_ml, target: b.target, note: i?.note ?? null };
    }).filter(l => l.qty);
    const rest = items.filter(i => !i.bottle_id).map(i => ({ id: `i-${i.id}`, bottle_id: null, label: i.label, section: i.section, kind: null, ingredient_id: i.ingredient_id ?? null,
      photo: null, size_ml: null, qty: i.qty, need: 0, have: null, level_ml: null, target: null, note: i.note }));
    return [...low, ...rest].sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section));
  }
  const view = () => ({
    lines: lines(), bought: bought.map(({ before: _b, items: _i, ...p }) => p),
    bottles: bottles.all().map(b => ({ id: b.id, label: title(b), kind: b.kind, have: have(b), target: b.target })),
  });

  async function handle({ method, path, role, send, body }) {
    if (!role) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    const fail = (status, code, error) => send(status, { error, code });
    const done = (extra = {}, status = 200) => send(status, { ...view(), ...extra });
    if (path === '/shopping' && method === 'GET') return done();
    if (path === '/shopping' && method === 'POST') {
      const { label = '', qty = 1, section, note = null, ingredient_id = null } = await body() ?? {};
      if (!label.trim()) return fail(400, 'bad_request', 'What do you need?');
      const same = s => s.toLowerCase() === label.trim().toLowerCase();
      const there = lines().find(l => same(l.label));
      if (there) return done({ line: there.id, already: true });
      const b = bottles.all().find(x => same(title(x)));
      items = items.filter(i => !b || i.bottle_id !== b.id);
      const item = { id: newId(), bottle_id: b?.id, label: label.trim(), section: section ?? GUESS.find(([re]) => re.test(label))?.[1] ?? 'mixers', qty, note, ingredient_id };
      items.push(item);
      return done({ line: b ? `b-${b.id}` : `i-${item.id}`, already: false }, 201);
    }
    if (path === '/shopping/targets' && method === 'POST') {
      const { ids, target } = await body();
      for (const b of bottles.all()) if (ids.includes(b.id)) b.target = target;
      return done();
    }
    if (path === '/shopping/bought' && method === 'POST') {
      const { op, line: id, qty } = await body();
      if (ops.has(op)) return done();
      const line = lines().find(l => l.id === id);
      if (!line) return fail(404, 'gone', 'That is no longer on the list');
      const n = qty ?? line.qty;
      const p = { id: op, bottle_id: line.bottle_id, label: line.label, qty: n, new_bottle: false, bought_at: new Date().toISOString(), before: copy(bottles.all()), items: copy(items) };
      let b = bottles.all().find(x => x.id === line.bottle_id);
      if (b) {
        const empty = b.level_ml === 0 && !b.spares;
        b.spares += n - (empty ? 1 : 0);
        if (empty) b.level_ml = b.size_ml;
      } else if (NEW_KIND[line.section]) {
        b = { ...bottles.blank(), brand: line.label, name: line.label, kind: NEW_KIND[line.section], size_ml: 750, level_ml: 750, spares: n - 1, listed: false };
        bottles.put([...bottles.all(), b]);
        Object.assign(p, { bottle_id: b.id, new_bottle: true });
      }
      const item = items.find(i => (line.bottle_id ? i.bottle_id === line.bottle_id : `i-${i.id}` === id));
      if (item && n < line.qty) item.qty = item.qty > n ? item.qty - n : null;
      else items = items.filter(i => i !== item);
      ops.set(op, p);
      bought.unshift(p);
      return done();
    }
    const undo = /^\/shopping\/bought\/(.+)$/.exec(path);
    if (undo && method === 'DELETE') {
      const p = bought.find(x => x.id === undo[1]);
      if (p) {
        // Good enough here: puts back everything as it was before that tap.
        bottles.put(p.before);
        items = p.items;
        bought = bought.filter(x => x !== p);
      }
      return done();
    }
    const line = lines().find(l => `/shopping/${l.id}` === path);
    if (!line) return fail(404, 'gone', 'That is no longer on the list');
    let item = items.find(i => (line.bottle_id ? i.bottle_id === line.bottle_id : `i-${i.id}` === line.id));
    if (!item) items.push(item = { id: newId(), bottle_id: line.bottle_id, qty: null, note: null });
    if (method === 'PATCH') {
      const b = await body();
      if (b.label && lines().some(l => l !== line && l.id !== line.id && l.label.toLowerCase() === b.label.trim().toLowerCase())) return fail(409, 'already', `${b.label} is already on the list`);
      for (const k of ['qty', 'note', 'label', 'section']) if (k in b) item[k] = b[k] || null;
      if (line.need && item.qty <= line.need) item.qty = null;
      return done();
    }
    if (method === 'DELETE') {
      if (line.need) Object.assign(item, { qty: null, skip: true });
      else items = items.filter(i => i !== item);
      return done();
    }
    return fail(405, 'method_not_allowed', 'Not allowed');
  }
  return { handle, reset };
}
