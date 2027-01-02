// In-memory POS v2 (tabs, rounds, items, bar nights, stats) for the local mock API.
// Mirrors /mnt/project-files/pos/pos-api-contract.md. Used by mock/server.mjs, which routes every path this
// module handles (handle() returns true) before its legacy handlers.
//
// Not a real server: no persistence, PINs are hashed with plain SHA-256, push messages are only logged,
// and the 5 minute cron runs every 30 s. Test controls live under POST /__mock (see control()).

import { createHash, randomBytes, generateKeyPairSync } from 'node:crypto';

const OPEN = ['received', 'needs_reply', 'making', 'ready'];
const BASES = ['gin', 'whiskey', 'rum', 'tequila', 'mezcal', 'vodka', 'brandy', 'surprise', 'none'];
const VIBES = ['citrusy', 'boozy', 'sweet', 'bitter', 'tiki', 'smoky', 'herbal', 'fizzy', 'creamy', 'fruity', 'spicy'];
const STRENGTHS = ['light', 'normal', 'strong'];
const QUEUE_ROLES = ['owner', 'staff'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // A-Z2-9 minus I and O (easier to read out loud)
const UNDO_MS = 10 * 60000;
const AUTO_COMPLETE_MS = 30 * 60000;
const AUTO_CLOSE_MS = 4 * 3600000;

// Staff transitions (guest ones are separate endpoints). needs_reply only via /ask.
const STAFF_NEXT = {
  received: ['making', 'ready', 'declined', 'cancelled'],
  needs_reply: ['received', 'making', 'declined', 'cancelled'],
  making: ['ready', 'received', 'declined', 'cancelled'],
  ready: ['completed', 'making', 'declined'],
  completed: ['ready'],
  declined: ['received'],
  cancelled: ['received'],
};

const hex = n => randomBytes(n).toString('hex').toUpperCase();
const sha = s => createHash('sha256').update(String(s)).digest('hex');
const nowIso = () => new Date().toISOString();
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/**
 * @param {{ cocktails: any[], menuSlugs: () => string[], priceOf?: (slug: string) => number|null,
 *           onOpenChange?: (open: boolean, openedAt: string|null) => void, log?: (...a: any[]) => void }} deps
 */
export function createPos(deps) {
  const log = deps.log ?? ((...a) => console.log('[pos]', ...a));
  const vapid = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const vapidPublic = vapid.publicKey.export({ format: 'jwk' });
  // Uncompressed point 0x04 || x || y, base64url, like a real VAPID public key.
  const VAPID_KEY = Buffer.concat([Buffer.from([4]), Buffer.from(vapidPublic.x, 'base64url'), Buffer.from(vapidPublic.y, 'base64url')]).toString('base64url');

  let s;

  function reset({ empty = false, closed = false } = {}) {
    s = {
      nights: [], // { id, opened_at, closed_at }
      bar: { open: false, night_id: null, opened_at: null, paused: false, pause_message: null, eighty_six: [] },
      offMenu: true, // guests may order what isn't on tonight's menu
      tabs: new Map(), // id -> { id, name, code, pin_hash, banned, created_at, last_active }
      keys: new Map(), // sha(key) -> tab id
      rounds: [], // { id, night_id, tab_id, priority, created_at }
      items: [], // Item + round_id
      idem: new Map(), // `${tab}:${key}` -> { round_id, at }
      recoverFails: new Map(), // code -> [{ at, who }]
      ipHits: new Map(), // `${bucket}:${ip}` -> [ms]
      tabRoundHits: new Map(), // tab id -> [ms]
      push: new Map(), // endpoint -> { tab_id, session }
      events: [], // last 200 realtime events, for debugging (GET /__mock/pos)
    };
    if (!empty) seedData();
    if (!closed && !s.bar.open) openNight(Date.now() - 95 * 60000);
    if (closed && s.bar.open) closeNight('complete');
  }

  // ---- seed ---------------------------------------------------------------
  function seedData() {
    const now = Date.now();
    const at = ms => new Date(now - ms).toISOString();
    const min = 60000;
    // Two past nights for history and stats.
    const past = [
      { id: hex(5), opened_at: at(8 * 24 * 60 * min), closed_at: at(8 * 24 * 60 * min - 5 * 60 * min) },
      { id: hex(5), opened_at: at(2 * 24 * 60 * min), closed_at: at(2 * 24 * 60 * min - 4 * 60 * min) },
    ];
    s.nights.push(...past);
    const priya = addTab('Priya', '1234', 'PRYA', at(9 * 24 * 60 * min));
    const jordan = addTab('Jordan', null, 'JRDN', at(9 * 24 * 60 * min));
    const sam = addTab('Sam', null, null, at(3 * 24 * 60 * min));
    const alex = addTab('Alex', '4321', null, at(3 * 24 * 60 * min));
    const morgan = addTab('Morgan', null, null, at(60 * min));
    // Known demo keys so tools can act as these guests: X-Tab-Key: demo-priya etc.
    s.keys.set(sha('demo-priya'), priya.id);
    s.keys.set(sha('demo-jordan'), jordan.id);

    const pastRound = (night, tab, minsIn, items) => {
      const created = new Date(Date.parse(night.opened_at) + minsIn * min).toISOString();
      const r = { id: hex(5), night_id: night.id, tab_id: tab.id, priority: false, created_at: created };
      s.rounds.push(r);
      for (const it of items) {
        const item = makeItem(r, it, created);
        const done = new Date(Date.parse(created) + 9 * min).toISOString();
        Object.assign(item, { status: it.status ?? 'completed', status_reason: it.reason ?? null, ready_at: new Date(Date.parse(created) + 7 * min).toISOString(), completed_at: (it.status ?? 'completed') === 'completed' ? done : null, updated_at: done, version: 4, rating: it.rating ?? 0, made_name: it.made_name ?? null, messages: it.messages ?? [] });
        s.items.push(item);
      }
      return r;
    };
    pastRound(past[0], priya, 20, [{ slug: 'london-fog', rating: 1 }, { slug: 'painkiller', for_name: 'Dev' }]);
    pastRound(past[0], jordan, 45, [{ slug: 'final-ward' }]);
    pastRound(past[0], priya, 95, [{ custom: { base: 'mezcal', vibes: ['smoky', 'citrusy'], strength: 'strong', avoid: '', description: 'Something like a Paloma but smokier', bartenders_choice: false, no_alcohol: false }, made_name: 'Smoky Paloma riff', rating: 1, messages: [{ from: 'bar', body: 'Out of grapefruit soda - fresh grapefruit OK?', at: at(8 * 24 * 60 * min - 100 * min) }, { from: 'guest', body: 'Even better', at: at(8 * 24 * 60 * min - 99 * min) }] }]);
    pastRound(past[1], priya, 30, [{ slug: 'amelia' }, { slug: 'corpse-reviver-2', status: 'declined', reason: 'Out of Lillet tonight' }]);
    pastRound(past[1], sam, 50, [{ slug: 'painkiller', rating: -1 }]);
    pastRound(past[1], alex, 70, [{ slug: 'wedding-old-fashioned' }, { slug: 'wedding-old-fashioned', for_name: 'Jamie' }]);

    // Tonight (opened 95 min ago), with a live queue for the bartender screen.
    openNight(now - 95 * min);
    const night = currentNight();
    const liveRound = (tab, agoMin, items, priority = false) => {
      const created = at(agoMin * min);
      const r = { id: hex(5), night_id: night.id, tab_id: tab.id, priority, created_at: created };
      s.rounds.push(r);
      for (const it of items) {
        const item = makeItem(r, it, created);
        if (it.status) {
          item.status = it.status;
          item.version = it.status === 'received' ? 1 : 2;
          item.updated_at = at(Math.max(0, agoMin - 2) * min);
          if (it.status === 'ready') item.ready_at = item.updated_at;
          if (it.status === 'completed') { item.ready_at = at((agoMin - 3) * min); item.completed_at = at((agoMin - 5) * min); }
        }
        if (it.messages) item.messages = it.messages;
        if (it.status_reason) item.status_reason = it.status_reason;
        s.items.push(item);
      }
    };
    liveRound(jordan, 40, [{ slug: 'final-ward', status: 'completed' }]);
    liveRound(jordan, 9, [{ slug: 'final-ward', status: 'making', options: { sweet: 'less', strength: 'stronger', base: { name: 'Del Maguey Vida Mezcal', from: 'Rittenhouse Rye Whiskey' } } }, { slug: 'painkiller', for_name: 'Casey', status: 'received' }]);
    liveRound(sam, 6, [{ slug: 'london-fog', notes: 'One without egg white please' }, { custom: { base: 'gin', vibes: ['herbal', 'fizzy'], strength: 'light', avoid: 'Peanuts (allergy)', description: 'Something refreshing, not too sweet', bartenders_choice: false, no_alcohol: false } }]);
    liveRound(alex, 12, [{ slug: 'wedding-old-fashioned', status: 'ready' }]);
    liveRound(morgan, 3, [{ custom: { base: 'surprise', vibes: [], strength: null, avoid: '', description: '', bartenders_choice: true, no_alcohol: false }, status: 'needs_reply', messages: [{ from: 'bar', body: 'Stirred or shaken kind of night?', at: at(2 * min) }] }]);
    liveRound(morgan, 1, [{ slug: 'amelia' }], true);
  }

  function addTab(name, pin, code, created) {
    const t = { id: hex(6), name, code: code ?? newCode(), pin_hash: pin ? hashPin(pin) : null, banned: false, created_at: created ?? nowIso(), last_active: created ?? nowIso() };
    s.tabs.set(t.id, t);
    return t;
  }
  function newCode() {
    for (;;) {
      const c = Array.from(randomBytes(4), b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
      if (![...s.tabs.values()].some(t => t.code === c)) return c;
    }
  }
  const hashPin = pin => sha(`pin:${pin}`);

  function makeItem(round, it, created) {
    const custom = it.custom ? { ...it.custom } : null;
    const c = it.slug ? deps.cocktails.find(x => x.slug === it.slug) : null;
    return {
      id: hex(5), round_id: round.id, type: custom ? 'custom' : 'menu',
      cocktail_slug: c ? c.slug : null, cocktail_name: c ? c.name : 'Custom request', custom, options: it.options ?? null,
      made_slug: null, made_name: null, for_name: it.for_name || null, notes: it.notes ?? '',
      status: 'received', status_reason: null, version: 1, rating: 0, messages: [], ba_cocktail_id: null,
      created_at: created, updated_at: created, ready_at: null, completed_at: null,
    };
  }

  // ---- bar nights -----------------------------------------------------------
  const currentNight = () => (s.bar.night_id ? s.nights.find(n => n.id === s.bar.night_id) : null);
  function openNight(atMs = Date.now()) {
    const n = { id: hex(5), opened_at: new Date(atMs).toISOString(), closed_at: null };
    s.nights.push(n);
    s.bar = { open: true, night_id: n.id, opened_at: n.opened_at, paused: false, pause_message: null, eighty_six: [] };
    deps.onOpenChange?.(true, n.opened_at);
    emit('bar.updated', { bar: barState() });
  }
  function closeNight(mode) {
    const n = currentNight();
    let affected = 0;
    if (n) {
      for (const it of s.items) {
        if (!OPEN.includes(it.status) || roundOf(it)?.night_id !== n.id) continue;
        affected++;
        if (mode === 'complete') setStatus(it, 'completed', 'bar_closed');
        else setStatus(it, 'cancelled', 'Bar closed');
      }
      n.closed_at = nowIso();
    }
    s.bar = { open: false, night_id: null, opened_at: null, paused: false, pause_message: null, eighty_six: [] };
    deps.onOpenChange?.(false, null);
    emit('bar.updated', { bar: barState() });
    return affected;
  }
  const barState = () => ({ ...s.bar, eighty_six: [...s.bar.eighty_six], off_menu: s.offMenu, party: deps.party?.() ?? null });

  // ---- views ----------------------------------------------------------------
  const roundOf = it => s.rounds.find(r => r.id === it.round_id);
  const itemView = it => ({ ...it, custom: it.custom ? { ...it.custom, vibes: [...it.custom.vibes] } : null, messages: it.messages.map(m => ({ ...m })) });
  function drinksTonight(tabId) {
    const n = currentNight();
    if (!n) return 0;
    return s.items.filter(it => { const r = roundOf(it); return r?.tab_id === tabId && r.night_id === n.id && !['cancelled', 'declined'].includes(it.status); }).length;
  }
  const tabView = t => ({ id: t.id, name: t.name, code: t.code, has_pin: !!t.pin_hash, banned: t.banned, kiosk: !!t.kiosk, created_at: t.created_at, drinks_tonight: drinksTonight(t.id) });
  function roundView(r) {
    const t = s.tabs.get(r.tab_id) ?? { id: r.tab_id, name: 'Deleted tab', code: '----' };
    return {
      id: r.id, night_id: r.night_id, priority: r.priority, created_at: r.created_at,
      tab: { id: t.id, name: t.name, code: t.code, drinks_tonight: drinksTonight(t.id), kiosk: !!t.kiosk },
      items: s.items.filter(it => it.round_id === r.id).map(itemView),
    };
  }
  const roundOpen = r => s.items.some(it => it.round_id === r.id && OPEN.includes(it.status));

  function setStatus(it, status, reason = null) {
    const ts = nowIso();
    it.status = status;
    it.status_reason = reason;
    it.version++;
    it.updated_at = ts;
    if (status === 'ready') it.ready_at = ts;
    if (status === 'completed') it.completed_at = ts;
    if (status !== 'completed' && status !== 'ready') it.completed_at = null;
    if (['received', 'making', 'needs_reply'].includes(status)) it.ready_at = null;
    emit('item.updated', { item: itemView(it), round_id: it.round_id });
    if (['ready', 'declined', 'needs_reply'].includes(status)) pushTo(roundOf(it)?.tab_id, it);
  }
  function emit(type, data) {
    s.events.push({ type, at: nowIso(), ...data });
    if (s.events.length > 200) s.events.shift();
  }
  function pushTo(tabId, it) {
    const subs = [...s.push.entries()].filter(([, v]) => v.tab_id === tabId);
    if (!subs.length) return;
    const name = it.made_name || it.cocktail_name;
    const body = it.status === 'ready' ? `${name} is ready at the bar` : it.status === 'declined' ? `${name}${it.status_reason ? `: ${it.status_reason}` : ' could not be made'}` : `The bartender asks: ${it.messages.at(-1)?.body ?? ''}`;
    log(`push x${subs.length}`, body);
  }

  // ---- rate limits ------------------------------------------------------------
  function hit(map, key, windowMs, max) {
    const list = (map.get(key) || []).filter(t => Date.now() - t < windowMs);
    if (list.length >= max) { map.set(key, list); return false; }
    list.push(Date.now());
    map.set(key, list);
    return true;
  }

  // ---- validation -------------------------------------------------------------
  function parseCustom(c) {
    if (!c || typeof c !== 'object') return null;
    const base = c.base == null ? null : BASES.includes(c.base) ? c.base : undefined;
    if (base === undefined) return null;
    if (!Array.isArray(c.vibes ?? []) || !(c.vibes ?? []).every(v => VIBES.includes(v))) return null;
    const strength = c.strength == null ? null : STRENGTHS.includes(c.strength) ? c.strength : undefined;
    if (strength === undefined) return null;
    if (typeof c.avoid === 'string' && c.avoid.length > 120) return null;
    if (typeof c.description === 'string' && c.description.length > 280) return null;
    const spec = {
      base, vibes: [...new Set(c.vibes ?? [])], strength, avoid: clean(c.avoid, 120), description: clean(c.description, 280),
      bartenders_choice: !!c.bartenders_choice, no_alcohol: !!c.no_alcohol,
    };
    if (spec.no_alcohol) spec.base = 'none';
    const said = spec.base || spec.vibes.length || spec.description || spec.bartenders_choice || spec.no_alcohol;
    return said ? spec : null;
  }

  // ---- receipt ------------------------------------------------------------------
  function priceFor(name, slug) {
    const p = slug ? deps.priceOf?.(slug) : null;
    if (typeof p === 'number' && p > 0) return p;
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return 11 + (h % 6);
  }
  const priced = it => {
    const custom = it.type === 'custom';
    const name = custom ? `${it.made_name || 'Custom request'} + bartender's ego surcharge` : it.made_name || it.cocktail_name;
    return { name, price: custom ? 18 : priceFor(name, it.made_slug || it.cocktail_slug), cost: custom && !it.made_slug ? null : Math.round(name.length * 23) / 100 };
  };
  const sums = lines => {
    const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
    return { subtotal, tax_label: 'Good vibes tax 0%', tax: 0, tip_label: 'Friendship discount 100%', tip: -subtotal, total: 0 };
  };
  function receipt(tab, nightParam) {
    const night = nightParam === 'all' ? null : s.nights.find(n => n.id === nightParam) ?? null;
    const items = s.items.filter(it => {
      const r = roundOf(it);
      return r?.tab_id === tab.id && it.status === 'completed' && (!night || r.night_id === night.id);
    }).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const lines = [];
    for (const it of items) {
      const { name, price } = priced(it);
      const for_name = it.for_name || null;
      const same = lines.find(l => l.name === name && l.for_name === for_name && l.price === price);
      if (same) same.qty++;
      else lines.push({ name, for_name, qty: 1, price });
    }
    return {
      tab: tabView(tab),
      night: night ? { id: night.id, opened_at: night.opened_at } : null,
      lines, ...sums(lines),
      footer: [
        '$0.00 DUE - paid in friendship',
        items.length ? `${items.length} drink${items.length === 1 ? '' : 's'} enjoyed at Streeters` : 'Nothing enjoyed yet. The night is young.',
        'No refunds on hangovers',
      ],
    };
  }
  function partyReceipt(night) {
    const lines = [], tabs = [];
    let cost = 0, unknown = 0;
    for (const it of s.items) {
      const r = roundOf(it);
      if (r?.night_id !== night.id || it.status !== 'completed') continue;
      const p = priced(it);
      const line = lines.find(l => l.name === p.name && l.price === p.price) ?? lines[lines.push({ name: p.name, qty: 0, price: p.price, cost: null }) - 1];
      line.qty++;
      if (p.cost === null) unknown++;
      else { cost += p.cost; line.cost = Math.round(((line.cost ?? 0) + p.cost) * 100) / 100; }
      const name = s.tabs.get(r.tab_id)?.name ?? 'Somebody';
      const tab = tabs.find(t => t.name === name) ?? tabs[tabs.push({ name, qty: 0, total: 0 }) - 1];
      tab.qty++;
      tab.total += p.price;
    }
    const most = (a, b) => b.qty - a.qty || a.name.localeCompare(b.name);
    const n = lines.reduce((a, l) => a + l.qty, 0);
    return {
      night: { id: night.id, opened_at: night.opened_at, closed_at: night.closed_at ?? null },
      lines: lines.sort(most), tabs: tabs.sort(most), ...sums(lines),
      footer: ['$0.00 DUE - paid in friendship', `${n} drinks enjoyed by ${tabs.length} guests`, 'The bartender would like to sit down now.'],
      cost: {
        total: Math.round(cost * 100) / 100, unknown,
        paid: n ? ['Bourbon Whiskey', 'Falernum'] : [], listed: n ? ['Campari'] : [], guessed: n ? ['Gin', 'Maraschino Liqueur', 'Sweet Vermouth'] : [],
      },
    };
  }

  // ---- stats --------------------------------------------------------------------
  function nightSummary(n) {
    const rounds = s.rounds.filter(r => r.night_id === n.id);
    const items = s.items.filter(it => rounds.some(r => r.id === it.round_id));
    return { id: n.id, opened_at: n.opened_at, closed_at: n.closed_at, items_completed: items.filter(i => i.status === 'completed').length, tabs: new Set(rounds.map(r => r.tab_id)).size };
  }
  function nightStats(n) {
    const rounds = s.rounds.filter(r => r.night_id === n.id);
    const items = s.items.filter(it => rounds.some(r => r.id === it.round_id));
    const count = st => items.filter(i => i.status === st).length;
    const made = items.filter(i => i.ready_at);
    const avg = made.length ? Math.round(made.reduce((a, i) => a + (Date.parse(i.ready_at) - Date.parse(i.created_at)) / 1000, 0) / made.length) : null;
    const tally = (list, key) => {
      const m = new Map();
      for (const x of list) { const k = key(x); m.set(k, (m.get(k) ?? 0) + 1); }
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const served = items.filter(i => i.status === 'completed');
    return {
      night: nightSummary(n),
      totals: { rounds: rounds.length, items: items.length, completed: count('completed'), declined: count('declined'), cancelled: count('cancelled'), customs: items.filter(i => i.type === 'custom').length },
      avg_make_seconds: avg,
      top_drinks: tally(served, i => i.made_name || i.cocktail_name).slice(0, 10).map(([name, c]) => ({ name, count: c })),
      top_tabs: tally(served, i => roundOf(i).tab_id).slice(0, 10).map(([id, c]) => { const t = s.tabs.get(id); return { name: t?.name ?? 'Deleted tab', code: t?.code ?? '----', count: c }; }),
      by_hour: tally(items, i => i.created_at.slice(0, 13) + ':00:00Z').sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([hour, c]) => ({ hour, count: c })),
    };
  }
  function csv(from, to, night) {
    const esc = v => { const t = v == null ? '' : String(v); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const head = 'night_id,round_id,item_id,created_at,tab_name,tab_code,type,drink,for_name,status,status_reason,ready_seconds,rating';
    const rows = s.items.filter(it => (!night || roundOf(it)?.night_id === night) && (!from || it.created_at >= from) && (!to || it.created_at <= `${to}\uffff`)).map(it => {
      const r = roundOf(it);
      const t = s.tabs.get(r.tab_id);
      const ready = it.ready_at ? Math.round((Date.parse(it.ready_at) - Date.parse(it.created_at)) / 1000) : '';
      return [r.night_id, r.id, it.id, it.created_at, t?.name, t?.code, it.type, it.made_name || it.cocktail_name, it.for_name, it.status, it.status_reason, ready, it.rating].map(esc).join(',');
    });
    return `${[head, ...rows].join('\n')}\n`;
  }

  // ---- cron -----------------------------------------------------------------------
  function cron(now = Date.now()) {
    for (const it of s.items) if (it.status === 'ready' && it.ready_at && now - Date.parse(it.ready_at) >= AUTO_COMPLETE_MS) setStatus(it, 'completed', 'auto');
    const n = currentNight();
    if (n && now - Date.parse(n.opened_at) >= AUTO_CLOSE_MS) {
      const rounds = s.rounds.filter(r => r.night_id === n.id);
      const recentRound = rounds.some(r => now - Date.parse(r.created_at) < AUTO_CLOSE_MS);
      const recentProgress = s.items.some(it => OPEN.includes(it.status) && rounds.some(r => r.id === it.round_id) && now - Date.parse(it.updated_at) < AUTO_CLOSE_MS);
      if (!recentRound && !recentProgress) closeNight('cancel');
    }
  }
  const cronTimer = setInterval(() => cron(), 30000);
  cronTimer.unref?.();

  // ---- HTTP -------------------------------------------------------------------------
  /**
   * Handles a /api/v2 request if it belongs to POS v2. Returns true when handled.
   * ctx: { method, path, url, headers, session: {role, jti}|null, ip, body: () => Promise<any>, send(status, json, extraHeaders?), sendText(status, text, type) }
   */
  async function handle(ctx) {
    const { method, path, url, session } = ctx;
    const role = session?.role ?? null;
    const send = ctx.send;
    const err = (status, error, code, extra = {}) => send(status, { error, ...(code ? { code } : {}), ...extra });
    let m;

    // Same codes as the real API: 401 login_required (no session), 403 forbidden (wrong role).
    const needSession = () => (session ? false : (err(401, 'Sign in first', 'login_required'), true));
    const needStaff = () => (QUEUE_ROLES.includes(role) ? false : (session ? err(403, 'Bar staff only', 'forbidden') : err(401, 'Sign in first', 'login_required'), true));
    const needOwner = () => (role === 'owner' ? false : (session ? err(403, 'Owner only', 'forbidden') : err(401, 'Sign in first', 'login_required'), true));
    const tabFromKey = () => {
      const key = ctx.headers['x-tab-key'];
      if (!key) return null;
      const id = s.keys.get(sha(key));
      return id ? s.tabs.get(id) ?? null : null;
    };
    /** Session + tab key, or sends the error and returns null. */
    const needTab = () => {
      if (needSession()) return null;
      const t = tabFromKey();
      if (!t) { err(401, 'Open a tab first', 'tab_required'); return null; }
      if (t.banned) { err(403, 'This tab has been closed by the bar. Talk to the bartender.', 'tab_banned'); return null; }
      t.last_active = nowIso();
      return t;
    };
    const ownItem = (tab, id) => {
      const it = s.items.find(x => x.id === id);
      return it && roundOf(it)?.tab_id === tab.id ? it : null;
    };

    // ---- bar / menu ----
    if (method === 'POST' && path === '/bar/open') {
      if (needStaff()) return true;
      if (!s.bar.open) openNight();
      const n = currentNight();
      // Real API shape: { open, session: { id, opened_at }, bar: BarState }
      return send(200, { open: true, session: { id: n.id, opened_at: n.opened_at }, bar: barState() }), true;
    }
    if (method === 'POST' && path === '/bar/close') {
      if (needStaff()) return true;
      const body = (await ctx.body()) ?? {};
      const n = currentNight();
      const openCount = n ? s.items.filter(it => OPEN.includes(it.status) && roundOf(it)?.night_id === n.id).length : 0;
      if (openCount && !['cancel', 'complete'].includes(body.open_items)) return err(409, `${openCount} drinks are still open`, 'open_items', { count: openCount }), true;
      const affected = s.bar.open ? closeNight(body.open_items ?? 'cancel') : 0;
      return send(200, { open: false, affected }), true;
    }
    if (method === 'POST' && path === '/bar/pause') {
      if (needStaff()) return true;
      const body = (await ctx.body()) ?? {};
      if (typeof body.paused !== 'boolean') return err(400, 'paused must be true or false', 'bad_request'), true;
      if (body.message != null && (typeof body.message !== 'string' || body.message.length > 80)) return err(400, 'Message is too long (80 max)', 'bad_request'), true;
      if (!s.bar.open) return err(409, 'The bar is closed', 'closed'), true;
      s.bar.paused = body.paused;
      s.bar.pause_message = body.paused ? clean(body.message, 80) || null : null;
      emit('bar.updated', { bar: barState() });
      return send(200, barState()), true;
    }
    if (method === 'POST' && path === '/bar/off-menu') {
      if (needStaff()) return true;
      const body = (await ctx.body()) ?? {};
      if (typeof body.on !== 'boolean') return err(400, 'on must be true or false', 'bad_request'), true;
      s.offMenu = body.on;
      emit('bar.updated', { bar: barState() });
      return send(200, barState()), true;
    }
    if (method === 'POST' && path === '/menu/86') {
      if (needStaff()) return true;
      const body = (await ctx.body()) ?? {};
      // Like the real API: any well-formed slug is accepted (no menu lookup, so it works while Bar Assistant is down).
      if (typeof body.slug === 'string') body.slug = body.slug.trim().toLowerCase();
      if (typeof body.slug !== 'string' || !/^[a-z0-9-]{1,120}$/.test(body.slug) || typeof body.out !== 'boolean') return err(400, '{ slug, out } required', 'bad_request'), true;
      if (!s.bar.open) return err(409, 'The bar is closed', 'closed'), true;
      s.bar.eighty_six = body.out ? [...new Set([...s.bar.eighty_six, body.slug])] : s.bar.eighty_six.filter(x => x !== body.slug);
      emit('bar.updated', { bar: barState() });
      return send(200, barState()), true;
    }

    // ---- push ----
    if (method === 'GET' && path === '/push/key') {
      // MOCK_PUSH=0 acts like an API without VAPID keys configured.
      if (process.env.MOCK_PUSH === '0') return err(503, 'Push is not configured', 'not_configured'), true;
      return send(200, { key: VAPID_KEY }), true;
    }
    if (path === '/push/subscribe' && (method === 'POST' || method === 'DELETE')) {
      if (needSession()) return true;
      const body = (await ctx.body()) ?? {};
      if (method === 'DELETE') {
        if (typeof body.endpoint === 'string') s.push.delete(body.endpoint);
        return send(200, { ok: true }), true;
      }
      if (typeof body.endpoint !== 'string' || !/^https:\/\//.test(body.endpoint) || !body.keys?.p256dh || !body.keys?.auth) return err(400, 'Invalid push subscription'), true;
      const t = tabFromKey();
      s.push.set(body.endpoint, { tab_id: t?.id ?? null, session: session.jti });
      return send(201, { ok: true }), true;
    }

    // ---- tabs (guest) ----
    if (method === 'POST' && path === '/tabs') {
      if (needSession()) return true;
      if (!hit(s.ipHits, `tabs:${ctx.ip}`, 3600000, 30)) return err(429, 'Too many new tabs from here. Try again later.', 'rate_limited'), true;
      const body = (await ctx.body()) ?? {};
      const name = clean(body.name, 40);
      if (!name) return err(400, 'Tell us your name', 'bad_request'), true;
      if (body.pin != null && !/^\d{4}$/.test(String(body.pin))) return err(400, 'PIN must be 4 digits', 'bad_request'), true;
      const t = addTab(name, body.pin ?? null);
      const key = randomBytes(32).toString('base64url');
      s.keys.set(sha(key), t.id);
      return send(201, { tab: tabView(t), tab_key: key }), true;
    }
    if (method === 'POST' && path === '/tabs/recover') {
      if (needSession()) return true;
      const body = (await ctx.body()) ?? {};
      const code = String(body.code ?? '').replace(/^#/, '').trim().toUpperCase();
      const pin = String(body.pin ?? '');
      if (!/^[A-Z2-9]{4}$/.test(code) || !/^\d{4}$/.test(pin)) return err(400, 'Enter your 4 character tab code and 4 digit PIN', 'bad_request'), true;
      if (!hit(s.ipHits, `recover:${ctx.ip}`, 3600000, 30)) return err(429, 'Too many tries from here. Try again later.', 'rate_limited'), true;
      // Like the API: 5 wrong PINs lock out the login that typed them, 10 from everyone lock the code.
      const fails = (s.recoverFails.get(code) || []).filter(f => Date.now() - f.at < 3600000);
      if (fails.length >= 10 || fails.filter(f => f.who === session.jti).length >= 5) return err(429, 'Too many wrong PINs for this tab. Try again in an hour or ask the bartender.', 'locked'), true;
      const t = [...s.tabs.values()].find(x => x.code === code);
      if (!t || !t.pin_hash || t.pin_hash !== hashPin(pin)) {
        fails.push({ at: Date.now(), who: session.jti });
        s.recoverFails.set(code, fails);
        return err(401, 'That code and PIN do not match a tab', 'bad_pin'), true;
      }
      if (t.banned) return err(403, 'This tab has been closed by the bar. Talk to the bartender.', 'tab_banned'), true;
      const key = randomBytes(32).toString('base64url');
      s.keys.set(sha(key), t.id);
      return send(200, { tab: tabView(t), tab_key: key }), true;
    }
    if (method === 'GET' && path === '/tabs/me') {
      const t = needTab();
      return t && send(200, { tab: tabView(t) }), true;
    }
    if (method === 'PATCH' && path === '/tabs/me') {
      const t = needTab();
      if (!t) return true;
      const body = (await ctx.body()) ?? {};
      if (body.name !== undefined) {
        const name = clean(body.name, 40);
        if (!name) return err(400, 'Name cannot be empty', 'bad_request'), true;
        t.name = name;
      }
      if (body.pin !== undefined) {
        if (body.pin !== null && !/^\d{4}$/.test(String(body.pin))) return err(400, 'PIN must be 4 digits', 'bad_request'), true;
        t.pin_hash = body.pin === null ? null : hashPin(String(body.pin));
      }
      return send(200, { tab: tabView(t) }), true;
    }
    if (method === 'POST' && path === '/tabs/me/forget') {
      if (needSession()) return true;
      const key = ctx.headers['x-tab-key'];
      if (key) s.keys.delete(sha(key));
      // Optional { endpoint }: also drop this phone's push subscription.
      const body = (await ctx.body()) ?? {};
      if (typeof body.endpoint === 'string') s.push.delete(body.endpoint);
      return send(200, { ok: true }), true;
    }
    if (method === 'GET' && path === '/tabs/me/receipt') {
      const t = needTab();
      if (!t) return true;
      const night = url.searchParams.get('night') || 'all';
      if (night !== 'all' && !s.nights.some(n => n.id === night)) return err(404, 'No such night', 'not_found'), true;
      return send(200, receipt(t, night)), true;
    }

    // ---- tabs (owner) ----
    if (method === 'GET' && path === '/tabs') {
      if (needOwner()) return true;
      const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/^#/, '');
      const list = [...s.tabs.values()].filter(t => !q || t.name.toLowerCase().includes(q) || t.code.toLowerCase() === q)
        .sort((a, b) => b.last_active.localeCompare(a.last_active)).slice(0, 200).map(tabView);
      return send(200, { tabs: list }), true;
    }
    if ((m = /^\/tabs\/([A-F0-9]{12})(\/merge)?$/.exec(path))) {
      if (needOwner()) return true;
      const t = s.tabs.get(m[1]);
      if (!t) return err(404, 'Tab not found', 'not_found'), true;
      if (method === 'PATCH' && !m[2]) {
        const body = (await ctx.body()) ?? {};
        if (body.name !== undefined) { const n = clean(body.name, 40); if (!n) return err(400, 'Name cannot be empty', 'bad_request'), true; t.name = n; }
        if (body.banned !== undefined) t.banned = !!body.banned;
        return send(200, { tab: tabView(t) }), true;
      }
      if (method === 'POST' && m[2]) {
        const body = (await ctx.body()) ?? {};
        const into = s.tabs.get(body.into);
        if (!into || into.id === t.id) return err(400, 'Pick another tab to merge into', 'bad_request'), true;
        for (const r of s.rounds) if (r.tab_id === t.id) r.tab_id = into.id;
        for (const [k, v] of s.keys) if (v === t.id) s.keys.set(k, into.id);
        for (const v of s.push.values()) if (v.tab_id === t.id) v.tab_id = into.id;
        s.tabs.delete(t.id);
        return send(200, { tab: tabView(into) }), true;
      }
      if (method === 'DELETE' && !m[2]) {
        const roundIds = new Set(s.rounds.filter(r => r.tab_id === t.id).map(r => r.id));
        s.items = s.items.filter(it => !roundIds.has(it.round_id));
        s.rounds = s.rounds.filter(r => !roundIds.has(r.id));
        for (const [k, v] of s.keys) if (v === t.id) s.keys.delete(k);
        for (const [k, v] of s.push) if (v.tab_id === t.id) s.push.delete(k);
        s.tabs.delete(t.id);
        return send(200, { ok: true }), true;
      }
    }

    // ---- rounds (guest) ----
    if (method === 'POST' && path === '/rounds') {
      const t = needTab();
      if (!t) return true;
      const idem = String(ctx.headers['idempotency-key'] || '').trim();
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(idem)) return err(400, 'Idempotency-Key header is required', 'idempotency_key_required'), true;
      const prior = s.idem.get(`${t.id}:${idem}`);
      if (prior && Date.now() - prior.at < 86400000) {
        const r = s.rounds.find(x => x.id === prior.round_id);
        if (r) return send(200, { round: roundView(r) }), true;
      }
      const body = (await ctx.body()) ?? {};
      const raw = Array.isArray(body.items) ? body.items : null;
      if (!raw || raw.length < 1 || raw.length > 6) return err(400, 'A round is 1 to 6 drinks', 'bad_request'), true;
      const parsed = [];
      for (const it of raw) {
        if (!it || typeof it !== 'object') return err(400, 'Invalid item', 'bad_request'), true;
        if (typeof it.for_name === 'string' && it.for_name.length > 40) return err(400, '"For" names are 40 characters max', 'bad_request'), true;
        if (typeof it.notes === 'string' && it.notes.length > 120) return err(400, 'Notes are 120 characters max', 'bad_request'), true;
        const common = { for_name: clean(it.for_name, 40) || null, notes: clean(it.notes, 120) };
        if (it.type === 'menu' && typeof it.cocktail === 'string') parsed.push({ ...common, slug: it.cocktail, asked: it.options });
        else if (it.type === 'custom') {
          const spec = parseCustom(it.custom);
          if (!spec) return err(400, 'Tell the bartender a little about the custom drink', 'bad_request'), true;
          parsed.push({ ...common, custom: spec });
        } else return err(400, 'Invalid item', 'bad_request'), true;
      }
      if (!s.bar.open) return err(409, 'The bar is closed right now', 'closed'), true;
      if (s.bar.paused) return err(409, s.bar.pause_message || 'The bar has paused orders for a moment', 'paused', { message: s.bar.pause_message }), true;
      const staff = QUEUE_ROLES.includes(role);
      if (!staff && !hit(s.tabRoundHits, t.id, 5 * 60000, 8)) return err(429, 'Easy there - too many rounds in a few minutes. Try again shortly.', 'rate_limited'), true;
      const menu = s.offMenu && ctx.ip !== 'kiosk' ? [...deps.menuSlugs(), ...deps.cocktails.filter(c => c.in_stock).map(c => c.slug)] : deps.menuSlugs();
      const bad = parsed.map((p, i) => (p.slug && (!menu.includes(p.slug) || s.bar.eighty_six.includes(p.slug)) ? i : -1)).filter(i => i >= 0);
      if (bad.length) {
        const names = bad.map(i => deps.cocktails.find(c => c.slug === parsed[i].slug)?.name ?? parsed[i].slug);
        return err(409, `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} not available right now`, 'unavailable', { items: bad, names }), true;
      }
      const refused = parsed.map((p, i) => (p.slug && (p.options = deps.resolveOptions(p.slug, p.asked)) === undefined ? i : -1)).filter(i => i >= 0);
      if (refused.length) {
        const names = refused.map(i => deps.cocktails.find(c => c.slug === parsed[i].slug).name);
        return err(409, "One of your changes isn't available anymore", 'option_unavailable', { items: refused, names }), true;
      }
      const night = currentNight();
      const openItems = s.items.filter(it => OPEN.includes(it.status) && roundOf(it)?.tab_id === t.id);
      const newCustoms = parsed.filter(p => p.custom).length;
      if (newCustoms && openItems.filter(it => it.type === 'custom').length + newCustoms > 1) {
        return err(409, 'One custom request at a time. The bartender is still working on your last one.', 'custom_limit'), true;
      }
      if (!staff && openItems.length + parsed.length > 8) {
        return err(429, `You have ${openItems.length} drinks on the way. Grab those first.`, 'too_many_open', { open: openItems.length }), true;
      }
      const created = nowIso();
      const r = { id: hex(5), night_id: night.id, tab_id: t.id, priority: false, created_at: created };
      s.rounds.push(r);
      for (const p of parsed) s.items.push(makeItem(r, p, created));
      s.idem.set(`${t.id}:${idem}`, { round_id: r.id, at: Date.now() });
      const view = roundView(r);
      emit('round.created', { round: view });
      log(`ntfy${newCustoms ? ' (priority high)' : ''}: ${t.name} #${t.code}: ${view.items.map(i => (i.type === 'custom' ? `Custom (${[...(i.custom.vibes), i.custom.strength].filter(Boolean).join(', ') || 'bartender\'s choice'})` : i.cocktail_name)).join(', ')}`);
      return send(201, { round: view }), true;
    }
    if (method === 'GET' && path === '/rounds/mine') {
      const t = needTab();
      if (!t) return true;
      const mine = s.rounds.filter(r => r.tab_id === t.id);
      const n = currentNight();
      const open = mine.filter(r => n && r.night_id === n.id && roundOpen(r)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(roundView);
      const byNight = new Map();
      for (const r of mine) {
        if (n && r.night_id === n.id && roundOpen(r)) continue;
        if (!byNight.has(r.night_id)) byNight.set(r.night_id, []);
        byNight.get(r.night_id).push(r);
      }
      const history = [...byNight.entries()].map(([id, rounds]) => ({
        night_id: id, opened_at: s.nights.find(x => x.id === id)?.opened_at ?? rounds[0].created_at,
        rounds: rounds.sort((a, b) => b.created_at.localeCompare(a.created_at)).map(roundView),
      })).sort((a, b) => b.opened_at.localeCompare(a.opened_at)).slice(0, 30);
      return send(200, { tab: tabView(t), open, history }), true;
    }
    if (method === 'DELETE' && (m = /^\/items\/([A-F0-9]{10})$/.exec(path))) {
      const t = needTab();
      if (!t) return true;
      const it = ownItem(t, m[1]);
      if (!it) return err(404, 'Drink not found', 'not_found'), true;
      if (!['received', 'needs_reply'].includes(it.status)) {
        return err(409, it.status === 'making' || it.status === 'ready' ? 'Too late - the bartender is already on it' : 'That drink is already finished', 'in_progress', { item: itemView(it) }), true;
      }
      setStatus(it, 'cancelled', null); // like the API: a guest cancel has no reason
      return send(200, { item: itemView(it) }), true;
    }
    if (method === 'POST' && (m = /^\/items\/([A-F0-9]{10})\/reply$/.exec(path))) {
      const t = needTab();
      if (!t) return true;
      const it = ownItem(t, m[1]);
      if (!it) return err(404, 'Drink not found', 'not_found'), true;
      const body = (await ctx.body()) ?? {};
      const msg = clean(body.message, 200);
      if (!msg || (typeof body.message === 'string' && body.message.length > 200)) return err(400, 'Reply is 1 to 200 characters', 'bad_request'), true;
      if (it.status !== 'needs_reply') return err(409, 'The bartender is not waiting on an answer for this one', 'bad_transition', { item: itemView(it) }), true;
      it.messages.push({ from: 'guest', body: msg, at: nowIso() });
      setStatus(it, 'received');
      return send(200, { item: itemView(it) }), true;
    }
    if (method === 'POST' && (m = /^\/items\/([A-F0-9]{10})\/rating$/.exec(path))) {
      const t = needTab();
      if (!t) return true;
      const it = ownItem(t, m[1]);
      if (!it) return err(404, 'Drink not found', 'not_found'), true;
      const body = (await ctx.body()) ?? {};
      if (![-1, 0, 1].includes(body.rating)) return err(400, 'rating must be -1, 0 or 1', 'bad_request'), true;
      if (it.status !== 'completed') return err(409, 'You can rate a drink once you have it', 'bad_transition'), true;
      it.rating = body.rating;
      it.updated_at = nowIso();
      return send(200, { item: itemView(it) }), true;
    }

    // ---- staff ----
    if (method === 'GET' && path === '/queue' && url.searchParams.get('v') === '2') {
      if (needStaff()) return true;
      const n = currentNight();
      const rounds = n ? s.rounds.filter(r => r.night_id === n.id) : [];
      const open = rounds.filter(roundOpen).sort((a, b) => (b.priority - a.priority) || a.created_at.localeCompare(b.created_at)).map(roundView);
      const lastUpdate = r => s.items.filter(i => i.round_id === r.id).reduce((a, i) => (i.updated_at > a ? i.updated_at : a), r.created_at);
      const done = rounds.filter(r => !roundOpen(r)).sort((a, b) => lastUpdate(b).localeCompare(lastUpdate(a))).slice(0, 30).map(roundView);
      return send(200, { bar: barState(), open, done, low: n ? [{ name: 'Campari', empty: false }] : [] }), true;
    }
    if (method === 'POST' && (m = /^\/items\/([A-F0-9]{10})\/(status|ask|made|save-to-ba)$/.exec(path))) {
      const action = m[2];
      if (action === 'save-to-ba' ? needOwner() : needStaff()) return true;
      const it = s.items.find(x => x.id === m[1]);
      if (!it) return err(404, 'Drink not found', 'not_found'), true;
      const body = (await ctx.body()) ?? {};
      const stale = () => (body.version !== it.version ? (err(409, 'Someone else just updated this drink', 'stale', { item: itemView(it) }), true) : false);
      if (action === 'status') {
        if (!Number.isInteger(body.version)) return err(400, 'version is required', 'bad_request'), true;
        if (stale()) return true;
        const to = body.status;
        if (!(STAFF_NEXT[it.status] ?? []).includes(to)) return err(409, `Cannot go from ${it.status} to ${to}`, 'bad_transition', { item: itemView(it) }), true;
        const r = roundOf(it);
        if (it.status === 'completed' && Date.now() - Date.parse(it.completed_at ?? it.updated_at) > UNDO_MS) return err(409, 'Too late to undo', 'bad_transition', { item: itemView(it) }), true;
        if (['declined', 'cancelled'].includes(it.status) && (Date.now() - Date.parse(it.updated_at) > UNDO_MS || !s.bar.open || r.night_id !== s.bar.night_id)) return err(409, 'Too late to undo', 'bad_transition', { item: itemView(it) }), true;
        const reason = clean(body.reason, 120) || null;
        if (to === 'completed' && reason && reason !== 'no_show') return err(400, 'Completion reason must be no_show or empty', 'bad_request'), true;
        setStatus(it, to, reason);
        return send(200, { item: itemView(it) }), true;
      }
      if (action === 'ask') {
        if (!Number.isInteger(body.version)) return err(400, 'version is required', 'bad_request'), true;
        if (stale()) return true;
        const msg = clean(body.message, 200);
        if (!msg) return err(400, 'Type a question', 'bad_request'), true;
        if (it.type !== 'custom' || !['received', 'making'].includes(it.status)) return err(409, 'You can only ask about a custom drink that is not started or in the works', 'bad_transition', { item: itemView(it) }), true;
        it.messages.push({ from: 'bar', body: msg, at: nowIso() });
        setStatus(it, 'needs_reply');
        return send(200, { item: itemView(it) }), true;
      }
      if (action === 'made') {
        const slug = typeof body.slug === 'string' && body.slug ? body.slug : null;
        const name = clean(body.name, 60) || null;
        if (slug) {
          const c = deps.cocktails.find(x => x.slug === slug);
          if (!c) return err(400, 'Unknown cocktail', 'bad_request'), true;
          it.made_slug = c.slug;
          it.made_name = name || c.name;
        } else {
          it.made_slug = null;
          it.made_name = name;
        }
        it.version++;
        it.updated_at = nowIso();
        emit('item.updated', { item: itemView(it), round_id: it.round_id });
        return send(200, { item: itemView(it) }), true;
      }
      if (action === 'save-to-ba') {
        if (it.type !== 'custom' || it.status !== 'completed') return err(409, 'Only finished custom drinks can be saved', 'bad_transition'), true;
        if (process.env.MOCK_BA_WRITE === '0') return err(503, 'Bar Assistant write token is not configured', 'not_configured'), true;
        it.ba_cocktail_id = it.ba_cocktail_id ?? 9000 + Math.floor(Math.random() * 999);
        it.updated_at = nowIso();
        return send(200, { item: itemView(it) }), true;
      }
    }
    if (method === 'POST' && (m = /^\/rounds\/([A-F0-9]{10})\/priority$/.exec(path))) {
      if (needStaff()) return true;
      const r = s.rounds.find(x => x.id === m[1]);
      if (!r) return err(404, 'Round not found', 'not_found'), true;
      const body = (await ctx.body()) ?? {};
      r.priority = !!body.priority;
      const view = roundView(r);
      emit('round.updated', { round: view });
      return send(200, { round: view }), true;
    }

    // ---- owner stats ----
    if (method === 'GET' && path === '/stats/nights') {
      if (needOwner()) return true;
      return send(200, { nights: [...s.nights].sort((a, b) => b.opened_at.localeCompare(a.opened_at)).map(nightSummary) }), true;
    }
    if (method === 'GET' && (m = /^\/stats\/nights\/([A-F0-9]{10})$/.exec(path))) {
      if (needOwner()) return true;
      const n = s.nights.find(x => x.id === m[1]);
      return n ? send(200, nightStats(n)) : err(404, 'Night not found', 'not_found'), true;
    }
    if (method === 'GET' && (m = /^\/stats\/nights\/([A-F0-9]{10})\/receipt$/.exec(path))) {
      if (needOwner()) return true;
      const n = s.nights.find(x => x.id === m[1]);
      return n ? send(200, partyReceipt(n)) : err(404, 'Night not found', 'not_found'), true;
    }
    if (method === 'POST' && path === '/stats/nights/delete') {
      if (needOwner()) return true;
      const ids = (await ctx.body())?.ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > 200) return err(400, 'ids must name 1 to 200 nights', 'bad_request'), true;
      if (ids.includes(s.bar.night_id)) return err(409, 'That night is still open. Close the bar first.', 'night_open'), true;
      const deleted = s.nights.filter(n => ids.includes(n.id)).map(n => n.id);
      const rounds = new Set(s.rounds.filter(r => deleted.includes(r.night_id)).map(r => r.id));
      s.items = s.items.filter(i => !rounds.has(i.round_id));
      s.rounds = s.rounds.filter(r => !rounds.has(r.id));
      s.nights = s.nights.filter(n => !deleted.includes(n.id));
      return send(200, { deleted }), true;
    }
    if (method === 'GET' && path === '/stats/export.csv') {
      if (needOwner()) return true;
      const night = url.searchParams.get('night');
      if (night && !s.nights.some(n => n.id === night)) return err(404, 'Night not found', 'not_found'), true;
      ctx.sendText(200, csv(url.searchParams.get('from'), url.searchParams.get('to'), night), 'text/csv; charset=utf-8');
      return true;
    }
    return false;
  }

  // ---- extra fields for the legacy handlers ----
  const barFields = () => barState();
  const menuDecorate = menu => ({
    ...menu,
    categories: menu.categories.map(c => ({ ...c, items: c.items.map(i => ({ ...i, eighty_six: !!i.slug && s.bar.eighty_six.includes(i.slug) })) })),
  });

  /**
   * POST /__mock controls (all optional, combine freely):
   *  { pos_reset: true, pos_empty?: true }           fresh POS state (seeded unless pos_empty)
   *  { pos_advance: "ITEMID" }                       received/needs_reply -> making -> ready -> completed
   *  { pos_advance_tab: "TABCODE" }                  advance every open item of that tab one step
   *  { pos_ask: { id, message } }                    bartender asks a question on a custom item
   *  { pos_status: { id, status, reason? } }         force a status (no transition rules)
   *  { pos_made: { id, name } }                      what the bartender made
   *  { pos_86: { slug, out } }                       86 a drink
   *  { pos_pause: { paused, message? } }             pause / resume ordering
   *  { pos_off_menu: true|false }                    take off-menu orders or not
   *  { pos_open: true|false, pos_close_mode? }       open a new night / close (cancel|complete)
   *  { pos_age: { id, minutes } }                    pretend an item was last changed N minutes ago (for cron)
   *  { pos_cron: true }                              run the cron now
   *  { pos_ban: { code, banned } }                   ban / unban a tab
   */
  function control(body) {
    if (body.pos_reset) reset({ empty: !!body.pos_empty });
    const find = id => s.items.find(x => x.id === id);
    if (body.pos_advance) advance(find(body.pos_advance));
    if (body.pos_advance_tab) {
      const t = [...s.tabs.values()].find(x => x.code === String(body.pos_advance_tab).toUpperCase());
      if (t) for (const it of s.items.filter(i => OPEN.includes(i.status) && roundOf(i)?.tab_id === t.id)) advance(it);
    }
    if (body.pos_ask) { const it = find(body.pos_ask.id); if (it) { it.messages.push({ from: 'bar', body: clean(body.pos_ask.message, 200) || 'Quick question?', at: nowIso() }); setStatus(it, 'needs_reply'); } }
    if (body.pos_status) { const it = find(body.pos_status.id); if (it) setStatus(it, body.pos_status.status, body.pos_status.reason ?? null); }
    if (body.pos_made) { const it = find(body.pos_made.id); if (it) { it.made_name = body.pos_made.name; it.made_slug = body.pos_made.slug ?? null; it.version++; it.updated_at = nowIso(); } }
    if (body.pos_86) s.bar.eighty_six = body.pos_86.out ? [...new Set([...s.bar.eighty_six, body.pos_86.slug])] : s.bar.eighty_six.filter(x => x !== body.pos_86.slug);
    if (body.pos_pause) { s.bar.paused = !!body.pos_pause.paused; s.bar.pause_message = s.bar.paused ? body.pos_pause.message ?? null : null; }
    if ('pos_off_menu' in body) s.offMenu = !!body.pos_off_menu;
    if ('pos_open' in body) { if (body.pos_open && !s.bar.open) openNight(); if (!body.pos_open && s.bar.open) closeNight(body.pos_close_mode === 'complete' ? 'complete' : 'cancel'); }
    if (body.pos_age) { const it = find(body.pos_age.id); if (it) { const t = new Date(Date.now() - body.pos_age.minutes * 60000).toISOString(); it.updated_at = t; if (it.ready_at) it.ready_at = t; if (it.completed_at) it.completed_at = t; } }
    if (body.pos_cron) cron();
    if (body.pos_ban) { const t = [...s.tabs.values()].find(x => x.code === body.pos_ban.code); if (t) t.banned = !!body.pos_ban.banned; }
    return dump();
  }
  function advance(it) {
    if (!it) return;
    const next = { received: 'making', needs_reply: 'making', making: 'ready', ready: 'completed' }[it.status];
    if (next) setStatus(it, next);
  }
  const dump = () => ({
    bar: barState(),
    tabs: [...s.tabs.values()].map(t => ({ ...tabView(t), pin_hash: undefined })),
    rounds: s.rounds.map(roundView),
    events: s.events.slice(-30),
  });

  /** Legacy /__mock {open} and the legacy bar toggle go through here so nights stay consistent. */
  function setOpen(open) {
    if (open && !s.bar.open) openNight();
    if (!open && s.bar.open) closeNight('cancel');
  }

  /** A tab for one kiosk round; returns the key that acts as it. */
  function kioskTab(name) {
    const t = Object.assign(addTab(clean(name, 40), null), { kiosk: true });
    const key = randomBytes(32).toString('base64url');
    s.keys.set(sha(key), t.id);
    return { key, drop: () => { if (!s.rounds.some(r => r.tab_id === t.id)) s.tabs.delete(t.id); } };
  }

  return { handle, kioskTab, barState, barFields, barChanged: () => emit('bar.updated', { bar: barState() }), menuDecorate, control, dump, reset, setOpen, isOpen: () => s.bar.open, openedAt: () => s.bar.opened_at, cron };
}

