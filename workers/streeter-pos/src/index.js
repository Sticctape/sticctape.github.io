// streeter-pos Worker: serves https://streeter.cc/api/*
//
// Routes
//   POST   /api/login                  { password } -> { ok, role, token }
//   POST   /api/order                  (customer, friend, staff, owner)
//   GET    /api/orders/:id             (public, order IDs are random)
//   DELETE /api/orders/:id             (staff/owner any order; customer/friend only their own, while "Received")
//   GET    /api/all-orders             (staff, owner)
//   POST   /api/status/:id/:status     (staff, owner)
//   GET    /api/bar-cocktails          (public; full specs only for friend/staff/owner)
//   GET    /api/seasonal-menu          (public; full specs only for friend/staff/owner)
//
// Roles: owner, staff, friend (FRIEND_PASSWORD, sees specs), customer (CUSTOMER_PASSWORD,
// the party/QR guest password: can order, no specs).
// Session tokens are HS256 JWTs signed with JWT_SECRET (shared with the inventory Worker).
// Each carries `v`; bump <ROLE>_TOKEN_VERSION to log out every holder of that role.

const ALLOWED_ORIGINS = [
  'https://streeter.cc',
  'https://bar.streeter.cc',
  'https://sticctape.github.io',
];

const VALID_STATUSES = ['Received', 'Making', 'Ready', 'Picked Up'];
const ROLES = ['owner', 'staff', 'friend', 'customer'];
const TOKEN_TTL_SECONDS = {
  owner: 24 * 60 * 60,
  staff: 24 * 60 * 60,
  friend: 7 * 24 * 60 * 60,
  customer: 8 * 60 * 60, // one party night
};
const ROLES_WITH_FULL_SPECS = ['owner', 'staff', 'friend'];
const ORDER_TTL_SECONDS = 2 * 24 * 60 * 60;

function tokenVersion(role, env) {
  return String(env[`${role.toUpperCase()}_TOKEN_VERSION`] || '1');
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function allowedOrigins(env) {
  const dev = (env.DEV_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
  return ALLOWED_ORIGINS.concat(dev);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Staff-Token, Authorization',
    'Vary': 'Origin, X-Staff-Token, Authorization',
  };
}

function json(data, status, h, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...h, ...extra },
  });
}

async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

// ---------------------------------------------------------------------------
// Tokens (HS256 JWT via Web Crypto)
// ---------------------------------------------------------------------------

const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(str) {
  const pad = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  return Uint8Array.from(atob(pad), c => c.charCodeAt(0));
}

async function hmacKey(secret, usage) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

