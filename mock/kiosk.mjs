// The kiosk for the mock API. Mirrors InventoryAPI src/kiosk.ts: same routes, codes and shapes.
import { randomBytes } from 'node:crypto';

const STAFF = ['owner', 'staff'];

/** @param {{ pos: any, passwords: Record<string, string> }} deps */
export function createKiosk({ pos, passwords }) {
  let kiosks = []; // { id, key, created_at, expires_at }
  let sent = new Map(); // `${kiosk}:${Idempotency-Key}` -> tab key
  const reset = () => { kiosks = []; sent = new Map(); };
  const view = ({ key: _k, ...k }) => k;

  async function handle({ method, path, url, role, session, req, body, send }) {
    let m;
    if (path.startsWith('/kiosks')) {
      if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
      if (!STAFF.includes(role)) return send(403, { error: 'Bar staff only', code: 'forbidden' });
      if (method === 'POST') {
        const at = Date.now();
        const k = { id: randomBytes(8).toString('hex').toUpperCase(), key: randomBytes(32).toString('base64url'), created_at: new Date(at).toISOString(), expires_at: new Date(at + 18 * 3600000).toISOString() };
        kiosks.push(k);
        return send(201, { kiosk: view(k), kiosk_key: k.key });
      }
      if (method === 'DELETE' && (m = /^\/kiosks\/([A-F0-9]+)$/.exec(path))) {
        const had = kiosks.length;
        kiosks = kiosks.filter(k => k.id !== m[1]);
        return kiosks.length < had ? send(200, { ok: true }) : send(404, { error: 'That kiosk is already off', code: 'not_found' });
      }
      return send(200, { kiosks: kiosks.map(view) });
    }
    const k = kiosks.find(x => x.key === req.headers['x-kiosk-key']);
    if (!k) return send(401, { error: 'This kiosk is switched off', code: 'kiosk_off' });
    if (method === 'GET' && path === '/kiosk') return send(200, { kiosk: view(k), bar: pos.barState() });
    if (method === 'POST' && path === '/kiosk/leave') {
      if (!STAFF.includes(passwords[(await body())?.password])) return send(403, { error: 'That is not the staff password', code: 'bad_password' });
      kiosks = kiosks.filter(x => x !== k);
      return send(200, { ok: true });
    }
    if (method === 'POST' && path === '/kiosk/rounds') {
      const b = (await body()) ?? {};
      if (typeof b.name !== 'string' || !b.name.trim()) return send(400, { error: 'Enter a name for the order', code: 'bad_request' });
      if (Array.isArray(b.items) && b.items.some(i => i?.type === 'custom')) return send(400, { error: 'Custom drinks are ordered from your own phone or at the bar', code: 'bad_request' });
      const id = `${k.id}:${req.headers['idempotency-key']}`;
      const tab = sent.has(id) ? { key: sent.get(id), drop() {} } : pos.kioskTab(b.name);
      return pos.handle({
        method, path: '/rounds', url, session: { role: 'customer', jti: k.id }, ip: 'kiosk', body: async () => b,
        headers: { ...req.headers, 'x-tab-key': tab.key },
        send: (status, out) => {
          if (status < 300) sent.set(id, tab.key);
          else tab.drop();
          return send(status, out);
        },
      });
    }
    return send(404, { error: 'Not found' });
  }

  return { handle, reset };
}
