// Drink of the week for the mock API. Mirrors InventoryAPI src/featured.ts: same shapes and codes, lighter validation.
import { randomBytes } from 'node:crypto';

const DAY = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const plus = (date, n) => iso(Date.parse(date) + n * DAY);

/** @param {{ cocktails: any[], viewFor: (c: any, role: string|null) => any }} deps */
export function createFeatured({ cocktails, viewFor }) {
  let rows = [];
  const today = () => iso(Date.now() - new Date().getTimezoneOffset() * 60000);
  const add = (slug, starts_on, blurb) => rows.push({ id: randomBytes(5).toString('hex').toUpperCase(), slug, starts_on, blurb });

  function reset() {
    rows = [];
    add('painkiller', plus(today(), -2), 'Rum, pineapple and coconut under a snowdrift of nutmeg. It tastes like a day off.');
    add('wedding-old-fashioned', plus(today(), 5), null);
  }
  reset();

  function schedule() {
    rows.sort((a, b) => a.starts_on.localeCompare(b.starts_on));
    const entries = rows.map((r, i) => {
      const full = plus(r.starts_on, 6);
      const next = rows[i + 1];
      const ends_on = next && next.starts_on <= full ? plus(next.starts_on, -1) : full;
      const c = viewFor(cocktails.find(x => x.slug === r.slug), 'owner');
      return {
        ...r, ends_on, status: ends_on < today() ? 'past' : r.starts_on > today() ? 'upcoming' : 'live',
        name: c.name, description: c.description, thumb: c.thumb, placeholder: c.placeholder, in_stock: c.in_stock, missing: false,
      };
    });
    const last = entries.at(-1);
    return { today: today(), next_open: last && last.ends_on >= today() ? plus(last.ends_on, 1) : today(), stock_checked: true, entries };
  }

  async function handle({ method, path, role, session, body, send }) {
    if (method === 'GET' && path === '/featured') {
      const live = schedule().entries.find(e => e.status === 'live');
      return send(200, { featured: live ? { blurb: live.blurb, cocktail: viewFor(cocktails.find(c => c.slug === live.slug), role) } : null });
    }
    if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (method === 'GET' && path === '/featured/schedule') return send(200, schedule());
    const row = rows.find(r => path === `/featured/${r.id}`);
    if (method === 'DELETE' && row) {
      rows = rows.filter(r => r !== row);
      return send(200, schedule());
    }
    if ((method === 'POST' && path === '/featured') || (method === 'PATCH' && row)) {
      const next = { ...row, ...(await body()) };
      if (!cocktails.some(c => c.slug === next.slug)) return send(400, { error: 'That drink is not in the library', code: 'unknown_drink' });
      if (rows.some(r => r !== row && r.starts_on === next.starts_on)) return send(409, { error: 'Another drink already starts that day', code: 'date_taken' });
      if (next.starts_on !== row?.starts_on && plus(next.starts_on, 6) < today()) return send(400, { error: 'That week is already over. Pick a later date.', code: 'past' });
      if (row) Object.assign(row, next);
      else add(next.slug, next.starts_on, next.blurb ?? null);
      return send(row ? 200 : 201, schedule());
    }
    return send(404, { error: 'That drink is no longer queued', code: 'not_found' });
  }

  return { handle, reset };
}
