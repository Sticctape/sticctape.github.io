// Party menus for the mock API. Mirrors InventoryAPI src/parties.ts and src/party-routes.ts closely enough to build the
// site against: same shapes and codes, lighter validation.
import { randomBytes } from 'node:crypto';

/** @param {{ cocktails: any[], viewFor: (c: any, role: string|null) => any, changed: () => void }} deps */
export function createParties({ cocktails, viewFor, changed }) {
  let parties = [];
  const at = () => new Date().toISOString();
  const bySlug = slug => cocktails.find(c => c.slug === slug);
  const count = p => p.sections.reduce((n, s) => n + s.items.length, 0);

  const info = p => ({ slug: p.slug, name: p.name, tagline: p.tagline, theme: p.theme, starts_on: p.starts_on, ends_on: p.ends_on, live: p.live, version: p.version });
  const summary = p => ({ id: p.id, ...info(p), listed: p.listed, drinks: count(p), updated_at: p.updated_at });
  const editor = p => ({
    ...summary(p), stock_checked: true,
    sections: p.sections.map(s => ({ name: s.name, items: s.items.map(i => {
      const c = viewFor(bySlug(i.slug), 'owner');
      return { slug: i.slug, name: c.name, blurb: i.blurb, thumb: c.thumb, placeholder: c.placeholder, in_stock: c.in_stock, missing: false };
    }) })),
  });
  const menuOf = (p, role) => ({
    updated_at: p.updated_at, party: info(p),
    categories: p.sections.filter(s => s.items.length).map(s => ({ name: s.name, items: s.items.map((i, n) => {
      const c = bySlug(i.slug);
      return { type: 'cocktail', id: String(n + 1), slug: c.slug, name: c.name, description: i.blurb, price: null, cocktail: viewFor(c, role) };
    }) })),
  });
  const list = () => [...parties].sort((a, b) => b.live - a.live || (b.starts_on ?? '').localeCompare(a.starts_on ?? '')).map(summary);
  const live = () => parties.find(p => p.live) ?? null;

  function reset() {
    parties = [{
      id: 'A11CE0FF1C', slug: 'nye-2026', name: "New Year's Eve", tagline: 'Count it down with us. Bubbles at midnight.', theme: 'nye',
      starts_on: '2026-12-31', ends_on: null, listed: true, live: false, version: 1, updated_at: at(),
      sections: [
        { name: 'Before midnight', items: [{ slug: 'final-ward', blurb: 'Rye, sharp and herbal. The warm-up act.' }, { slug: 'painkiller', blurb: null }] },
        { name: 'After midnight', items: [{ slug: 'corpse-reviver-2', blurb: 'For the first bad idea of the year.' }] },
      ],
    }];
  }
  reset();

  async function handle({ method, path, role, session, body, send, decorate }) {
    let m;
    if (method === 'GET' && (m = /^\/parties\/([a-z0-9-]+)\/menu$/.exec(path))) {
      const p = parties.find(x => x.slug === m[1]);
      if (!p || !(p.live || p.listed || role === 'owner' || role === 'staff')) return send(404, { error: 'Party not found', code: 'not_found' });
      const menu = menuOf(p, role);
      return send(200, p.live ? decorate(menu) : menu);
    }
    if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (path === '/parties' && method === 'GET') return send(200, { parties: list() });

    const save = (p, b, status) => {
      const slug = b.slug ?? p.slug ?? (b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'party');
      if (parties.some(x => x !== p && x.slug === slug)) return send(409, { error: 'Another party already uses that link', code: 'slug_taken' });
      if (b.ends_on && (!b.starts_on || b.ends_on < b.starts_on)) return send(400, { error: 'The last day must be on or after the first day', code: 'bad_dates' });
      const unknown = (b.sections ?? []).flatMap(s => s.items).map(i => i.slug).filter(s => !bySlug(s));
      if (unknown.length) return send(400, { error: `Not in the library: ${unknown.join(', ')}`, code: 'unknown_drinks', slugs: unknown });
      if (p.live && b.sections && !b.sections.some(s => s.items.length)) return send(409, { error: 'The live menu needs at least one drink. Switch the party off first.', code: 'empty' });
      const { version: _v, ...fields } = b;
      Object.assign(p, fields, { slug, version: p.version + 1, updated_at: at() });
      if (!parties.includes(p)) parties.push(p);
      if (p.live) changed();
      return send(status, { party: editor(p) });
    };
    if (path === '/parties' && method === 'POST') {
      const b = await body();
      if (!b?.name) return send(400, { error: 'Give the party a name', code: 'bad_request' });
      return save({ id: randomBytes(5).toString('hex').toUpperCase(), tagline: null, theme: 'house', starts_on: null, ends_on: null, listed: false, live: false, sections: [], version: 0 }, b, 201);
    }
    m = /^\/parties\/([A-F0-9]{10})(\/live)?$/.exec(path);
    const p = m && parties.find(x => x.id === m[1]);
    if (!p) return send(404, { error: 'Party not found', code: 'not_found' });
    if (m[2] && method === 'POST') {
      const on = (await body())?.live;
      if (on && !count(p)) return send(409, { error: 'Add at least one drink first', code: 'empty' });
      if (on) for (const x of parties) x.live = false;
      p.live = !!on;
      changed();
      return send(200, { parties: list() });
    }
    if (method === 'GET') return send(200, { party: editor(p) });
    if (method === 'PATCH') {
      const b = await body();
      if (b?.version !== p.version) return send(409, { error: 'This party was changed somewhere else. Reload it and try again.', code: 'stale' });
      return save(p, b, 200);
    }
    if (method === 'DELETE') {
      if (p.live) return send(409, { error: 'Switch the party off before deleting it', code: 'live' });
      parties = parties.filter(x => x !== p);
      return send(200, { ok: true });
    }
    return send(404, { error: 'Not found' });
  }

  return { handle, reset, live: () => { const p = live(); return p && info(p); }, liveMenu: role => { const p = live(); return p && menuOf(p, role); } };
}
