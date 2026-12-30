// Bottles and stock for the mock API. Mirrors InventoryAPI src/bottles.ts, src/bottle-routes.ts and src/inventory.ts closely
// enough to build the site against: same shapes and codes, lighter validation. The bottles, prices and pictures are made up.
import { randomBytes } from 'node:crypto';

// What Bar Assistant knows: name, kind (null = not a bottle), abv, what it is under, and how it looks when it has a picture.
const KNOWN = [
  ['Bourbon', 'bourbon', 0, 'Spirits'], ['Rye whiskey', 'rye', 0, 'Spirits'], ['Blended Scotch', 'scotch', 40, 'Spirits'], ['Islay Scotch', 'scotch', 46, 'Spirits'],
  ['London Dry gin', 'gin', 45, 'Gin'], ['Old Tom gin', 'gin', 47, 'Gin'], ['White rum', 'rum', 40, 'Spirits'], ['Jamaican rum', 'rum', 57, 'Spirits'],
  ['Blanco tequila', 'tequila', 40, 'Spirits'], ['Mezcal', 'mezcal', 45, 'Spirits', null, false], ['Cognac', 'brandy', 40, 'Spirits'], ['Green Chartreuse', 'liqueur', 55, 'Liqueurs'],
  ['Maraschino', 'liqueur', 32, 'Liqueurs'], ['Orange liqueur', 'liqueur', 40, 'Liqueurs'], ['Campari', 'amaro', 24, 'Liqueurs'], ['Sweet vermouth', 'fortified', 16, null],
  ['Angostura bitters', 'bitters', 44.7, null],
  ['Spirits', 'other', 0, null, null, false], ['Gin', 'gin', 0, 'Spirits'], ['Vodka', 'vodka', 40, 'Spirits', null, false], ['Liqueurs', 'liqueur', 0, null, null, false],
  ['Copper Kettle Barrel Aged Gin', 'gin', 47, 'Gin', ['#d8b36a', '#2b3a2f', true]], ['North Pier Vodka', 'vodka', 40, 'Vodka', ['#cfe3ee', '#123a5c', false]],
  ['Casa Marea Coffee Liqueur', 'liqueur', 20, 'Liqueurs', ['#2a1409', '#d9a25a', true]], ['Verdant Botanical (alcohol free)', 'zero', 0, null, ['#a9c79a', '#f7f4e6', true]],
  ['Halcyon Tequila Alternative', 'zero', 0, null, ['#e8d9a0', '#6b2f1a', false], false], ['Saint Odile Absinthe Verte Traditionnelle', 'other', 68, 'Spirits', ['#7fa23c', '#fdf7dd', false], false],
  ['Juices', null, 0, null, null, false], ['Lime juice', null, 0, 'Juices'], ['Lemon juice', null, 0, 'Juices'], ['Pineapple juice', null, 0, 'Juices', null, false], ['Grapefruit juice', null, 0, 'Juices', null, false],
  ['Syrups', null, 0, null, null, false], ['Simple syrup', null, 0, 'Syrups'], ['Orgeat', null, 0, 'Syrups', null, false], ['Honey-ginger syrup', null, 0, 'Syrups'], ['Grenadine', null, 0, 'Syrups', null, false],
  ['Fruits and vegetables', null, 0, null, null, false], ['Mint', null, 0, 'Fruits and vegetables'], ['Cucumber', null, 0, 'Fruits and vegetables', null, false], ['Oranges', null, 0, 'Fruits and vegetables'],
  ['Egg white', null, 0, null], ['Saline solution', null, 0, null], ['Cr\u00e8me fra\u00eeche', null, 0, null, null, false], ['Tonic water', null, 0, null],
];

