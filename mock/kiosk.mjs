// The kiosk for the mock API. Mirrors InventoryAPI src/kiosk.ts: same routes, codes and shapes.
import { randomBytes } from 'node:crypto';

const STAFF = ['owner', 'staff'];

const PIN = /^\d{4}$/;
const easyPin = p => { const s = [1, 2, 3].map(i => p[i] - p[i - 1]); return s.every(x => x === s[0]) && Math.abs(s[0]) <= 1; };

/** @param {{ pos: any, passwords: Record<string, string>, issueToken: (role: string) => string }} deps */
export function createKiosk({ pos, passwords, issueToken }) {
  let kiosks = []; // { id, key, created_at, expires_at, secret, tries, waitUntil }
  let sent = new Map(); // `${kiosk}:${Idempotency-Key}` -> tab key
  const reset = () => { kiosks = []; sent = new Map(); };
  const view = ({ id, created_at, expires_at, secret }) => ({ id, created_at, expires_at, pin: !!secret });
  /** The refusal for a new PIN, or null. */
  const badPin = pin => (typeof pin !== 'string' || !PIN.test(pin) ? { error: 'Choose a PIN of 4 digits', code: 'bad_request' }
    : easyPin(pin) ? { error: 'That PIN is too easy to guess. Choose another one.', code: 'easy_pin' } : null);

  async function handle({ method, path, url, role, session, req, body, send }) {
    let m;
    if (path.startsWith('/kiosks')) {
      if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
      if (!STAFF.includes(role)) return send(403, { error: 'Bar staff only', code: 'forbidden' });
      if (method === 'POST') {
        const pin = (await body())?.pin ?? null;
        const refused = pin === null ? null : badPin(pin);
        if (refused) return send(400, refused);
        const at = Date.now();
        const k = { id: randomBytes(8).toString('hex').toUpperCase(), key: randomBytes(32).toString('base64url'), created_at: new Date(at).toISOString(), expires_at: new Date(at + (pin ? 90 * 24 : 18) * 3600000).toISOString(), secret: pin, tries: 0, waitUntil: 0 };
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
    // The real one ties this login to the kiosk; here it lives on after a switch-off.
    const openQueue = () => send(200, { role: 'staff', token: issueToken('staff') });
    if (method === 'POST' && path === '/kiosk/unlock') {
      const pin = (await body())?.pin;
      if (typeof pin !== 'string' || !PIN.test(pin)) return send(400, { error: 'The PIN is 4 digits', code: 'bad_request' });
      const off = () => send(403, { error: 'The PIN is off. Type the staff password.', code: 'pin_off' });
      const wait = () => send(429, { error: 'Too many wrong PINs. Wait a minute, or type the staff password.', code: 'pin_wait' });
      if (!k.secret || k.tries >= 20) return off();
      if (k.waitUntil > Date.now()) return wait();
      if (pin === k.secret) {
        k.tries = 0;
        return openQueue();
      }
      if (++k.tries % 5) return send(403, { error: 'Wrong PIN', code: 'bad_pin' });
      k.waitUntil = Date.now() + 60_000;
      return k.tries >= 20 ? off() : wait();
    }
    if (method === 'POST' && path === '/kiosk/pin') {
      const b = await body();
      const refused = badPin(b?.pin);
      if (refused) return send(400, refused);
      if (!STAFF.includes(passwords[b?.password])) return send(403, { error: 'That is not the staff password', code: 'bad_password' });
      Object.assign(k, { secret: b.pin, tries: 0, waitUntil: 0, expires_at: new Date(Date.now() + 90 * 24 * 3600000).toISOString() });
      return openQueue();
    }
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
