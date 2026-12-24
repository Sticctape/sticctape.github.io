#!/usr/bin/env node
// Local stand-in for the streeter-api Worker (https://streeter.cc/api/v2), for development and screenshots.
// No dependencies. State lives in memory and resets on restart.
//
//   node mock/server.mjs                     API only on http://localhost:8787/api/v2
//   node mock/server.mjs --static dist       also serve the built site (same origin, like production)
//   node mock/server.mjs --port 9000 --closed --empty-queue
//
// Passwords: owner "own", staff "stf", friend "frd", customer (party QR) "cus".
// Photos are served like the real Worker does: /api/v2/photos/<slug>/<id>-<version> and .../thumb (the fixture's
// mock/photos file for both). "the-canon" has no photo and "corn-and-oil" has one that fails to load.
// Test controls: POST /__mock {"down":true} makes every API call fail with 502;
// {"open":false} closes the bar; {"reset":true} restores the seed data; {"advance":"ORDERID"} moves an order one step.
// POS v2 (tabs, rounds, items, 86, pause, stats) lives in mock/pos.mjs; its /__mock controls are documented there
// (pos_advance, pos_ask, pos_86, pos_pause, ...). GET /__mock/pos dumps its state. Demo tabs: code PRYA, PIN 1234
// (or header X-Tab-Key: demo-priya). Party menus live in mock/parties.mjs (seeded with a New Year's Eve menu, off).
// Bottles live in mock/bottles.mjs (made-up bottles and pictures; its /__mock controls are bottles_*), the shopping list in mock/shopping.mjs. GET /queue?v=2 returns the v2 queue shape.

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { join, extname, resolve, normalize } from 'node:path';
import { createFeatured } from './featured.mjs';
import { createSpotify } from './spotify.mjs';
import { createBottles } from './bottles.mjs';
import { createKiosk } from './kiosk.mjs';
import { createOptions } from './options.mjs';
import { createParties } from './parties.mjs';
import { createPos } from './pos.mjs';
import { createShopping } from './shopping.mjs';
import { createUnlocks } from './unlocks.mjs';
import { createCreator } from './creator.mjs';

const args = process.argv.slice(2);
const flag = name => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PORT = Number(opt('port', process.env.PORT || 8787));
const STATIC = opt('static', null);
const PER_PAGE = 12; // the real API uses 24; smaller here so pagination shows up with the fixtures
const LATENCY = Number(opt('latency', 150));

const COCKTAILS = JSON.parse(readFileSync(new URL('./cocktails.json', import.meta.url), 'utf8'));
const PASSWORDS = { own: 'owner', stf: 'staff', frd: 'friend', cus: 'customer' };
const SPEC_ROLES = ['owner', 'staff', 'friend'];
const QUEUE_ROLES = ['owner', 'staff'];
const DRINK_IMG = new URL('./photos/', import.meta.url);
const NO_PHOTO = ['the-canon'];
const BROKEN_PHOTO = ['corn-and-oil'];
const DILUTION = { Shake: 25, Stir: 20 }; // Bar Assistant keeps this on the method
const TTL = { owner: 86400, staff: 86400, friend: 7 * 86400, customer: 8 * 3600 };

// Tonight's menu, by category, like a Bar Assistant menu. Out-of-stock drinks are hidden, as BA does.
const MENU = [
  ['House Originals', ['london-fog', 'late-night-in-oaxaca', 'redzone-flip', 'campfire-in-georgia', 'tropic-night-watch']],
  ['Banana Bliss', ['wedding-old-fashioned', 'midnight-banana-flip', 'banana-stand']],
  ["Ashley's Blends", ['ashleys-ideal-daiquiri', 'amelia', 'pink-pony-club']],
  ['The Essentials', ['final-ward', 'painkiller', 'corpse-reviver-2', 'woodward-avenue']],
];