// brand, name, kind, style, abv, size, quarters (null = not counted), spares, ingredient id, look [glass, label, white background]
const SEED = [
  ['Old Harbor', 'Small Batch', 'bourbon', 'Small batch', 45, 750, 3, 0, 1, ['#7a3b12', '#efe0bd', true]],
  ['Copper Fox', 'Single Barrel Reserve', 'bourbon', 'Single barrel', 57.5, 750, null, 0, null, ['#5c2408', '#1d1d1d', false]],
  ['Millstone', 'Straight Rye', 'rye', 'Bottled-in-Bond', 50, 750, 0, 1, 2, ['#8a4312', '#f6f0e0', true]],
  ['Glen Orrin', '12 Year', 'scotch', 'Blended', 43, 750, 4, 0, 3, ['#9c5a17', '#22384a', true]],
  ['Port Askel', '10 Year', 'scotch', 'Islay single malt', 46, 750, 2, 0, 4, ['#3c4a1e', '#f4f1e4', false]],
  ['Juniper Lane', 'London Dry', 'gin', 'London Dry', 47, 1000, 4, 1, 5, ['#9fc4b0', '#fbfbf4', true]],
  ['Saint Elmo', 'Barrel Rested Gin', 'gin', null, 44, 750, null, 0, null, ['#c79a4a', '#33251a', false]],
  ['Isla Clara', 'Three Year', 'rum', 'White', 40, 1000, 1, 0, 7, ['#dfe6dd', '#b3202a', true]],
  ['Black Tide', 'Overproof', 'rum', 'Jamaican', 63, 750, 0, 0, 8, ['#2b1408', '#e2b93b', false]],
  ['Casa Lumbre', 'Blanco', 'tequila', 'Blanco', 40, 750, 3, 0, 9, ['#cfe0e6', '#1c5c5c', true]],
  ['Sombra Vieja', 'Espadin', 'mezcal', 'Joven', 45, 700, 2, 0, 10, ['#7d9a7a', '#efe6d0', false]],
  ['Chartreuse', 'Green', 'liqueur', 'Herbal', 55, 750, 1, 0, 12, ['#6d8f1f', '#f2ecc9', true]],
  ['Marasca', 'Maraschino', 'liqueur', null, 32, 750, 4, 0, 13, ['#d9d3b8', '#8c1f28', false]],
  ['Campari', 'Bitter', 'amaro', 'Red bitter', 24, 1000, 2, 0, 15, ['#b3121d', '#ffffff', true]],
  ['Cantina Rosso', 'Vermouth di Torino', 'fortified', 'Sweet vermouth', 17, 375, null, 0, 16, ['#4a1210', '#e8d9a8', false]],
  ['Angostura', 'Aromatic Bitters', 'bitters', null, 44.7, 200, 3, 0, 17, ['#3a1c0a', '#fdf6dc', true]],
];