async function signToken(role, env) {
  const now = Math.floor(Date.now() / 1000);
  const jti = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(enc.encode(JSON.stringify({
    sub: role, jti, v: tokenVersion(role, env), iat: now, exp: now + TOKEN_TTL_SECONDS[role],
  })));
  const key = await hmacKey(env.JWT_SECRET, 'sign');
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${payload}`)));
  return `${header}.${payload}.${b64url(sig)}`;
}

// Returns the verified session `{ role, jti }`, or null.
async function verifyToken(token, env) {
  if (!token || !env.JWT_SECRET) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
    if (header.alg !== 'HS256') return null;
    const key = await hmacKey(env.JWT_SECRET, 'verify');
    const ok = await crypto.subtle.verify('HMAC', key, b64urlToBytes(s), enc.encode(`${h}.${p}`));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
    if (!payload.exp || Date.now() / 1000 > payload.exp) return null;
    if (!ROLES.includes(payload.sub)) return null;
    if (String(payload.v || '') !== tokenVersion(payload.sub, env)) return null;
    return { role: payload.sub, jti: String(payload.jti || '') };
  } catch {
    return null;
  }
}

function extractToken(request) {
  const staffHeader = request.headers.get('X-Staff-Token');
  if (staffHeader) return staffHeader.trim();
  const auth = request.headers.get('Authorization') || '';
  return auth.replace(/^Bearer\s+/i, '').trim() || null;
}

// Constant-time password check: compare HMAC digests instead of raw strings.
async function passwordMatches(given, expected, env) {
  if (!expected || typeof given !== 'string' || !given) return false;
  const key = await hmacKey(env.JWT_SECRET, 'sign');
  const [a, b] = await Promise.all([
    crypto.subtle.sign('HMAC', key, enc.encode(given)),
    crypto.subtle.sign('HMAC', key, enc.encode(expected)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Rate limiting via the Workers Rate Limiting binding (see wrangler.toml).
// If the binding is missing (e.g. local dev), requests are allowed.
async function rateLimited(limiter, key) {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key });
  return !success;
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

async function sha256Hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}

function newOrderId() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// ---------------------------------------------------------------------------
// Bar Assistant proxy
// ---------------------------------------------------------------------------

function baConfig(env) {
  return {
    base: env.BAR_ASSISTANT_URL || 'https://bar-api.streeter.cc',
    barId: env.BAR_ASSISTANT_BAR_ID || '1',
    headers: {
      'Accept': 'application/json',
      'Authorization': `Bearer ${env.BAR_ASSISTANT_TOKEN}`,
      'Bar-Assistant-Bar-Id': env.BAR_ASSISTANT_BAR_ID || '1',
    },
  };
}

async function fetchCollections(env) {
  const { base, barId, headers } = baConfig(env);
  const resp = await fetch(`${base}/api/bars/${barId}/collections?per_page=100`, { headers });
  if (!resp.ok) throw new Error(`Collections fetch failed: ${resp.status}`);
  const data = await resp.json();
  return data.data || [];
}

async function fetchCocktailDetails(ids, env) {
  const { base, headers } = baConfig(env);
  const map = {};
  await Promise.all([...ids].map(async id => {
    const r = await fetch(`${base}/api/cocktails/${id}?include=ingredients,images,tags,glass,method`, { headers });
    if (!r.ok) return;
    const body = await r.json();
    const c = body.data || body;
    if (!c || !c.id) return;
    map[id] = {
      id: c.id,
      name: c.name,
      slug: c.slug,
      in_bar_shelf: c.in_bar_shelf ?? false,
      abv: c.abv ?? null,
      garnish: c.garnish ?? null,
      tags: (c.tags || []).map(t => t.name ?? t),
      glass: c.glass?.name ?? null,
      method: c.method?.name ?? null,
      image_url: c.images?.[0]?.url ?? null,
      instructions: c.instructions ?? null,
      ingredients: (c.ingredients || []).map(i => ({
        name: i.ingredient?.name ?? '',
        amount: i.amount ?? null,
        amount_max: i.amount_max ?? null,
        units: i.units ?? '',
        optional: i.optional ?? false,
        in_shelf: i.in_shelf ?? i.in_bar_shelf ?? false,
      })),
    };
  }));
  return map;
}

// Guests get names, photo, tags and ingredient names only. Specs stay server-side.
function publicView(c) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    in_bar_shelf: c.in_bar_shelf,
    tags: c.tags,
    image_url: c.image_url,
    ingredients: c.ingredients.map(i => ({ name: i.name, optional: i.optional })),
  };
}

function viewFor(role) {
  return ROLES_WITH_FULL_SPECS.includes(role) ? (c => c) : publicView;
}

// Guest responses can be cached publicly; anything with specs must not be.
function cacheHeaders(role, maxAge) {
  return ROLES_WITH_FULL_SPECS.includes(role)
    ? { 'Cache-Control': 'private, no-store' }
    : { 'Cache-Control': `public, max-age=${maxAge}` };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origins = allowedOrigins(env);
    const requestOrigin = request.headers.get('Origin');
    const allowedOrigin = requestOrigin && origins.includes(requestOrigin) ? requestOrigin : null;

    if (requestOrigin && !allowedOrigin) {
      return new Response('CORS origin not allowed', { status: 403 });
    }
    const h = corsHeaders(allowedOrigin || 'https://streeter.cc');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: h });
    }

    if (!env.JWT_SECRET) {
      return json({ error: 'Server not configured' }, 503, h);
    }

    const path = url.pathname.replace(/\/$/, '');
    const session = await verifyToken(extractToken(request), env);
    const role = session ? session.role : null;

    try {
      // ----- Login -------------------------------------------------------
      // One endpoint checks every password, so a guest's login costs one attempt.
      // Limit is per IP and generous, because a whole party shares the home IP.
      if (path === '/api/login' && request.method === 'POST') {
        if (await rateLimited(env.LOGIN_LIMITER, `login:${clientIp(request)}`)) {
          return json({ error: 'Too many attempts, try again in a minute' }, 429, h);
        }
        const body = await readJson(request);
        if (!body) return json({ error: 'Invalid JSON' }, 400, h);
        const candidates = [
          ['owner', env.OWNER_PASSWORD],
          ['staff', env.STAFF_PASSWORD],
          ['friend', env.FRIEND_PASSWORD],
          ['customer', env.CUSTOMER_PASSWORD],
        ];
        let matched = null;
        for (const [r, pw] of candidates) {
          // check all of them so timing doesn't reveal which role matched
          if (await passwordMatches(body.password, pw, env) && !matched) matched = r;
        }
        if (!matched) return json({ error: 'Invalid password' }, 401, h);
        return json({ ok: true, role: matched, token: await signToken(matched, env) }, 200, h);
      }

      // ----- Orders ------------------------------------------------------
      if (path === '/api/order' && request.method === 'POST') {
        if (!role) return json({ error: 'Sign in to order' }, 401, h);
        // Per session (one phone) and a looser per-IP cap for the whole house.
        if (await rateLimited(env.ORDER_LIMITER, `order:${session.jti}`)
          || await rateLimited(env.ORDER_IP_LIMITER, `order-ip:${clientIp(request)}`)) {
          return json({ error: 'Slow down - too many orders, try again in a minute' }, 429, h);
        }
        const body = await readJson(request);
        if (!body) return json({ error: 'Invalid JSON' }, 400, h);

        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
        const drink = typeof body.drink === 'string' ? body.drink.trim().slice(0, 120) : '';
        const qty = Number.isFinite(body.qty) ? body.qty : parseInt(body.qty, 10);
        const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 120) : '';
        if (!name || !drink || !Number.isInteger(qty) || qty < 1 || qty > 20) {
          return json({ error: 'Missing or invalid fields' }, 400, h);
        }

        let orderId = newOrderId();
        while (await env.ORDERS_KV.get(`order:${orderId}`)) orderId = newOrderId();

        const ts = new Date().toISOString();
        const order = {
          orderId, name, drink, qty, notes, status: 'Received', createdAt: ts, updatedAt: ts,
          ownerHash: await sha256Hex(session.jti),
        };
        await env.ORDERS_KV.put(`order:${orderId}`, JSON.stringify(order), { expirationTtl: ORDER_TTL_SECONDS });
        return json({ ok: true, orderId }, 200, h);
      }

      const orderMatch = path.match(/^\/api\/orders\/([A-Za-z0-9]+)$/);
      if (orderMatch && request.method === 'GET') {
        const data = await env.ORDERS_KV.get(`order:${orderMatch[1]}`);
        if (!data) return json({ error: 'Order not found' }, 404, h);
        const { ownerHash, ...publicOrder } = JSON.parse(data);
        return json(publicOrder, 200, h, { 'Cache-Control': 'no-store' });
      }

      if (orderMatch && request.method === 'DELETE') {
        if (!role) return json({ error: 'Unauthorized' }, 401, h);
        const key = `order:${orderMatch[1]}`;
        const data = await env.ORDERS_KV.get(key);
        if (!data) return json({ error: 'Order not found' }, 404, h);
        if (role === 'customer' || role === 'friend') {
          const order = JSON.parse(data);
          if (order.ownerHash !== await sha256Hex(session.jti)) return json({ error: 'Not your order' }, 403, h);
          if (order.status !== 'Received') return json({ error: 'Order already in progress' }, 409, h);
        }
        await env.ORDERS_KV.delete(key);
        return json({ ok: true, deleted: orderMatch[1] }, 200, h);
      }

      if (path === '/api/all-orders' && request.method === 'GET') {
        if (role !== 'staff' && role !== 'owner') return json({ error: 'Unauthorized' }, 401, h);
        const keys = [];
        let cursor;
        do {
          const page = await env.ORDERS_KV.list({ prefix: 'order:', cursor });
          keys.push(...page.keys);
          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);
        const orders = (await Promise.all(keys.map(k => env.ORDERS_KV.get(k.name))))
          .filter(Boolean)
          .map(s => { const { ownerHash, ...o } = JSON.parse(s); return o; })
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return json({ orders }, 200, h, { 'Cache-Control': 'no-store' });
      }

      const statusMatch = path.match(/^\/api\/status\/([A-Za-z0-9]+)\/([^/]+)$/);
      if (statusMatch && request.method === 'POST') {
        if (role !== 'staff' && role !== 'owner') return json({ error: 'Unauthorized' }, 401, h);
        let newStatus;
        try { newStatus = decodeURIComponent(statusMatch[2]); } catch { return json({ error: 'Invalid status value' }, 400, h); }
        if (!VALID_STATUSES.includes(newStatus)) return json({ error: 'Invalid status value' }, 400, h);
        const key = `order:${statusMatch[1]}`;
        const existing = await env.ORDERS_KV.get(key);
        if (!existing) return json({ error: 'Order not found' }, 404, h);
        const order = JSON.parse(existing);
        order.status = newStatus;
        order.updatedAt = new Date().toISOString();
        await env.ORDERS_KV.put(key, JSON.stringify(order), { expirationTtl: ORDER_TTL_SECONDS });
        return json({ ok: true, status: newStatus }, 200, h);
      }

      // ----- Bar Assistant proxy ----------------------------------------
      if ((path === '/api/bar-cocktails' || path === '/api/seasonal-menu') && request.method === 'GET') {
        if (!env.BAR_ASSISTANT_TOKEN) return json({ error: 'Bar assistant not configured' }, 503, h);
        const view = viewFor(role);
        const allCols = await fetchCollections(env);

        if (path === '/api/bar-cocktails') {
          const targets = (env.BAR_COLLECTION_NAMES || '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean);
          const cols = targets.map(t => allCols.find(c => c.name.toLowerCase() === t)).filter(Boolean);
          const seen = new Set();
          const plan = cols.map(col => {
            const ids = (col.cocktails || []).map(c => c.id).filter(id => !seen.has(id) && seen.add(id));
            return { id: col.id, name: col.name, ids };
          }).filter(p => p.ids.length);
          const details = await fetchCocktailDetails(seen, env);
          const result = {
            collections: plan.map(p => ({
              id: p.id,
              name: p.name,
              cocktails: p.ids.map(id => details[id]).filter(Boolean).map(view),
            })),
          };
          return json(result, 200, h, cacheHeaders(role, 300));
        }

        const target = (env.SEASONAL_MENU_COLLECTION || 'Seasonal Menu').toLowerCase();
        const col = allCols.find(c => c.name.toLowerCase() === target);
        if (!col) return json({ collection_name: 'Seasonal Menu', cocktails: [] }, 200, h, cacheHeaders(role, 60));
        const ids = (col.cocktails || []).map(c => c.id);
        const details = await fetchCocktailDetails(ids, env);
        const result = {
          collection_name: col.name,
          cocktails: ids.map(id => details[id]).filter(Boolean).map(view),
        };
        return json(result, 200, h, cacheHeaders(role, 120));
      }

      return json({ error: 'Not found' }, 404, h);
    } catch (err) {
      console.error('Unhandled error', path, err);
      return json({ error: 'Server error' }, 500, h);
    }
  },
};