const creator = createCreator();
let state;
function seed() {
  const now = Date.now();
  const iso = ms => new Date(now - ms).toISOString();
  state = {
    down: flag('down'),
    open: !flag('closed'),
    openedAt: iso(95 * 60000),
    tokens: new Map(), // token -> { role, jti, exp }
    orders: [],
    loginHits: new Map(),
  };
  if (!flag('empty-queue')) {
    const guest = (name, slug, qty, notes, status, agoMin, reason = null) => {
      const c = COCKTAILS.find(x => x.slug === slug);
      state.orders.push({
        id: randomBytes(5).toString('hex').toUpperCase(), session_hash: `seed-${name}`, guest_name: name,
        cocktail_slug: slug, cocktail_name: c.name, qty, notes, status, status_reason: reason,
        created_at: iso(agoMin * 60000), updated_at: iso(Math.max(0, agoMin - 2) * 60000),
      });
    };
    guest('Jordan', 'final-ward', 1, '', 'Making', 9);
    guest('Priya', 'london-fog', 2, 'One without egg white please', 'Received', 6);
    guest('Sam', 'painkiller', 1, 'Light on the rum', 'Received', 3);
    guest('Alex', 'wedding-old-fashioned', 1, '', 'Ready', 12);
    guest('Morgan', 'amelia', 1, '', 'Received', 1);
    guest('Taylor', 'ashleys-ideal-daiquiri', 2, '', 'Picked Up', 40);
    guest('Chris', 'campfire-in-georgia', 1, '', 'Declined', 35, 'Out of oak chips tonight');
  }
}
seed();

const featured = createFeatured({ cocktails: COCKTAILS, viewFor });
const bottles = createBottles();
const spotify = createSpotify();
const shopping = createShopping({ bottles });
const parties = createParties({ cocktails: COCKTAILS, viewFor, changed: () => pos.barChanged() });
const options = createOptions({ cocktails: COCKTAILS, onMenu: () => menu('owner') });
const unlocks = createUnlocks({ cocktails: COCKTAILS, viewFor });
const pos = createPos({
  cocktails: COCKTAILS,
  party: () => parties.live(),
  resolveOptions: (slug, o) => options.resolve(slug, o),
  menuSlugs: () => menu('owner').categories.flatMap(c => c.items.map(i => i.slug)),
  priceOf: () => null, // the fixture menu has no prices; receipts fall back to a name hash
  onOpenChange: (open, at) => {
    state.open = open;
    if (at) state.openedAt = at;
  },
});
pos.reset({ empty: flag('empty-queue'), closed: flag('closed') });
const kiosk = createKiosk({ pos, passwords: PASSWORDS });

// ---- helpers ---------------------------------------------------------------