const drawing = ([glass, label, white], n) => {
  const wide = 34 + (n * 7) % 14; // half the body width, so the shelf isn't a row of clones
  const neck = 60 + (n * 13) % 40;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="600" height="1200">${white ? '<rect width="200" height="400" fill="#fff"/>' : ''}
<defs><linearGradient id="g"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".25" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient></defs>
${[glass, 'url(#g)'].map(f => `<path d="M88 24h24v${neck}c0 26 ${wide - 12} 30 ${wide - 12} 62V380a10 10 0 0 1-10 10H${110 - wide}a10 10 0 0 1-10-10V${86 + neck}c0-32 ${wide - 12}-36 ${wide - 12}-62z" fill="${f}"/>`).join('')}
<rect x="85" y="10" width="30" height="34" rx="3" fill="${label}" stroke="#0003"/><rect x="${100 - wide}" y="220" width="${wide * 2}" height="110" fill="${label}"/>
<path d="M${112 - wide} 250h${wide * 2 - 24}M${120 - wide} 270h${wide * 2 - 40}M${116 - wide} 300h${wide * 2 - 32}" stroke="#8886" stroke-width="5"/></svg>`;
};

const id = () => randomBytes(5).toString('hex').toUpperCase();
const LIMITS = { brand: 60, name: 80 };

export function createBottles() {
  let bottles, photos, canMark, baUp, INGREDIENTS;
  const at = () => new Date().toISOString();
  function setPhoto(b, bytes, type) {
    b.photo = `/api/v2/bottle-photos/${b.id}-${randomBytes(4).toString('hex').toUpperCase()}`;
    photos.set(b.photo, { bytes, type });
  }
  function setPicture(i, bytes, type) {
    i.photo = `/api/v2/bottle-photos/ba-${i.id}-${randomBytes(4).toString('hex')}`;
    photos.set(i.photo, { bytes, type });
  }
  function reset() {
    canMark = true;
    baUp = true;
    photos = new Map();
    INGREDIENTS = KNOWN.map(([name, kind, abv, , look, in_stock = true], n) => ({ id: n + 1, name, kind, abv: abv || null, in_stock, up: [], photo: null, shown: null, look }));
    INGREDIENTS.forEach((i, n) => {
      const above = INGREDIENTS.find(x => x.name === KNOWN[n][3]);
      if (above) i.up = [...(KNOWN[above.id - 1][3] ? [INGREDIENTS.find(x => x.name === KNOWN[above.id - 1][3]).id] : []), above.id];
      if (i.look) setPicture(i, Buffer.from(drawing(i.look, n)), 'image/svg+xml');
    });
    bottles = SEED.map(([brand, name, kind, style, abv, size_ml, q, spares, ingredient_id, look], n) => {
      const b = { id: id(), brand, name, kind, style, abv, photo: null, size_ml, level_ml: q === null ? null : size_ml * q / 4, spares, counted_at: q === null ? null : at(), pours: q === null ? 0 : [4, 0, 0, 2, 0, 9, 0, 0, 0, 0, 0, 5, 3, 6][n] ?? 0,
        listed: brand !== 'Black Tide', ingredient_id, price_cents: 1999 + n * 350, bought_on: null, upc: null, notes: null, legacy_id: null, target: n < 12 && n !== 1 ? (n === 0 ? 2 : 1) : null, version: 1, updated_at: at() };
      if (n !== 14) setPhoto(b, Buffer.from(drawing(look, n)), 'image/svg+xml');
      return b;
    });
  }
  reset();

  const has = b => b.spares > 0 || b.level_ml !== 0;
  const guestView = ({ brand, name, kind, style, abv, photo }) => ({ brand, name, kind, style, abv, photo });
  function view(b) {
    const { ingredient_id, ...rest } = b;
    const ing = INGREDIENTS.find(i => i.id === ingredient_id);
    let offer = null;
    if (ing && baUp && b.level_ml !== null) {
      const any = bottles.some(x => x.ingredient_id === ing.id && has(x));
      if (!has(b) && !any && ing.in_stock) offer = 'out';
      if (has(b) && !ing.in_stock) offer = 'in';
    }
    const suggestion = ing || !baUp ? null : INGREDIENTS.find(i => i.name.toLowerCase().includes(b.kind)) ?? null;
    return { ...rest, ingredient: ing ? { id: ing.id, name: ing.name, in_stock: baUp ? ing.in_stock : null, missing: false } : null,
      suggestion: suggestion && { id: suggestion.id, name: suggestion.name }, offer };
  }

  const mine = i => bottles.filter(b => b.ingredient_id === i.id);
  const covered = () => new Set(INGREDIENTS.filter(i => i.in_stock).flatMap(i => i.up));
  const onShelf = i => i.shown ?? (i.kind !== null && !(!i.photo && (covered().has(i.id) || !i.up.length || i.name.split(' ').length < 3)));
  const label = b => (b.name.toLowerCase().includes(b.brand.toLowerCase()) ? b.name : `${b.brand} ${b.name}`);
  function item(i, role) {
    const own = mine(i);
    return { id: i.id, name: i.name, in_stock: i.in_stock, abv: i.abv, up: i.up, kind: own[0]?.kind ?? i.kind, group: i.up.length ? INGREDIENTS[i.up[0] - 1].name : null,
      photo: own.find(b => b.photo)?.photo ?? i.photo, on_shelf: own.length ? own.some(b => b.listed) : onShelf(i),
      bottles: role === 'owner' ? own.map(b => ({ id: b.id, label: label(b), size_ml: b.size_ml, level_ml: b.level_ml, spares: b.spares })) : null };
  }
  /** Bar Assistant follows what is counted. */
  function follow(b) {
    const i = INGREDIENTS.find(x => x.id === b.ingredient_id);
    if (!i || !canMark || !baUp) return;
    if (mine(i).every(x => !has(x))) i.in_stock = false;
    else if (has(b) && b.level_ml !== null) i.in_stock = true;
  }

  /** The stock screen: what Bar Assistant knows, marked by the owner and staff. */
  async function stock({ method, path, role, session, body, send }) {
    const fail = (status, code, error, extra) => send(status, { error, code, ...extra });
    if (!session) return fail(401, 'login_required', 'Sign in first');
    if (role !== 'owner' && role !== 'staff') return fail(403, 'forbidden', 'Owner and staff only');
    if (path === '/stock' && method === 'GET') {
      return send(200, { items: INGREDIENTS.map(i => item(i, role)), checked: baUp, can_mark: canMark, can_add: canMark && role === 'owner', ba_url: role === 'owner' ? 'https://bar.example.test' : null });
    }
    if (!baUp) return fail(503, 'ba_unavailable', "Can't reach Bar Assistant right now. Try again in a moment.");
    const m = /^\/stock\/(\d+)(\/shelf)?$/.exec(path);
    const i = m && INGREDIENTS.find(x => x.id === Number(m[1]));
    if (method !== 'POST' || (m && !i)) return fail(404, 'unknown_ingredient', 'There is no such ingredient');
    const b = await body();
    if (role !== 'owner' && (!m || m[2])) return fail(403, 'forbidden', 'Owner only');
    if (!canMark) return fail(503, 'not_configured', 'Marking stock is not set up');
    if (!m) {
      const twin = INGREDIENTS.find(x => x.name.toLowerCase() === b.name.trim().toLowerCase());
      if (twin) return fail(409, 'exists', `${twin.name} is in Bar Assistant already`, { item: item(twin, role) });
      const above = INGREDIENTS.find(x => x.id === b.parent_id);
      const made = { id: INGREDIENTS.length + 1, name: b.name.trim(), kind: b.kind, abv: b.abv || null, in_stock: b.in_stock !== false, up: above ? [...above.up, above.id] : [], photo: null, shown: b.kind !== null };
      const picture = /^data:([\w/+.-]+);base64,(.+)$/.exec(b.photo ?? '');
      if (picture) setPicture(made, Buffer.from(picture[2], 'base64'), picture[1]);
      INGREDIENTS.push(made);
      return send(201, { item: item(made, role), id: made.id, in_stock: made.in_stock, photo_saved: true });
    }
    if (m[2]) {
      if (b.shown !== undefined) { i.shown = b.shown; for (const x of mine(i)) x.listed = b.shown; }
      if (b.kind !== undefined) { i.kind = b.kind; for (const x of mine(i)) x.kind = b.kind ?? 'other'; }
      return send(200, { item: item(i, role) });
    }
    const changed = [i];
    let did = null;
    i.in_stock = b.in_stock;
    if (!b.in_stock) {
      // A general entry goes out with the last of its bottles.
      for (const up of i.up.map(id => INGREDIENTS[id - 1])) if (up.in_stock && !INGREDIENTS.some(x => x.in_stock && x.up.includes(up.id))) { up.in_stock = false; changed.push(up); }
      i.before = { bottles: mine(i).map(x => [x, x.level_ml, x.spares]), also: changed.slice(1) };
      for (const x of mine(i)) { if (has(x)) did = 'emptied'; Object.assign(x, { level_ml: 0, spares: 0 }); }
    } else if (i.before) {
      for (const [x, level_ml, spares] of i.before.bottles) { Object.assign(x, { level_ml, spares }); did = 'restored'; }
      for (const up of i.before.also) { up.in_stock = true; changed.push(up); }
      i.before = null;
    }
    return send(200, { items: changed.map(x => item(x, role)), bottles: did });
  }

  /** What the shelf page shows: our own bottles, and the rest of what is in stock and comes in one. */
  function shelfPage() {
    const known = new Set(bottles.map(b => b.ingredient_id));
    return [...bottles.filter(b => b.listed && has(b) && (INGREDIENTS[b.ingredient_id - 1]?.in_stock ?? true)).map(guestView),
      ...INGREDIENTS.filter(i => i.in_stock && !known.has(i.id) && onShelf(i)).map(i => ({ brand: '', name: i.name, kind: i.kind ?? 'other', style: null, abv: i.abv, photo: i.photo }))];
  }

  /** Answers what every signed-in person may see (the photos here open for anyone), or returns false. */
  function open({ method, path, session, res, send }) {
    if (method !== 'GET') return false;
    if (path === '/shelf') {
      if (session) send(200, { bottles: shelfPage() });
      else send(401, { error: 'Sign in first', code: 'login_required' });
      return true;
    }
    const photo = path.startsWith('/bottle-photos/') && photos.get(`/api/v2${path}`);
    if (!photo) return false;
    res.writeHead(200, { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=60' });
    res.end(photo.bytes);
    return true;
  }

  async function handle({ method, path, role, session, req, body, send }) {
    if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    const fail = (status, code, error) => send(status, { error, code });
    if (path === '/bottles' && method === 'GET') return send(200, { bottles: bottles.map(view), stock_checked: baUp, can_mark: canMark, ba_url: 'https://bar.example.test' });
    if (path === '/bottles/ingredients') return baUp ? send(200, { ingredients: INGREDIENTS.map(({ id: i, name }) => ({ id: i, name })) }) : fail(503, 'library_unavailable', 'Bar Assistant is not answering');
    const save = (b, { level, version: _v, ...fields }, status) => {
      for (const [k, max] of Object.entries(LIMITS)) if (k in fields && (!fields[k]?.trim() || fields[k].length > max)) return fail(400, 'bad_request', `Check the ${k}`);
      if (fields.ingredient_id && !INGREDIENTS.some(i => i.id === fields.ingredient_id)) return fail(400, 'unknown_ingredient', 'That ingredient is not in Bar Assistant');
      Object.assign(b, fields, { version: b.version + 1, updated_at: at() });
      if (level !== undefined) Object.assign(b, { level_ml: level === null ? null : b.size_ml * level / 4, counted_at: at() });
      if (!bottles.includes(b)) bottles.push(b);
      follow(b);
      return send(status, { bottle: view(b) });
    };
    if (path === '/bottles' && method === 'POST') {
      return save({ id: id(), style: null, abv: null, photo: null, level_ml: null, counted_at: null, pours: 0, spares: 0, listed: true, ingredient_id: null, price_cents: null, bought_on: null, upc: null, notes: null, legacy_id: null, version: 0 }, await body(), 201);
    }
    const m = /^\/bottles\/([A-F0-9]{10})(?:\/(level|stock|photo))?$/.exec(path);
    const b = m && bottles.find(x => x.id === m[1]);
    if (!b) return fail(404, 'not_found', 'Bottle not found');
    const done = () => send(200, { bottle: view(b) });
    if (!m[2] && method === 'PATCH') {
      const patch = await body();
      if (patch?.version !== b.version) return fail(409, 'stale', 'This bottle was changed somewhere else. Reload it and try again.');
      return save(b, patch, 200);
    }
    if (!m[2] && method === 'DELETE') { bottles = bottles.filter(x => x !== b); return send(200, { ok: true }); }
    if (m[2] === 'level' && method === 'POST') {
      const { level, open_spare, confirm } = await body();
      if (confirm) {
        if (b.level_ml === null) return fail(409, 'not_counted', 'Nobody has counted this bottle yet');
        Object.assign(b, { pours: 0, counted_at: at() });
        follow(b);
        return done();
      }
      if (open_spare) {
        if (!b.spares || b.level_ml !== 0) return fail(409, 'no_spare', 'There is no spare to open');
        b.spares--;
      }
      Object.assign(b, { pours: 0, level_ml: open_spare ? b.size_ml : b.size_ml * level / 4, counted_at: at(), version: b.version + 1 });
      follow(b);
      return done();
    }
    if (m[2] === 'stock' && method === 'POST') {
      const ing = INGREDIENTS.find(i => i.id === b.ingredient_id);
      if (!ing) return fail(409, 'not_linked', 'Link this bottle to an ingredient first');
      if (!canMark) return fail(503, 'not_configured', 'Marking stock is not set up');
      ing.in_stock = !!(await body()).in_stock;
      return done();
    }
    if (m[2] === 'photo') {
      b.version++;
      if (method === 'DELETE') { b.photo = null; return done(); }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const bytes = Buffer.concat(chunks);
      if (bytes.length < 12 || bytes.length > 5e6) return fail(400, 'bad_photo', 'Send a JPEG, PNG or WebP under 5 MB');
      setPhoto(b, bytes, req.headers['content-type']);
      return done();
    }
    return fail(405, 'method_not_allowed', 'Not allowed');
  }

  /** Test controls: {"bottles_mark":false} (no write token), {"bottles_ba":false} (Bar Assistant down), {"bottles_empty":true}. */
  function control(b) {
    if ('bottles_mark' in b) canMark = !!b.bottles_mark;
    if ('bottles_ba' in b) baUp = !!b.bottles_ba;
    if (b.bottles_empty) bottles = [];
  }
  /** For the shopping list, which reads and changes the same bottles. */
  const blank = () => ({ id: id(), style: null, abv: null, photo: null, spares: 0, ingredient_id: null, price_cents: null, bought_on: null, upc: null, notes: null, legacy_id: null, target: null, version: 1, updated_at: at() });
  const all = () => bottles;
  const put = list => { bottles = list; };
  return { open, handle, stock, control, reset, all, put, blank };
}