const b64url = buf => Buffer.from(buf).toString('base64url');
function issueToken(role) {
  const now = Math.floor(Date.now() / 1000);
  const jti = b64url(randomBytes(12));
  const payload = { sub: role, jti, iat: now, exp: now + TTL[role] };
  const token = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.${b64url(randomBytes(32))}`;
  state.tokens.set(token, { role, jti, exp: payload.exp });
  return token;
}
function sessionOf(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return null;
  const s = state.tokens.get(m[1]);
  if (!s || s.exp * 1000 < Date.now()) return null;
  return s;
}
const hashOf = jti => createHash('sha256').update(jti).digest('hex');

// Bar Assistant image ids are numbers; the fixture index stands in for one.
const photoId = c => COCKTAILS.indexOf(c) + 101;
function photoFields(c) {
  if (!c.image || NO_PHOTO.includes(c.slug)) return { image: null, thumb: null, placeholder: null };
  const base = `/api/v2/photos/${c.slug}/${photoId(c)}-0000beef`; // <id>-<version>, like the real API
  return { image: base, thumb: `${base}/thumb`, placeholder: c.placeholder ?? null };
}

function viewFor(c, role) {
  const { category: _c, ...full } = c;
  if (role && SPEC_ROLES.includes(role)) return { ...full, dilution_percentage: DILUTION[c.method] ?? null, ...photoFields(c) };
  return {
    slug: c.slug, name: c.name, description: c.description, ...photoFields(c), tags: c.tags, in_stock: c.in_stock,
    ingredients: c.ingredients.map(i => ({ name: i.name, optional: i.optional })),
  };
}
const publicOrder = ({ session_hash: _h, ...rest }) => rest;
const OPEN = ['Received', 'Making', 'Ready'];

function menu(role) {
  const party = parties.liveMenu(role);
  if (party) return party;
  return {
    party: null,
    updated_at: new Date().toISOString(),
    categories: MENU.map(([name, slugs]) => ({
      name,
      items: slugs
        .map(s => COCKTAILS.find(c => c.slug === s))
        .filter(c => c && c.in_stock)
        .map((c, i) => ({ type: 'cocktail', id: i + 1, slug: c.slug, name: c.name, description: c.description, price: null, cocktail: viewFor(c, role) })),
    })).filter(cat => cat.items.length),
  };
}

// ---- API -------------------------------------------------------------------

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 50000) break;
  }
  try { return JSON.parse(body); } catch { return null; }
}

async function api(req, res, path, url) {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (state.down) return send(502, { error: 'Bar data temporarily unavailable' });
  const session = sessionOf(req);
  const role = session?.role ?? null;
  const method = req.method;
  let m;

  if (method === 'POST' && path === '/login') {
    const ip = req.socket.remoteAddress;
    const hits = (state.loginHits.get(ip) || []).filter(t => Date.now() - t < 60000);
    hits.push(Date.now());
    state.loginHits.set(ip, hits);
    if (hits.length > 20) return send(429, { error: 'Too many attempts, try again in a minute' });
    const body = await readJson(req);
    const matched = PASSWORDS[body?.password];
    if (!matched) return send(401, { error: 'Invalid password' });
    return send(200, { ok: true, role: matched, token: issueToken(matched) });
  }
  if (method === 'GET' && (m = /^\/photos\/([a-z0-9-]{1,120})\/(\d+)-[0-9a-f]{8}(\/thumb)?$/.exec(path))) {
    const c = COCKTAILS.find(x => x.slug === m[1]);
    if (!c?.image || NO_PHOTO.includes(c.slug) || BROKEN_PHOTO.includes(c.slug) || photoId(c) !== Number(m[2])) {
      return send(404, { error: 'Not found' });
    }
    res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' });
    return createReadStream(new URL(c.image.split('/').pop(), DRINK_IMG)).pipe(res);
  }
  if (method === 'GET' && path === '/me') return send(200, { role });
  if (path.startsWith('/creator/')) {
    let cb;
    return creator({ method, path: path + (url.search || ''), role, headers: req.headers, send,
      body: async () => (cb === undefined ? (cb = await readJson(req)) : cb) });
  }
  if (bottles.open({ method, path, res, send })) return;
  if (path === '/bottles' || path.startsWith('/bottles/')) {
    return bottles.handle({ method, path, role, session, req, body: () => readJson(req), send });
  }
  if (path === '/shopping' || path.startsWith('/shopping/')) {
    return shopping.handle({ method, path, role, send, body: () => readJson(req) });
  }
  if (path === '/parties' || path.startsWith('/parties/')) {
    return parties.handle({ method, path, role, session, send, body: () => readJson(req), decorate: m => options.decorate(pos.menuDecorate(m)) });
  }
  if (path === '/featured' || path.startsWith('/featured/')) {
    return featured.handle({ method, path, role, session, send, body: () => readJson(req) });
  }
  if (path === '/kiosk' || path === '/kiosks' || /^\/kiosks?\//.test(path)) {
    return kiosk.handle({ method, path, url, role, session, req, send, body: () => readJson(req) });
  }
  if (path === '/options') return options.handle({ method, role, session, send, body: () => readJson(req) });
  if (method === 'GET' && path === spotify.art) {
    res.writeHead(200, { 'Content-Type': 'image/webp' });
    return createReadStream(new URL('../public/img/glass-placeholder.webp', import.meta.url)).pipe(res);
  }
  if (path === '/spotify' || path.startsWith('/spotify/')) {
    return spotify.handle({ method, path, role, session, send, body: () => readJson(req) });
  }
  if (path === '/unlocks' || path.startsWith('/unlocks/')) {
    return unlocks.handle({ method, path, url, role, send, body: () => readJson(req) });
  }
  // POS v2 first: it owns tabs, rounds, items, the bar night, 86 and pause, push and stats.
  let parsedBody;
  const handled = await pos.handle({
    method, path, url, session, headers: req.headers, ip: req.socket.remoteAddress,
    body: async () => (parsedBody === undefined ? (parsedBody = await readJson(req)) : parsedBody),
    send,
    sendText: (status, text, type) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(text);
    },
  });
  if (handled) return;
  if (method === 'GET' && path === '/bar') {
    return send(200, {
      name: 'Streeters Distillery', subtitle: 'Home bar', description: 'A home cocktail bar.',
      ...pos.barFields(), ...(session && { now_playing: spotify.playing(pos.isOpen()) }),
    });
  }
  if (method === 'GET' && path === '/menu') return send(200, options.decorate(pos.menuDecorate(menu(role))));
  if (method === 'GET' && path === '/cocktails') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const ing = (url.searchParams.get('ingredient') || '').toLowerCase();
    let list = COCKTAILS.filter(c => (!q || c.name.toLowerCase().includes(q))
      && (!ing || c.ingredients.some(i => i.name.toLowerCase().includes(ing))));
    if (url.searchParams.get('in_stock') === 'true') list = list.filter(c => c.in_stock);
    const sort = url.searchParams.get('sort') || 'name';
    const key = sort.replace(/^-/, '');
    list = [...list].sort((a, b) => {
      const av = key === 'abv' ? a.abv ?? 0 : key === 'name' ? a.name : a.slug;
      const bv = key === 'abv' ? b.abv ?? 0 : key === 'name' ? b.name : b.slug;
      return (av > bv ? 1 : av < bv ? -1 : 0) * (sort.startsWith('-') ? -1 : 1);
    });
    const last = Math.max(1, Math.ceil(list.length / PER_PAGE));
    const page = Math.min(Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1), last);
    return send(200, {
      data: list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(c => viewFor(c, role)),
      meta: { page, last_page: last, total: list.length },
    });
  }
  if (method === 'GET' && (m = /^\/cocktails\/([a-z0-9-]{1,120})$/i.exec(path))) {
    const c = COCKTAILS.find(x => x.slug === m[1]);
    return c ? send(200, viewFor(c, role)) : send(404, { error: 'Not found' });
  }
  // Signed in but not bar staff: 403 forbidden (no session at all: 401), like the real API.
  const notStaff = () => (session ? send(403, { error: 'Bar staff only', code: 'forbidden' }) : send(401, { error: 'Unauthorized', code: 'login_required' }));
  if (method === 'POST' && (path === '/bar/open' || path === '/bar/close')) {
    if (!QUEUE_ROLES.includes(role)) return notStaff();
    state.open = path === '/bar/open';
    if (state.open) state.openedAt = new Date().toISOString();
    return send(200, { open: state.open });
  }
  if (method === 'POST' && path === '/orders') {
    if (!session) return send(401, { error: 'Sign in to order' });
    if (!state.open) return send(409, { error: 'The bar is closed right now' });
    const body = await readJson(req);
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 40) : '';
    const slug = typeof body?.cocktail === 'string' ? body.cocktail.trim() : '';
    const qty = Number(body?.qty ?? 1);
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 120) : '';
    if (!name || !slug || !Number.isInteger(qty) || qty < 1 || qty > 4) return send(400, { error: 'Missing or invalid fields' });
    const item = menu('owner').categories.flatMap(c => c.items).find(i => i.slug === slug);
    if (!item) return send(400, { error: "That drink isn't on tonight's menu" });
    const hash = hashOf(session.jti);
    if (!QUEUE_ROLES.includes(role) && state.orders.filter(o => o.session_hash === hash && OPEN.includes(o.status)).length >= 3) {
      return send(429, { error: 'You already have 3 drinks on the way' });
    }
    const now = new Date().toISOString();
    const order = {
      id: randomBytes(5).toString('hex').toUpperCase(), session_hash: hash, guest_name: name, cocktail_slug: slug,
      cocktail_name: item.name, qty, notes, status: 'Received', status_reason: null, created_at: now, updated_at: now,
    };
    state.orders.push(order);
    return send(201, publicOrder(order));
  }
  if (method === 'GET' && path === '/orders/mine') {
    if (!session) return send(401, { error: 'Unauthorized' });
    const hash = hashOf(session.jti);
    return send(200, { orders: state.orders.filter(o => o.session_hash === hash).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20).map(publicOrder) });
  }
  if ((m = /^\/orders\/([A-F0-9]{10})$/.exec(path))) {
    const order = state.orders.find(o => o.id === m[1]);
    if (!order) return send(404, { error: 'Order not found' });
    if (method === 'GET') return send(200, publicOrder(order));
    if (method === 'DELETE') {
      if (!session) return send(401, { error: 'Unauthorized' });
      if (!QUEUE_ROLES.includes(role)) {
        if (order.session_hash !== hashOf(session.jti)) return send(403, { error: 'Not your order' });
        if (order.status !== 'Received') return send(409, { error: 'Order already in progress' });
      } else if (!OPEN.includes(order.status)) return send(409, { error: 'Order already finished' });
      Object.assign(order, { status: 'Cancelled', updated_at: new Date().toISOString() });
      return send(200, publicOrder(order));
    }
  }
  if (method === 'POST' && (m = /^\/orders\/([A-F0-9]{10})\/status$/.exec(path))) {
    if (!QUEUE_ROLES.includes(role)) return notStaff();
    const order = state.orders.find(o => o.id === m[1]);
    if (!order) return send(404, { error: 'Order not found' });
    const body = await readJson(req);
    if (!['Received', 'Making', 'Ready', 'Picked Up', 'Declined'].includes(body?.status)) return send(400, { error: 'Invalid status' });
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 120) || null : null;
    Object.assign(order, { status: body.status, status_reason: reason, updated_at: new Date().toISOString() });
    return send(200, publicOrder(order));
  }
  if (method === 'GET' && path === '/queue') {
    if (!QUEUE_ROLES.includes(role)) return notStaff();
    if (!state.open) return send(200, { open: false, orders: { open: [], done: [] } });
    const open = state.orders.filter(o => OPEN.includes(o.status)).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const done = state.orders.filter(o => !OPEN.includes(o.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 20);
    return send(200, { open: true, opened_at: state.openedAt, orders: { open: open.map(publicOrder), done: done.map(publicOrder) } });
  }
  return send(404, { error: 'Not found' });
}

// ---- static files (mimics Workers static assets with not_found_handling = "404-page") ----

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.xml': 'application/xml', '.txt': 'text/plain',
};

function serveStatic(req, res, pathname) {
  const root = resolve(STATIC);
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, safe);
  if (!file.startsWith(root)) file = root;
  const candidates = [file, join(file, 'index.html'), `${file}.html`];
  const hit = candidates.find(f => existsSync(f) && statSync(f).isFile());
  if (hit && !pathname.endsWith('/') && hit.endsWith('index.html') && hit !== file) {
    res.writeHead(307, { Location: `${pathname}/` });
    return res.end();
  }
  const target = hit ?? join(root, '404.html');
  res.writeHead(hit ? 200 : 404, { 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream' });
  createReadStream(target).pipe(res);
}

// ---- server ----------------------------------------------------------------

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const origin = req.headers.origin;
  if (origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Tab-Key, Idempotency-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (url.pathname === '/__mock/pos' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(pos.dump()));
  }
  if (url.pathname === '/__mock' && req.method === 'POST') {
    const body = (await readJson(req)) || {};
    if (body.reset) { seed(); parties.reset(); bottles.reset(); shopping.reset(); featured.reset(); spotify.reset(); options.reset(); unlocks.reset(); pos.reset({ empty: flag('empty-queue'), closed: flag('closed') }); }
    if ('down' in body) state.down = !!body.down;
    bottles.control(body);
    spotify.control(body);
    if ('open' in body) pos.setOpen(!!body.open);
    if (Object.keys(body).some(k => k.startsWith('pos_'))) {
      const out = pos.control(body);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(out));
    }
    if (body.advance) {
      const o = state.orders.find(x => x.id === body.advance);
      const next = { Received: 'Making', Making: 'Ready', Ready: 'Picked Up' };
      if (o && next[o.status]) Object.assign(o, { status: next[o.status], updated_at: new Date().toISOString() });
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ down: state.down, open: state.open, orders: state.orders.map(publicOrder) }));
  }

  if (url.pathname.startsWith('/api/v2/')) {
    await new Promise(r => setTimeout(r, LATENCY));
    return api(req, res, url.pathname.slice('/api/v2'.length), url).catch(err => {
      console.error(err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end('{"error":"Server error"}');
    });
  }
  if (STATIC) return serveStatic(req, res, url.pathname);
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end('{"error":"Not found"}');
}).listen(PORT, () => {
  console.log(`Mock streeter-api on http://localhost:${PORT}/api/v2${STATIC ? ` (serving ${STATIC} too)` : ''}`);
  console.log('Passwords: owner "own", staff "stf", friend "frd", customer "cus"');
});
