// Now playing for the mock API. Mirrors InventoryAPI src/spotify.ts: same shapes and codes, no Spotify involved.
// POST /__mock { spotify: { configured, connected, problem, song } } changes any of them.
const ART = 'a'.repeat(40);
const SONG = {
  title: 'Moonlight on the Backbar', artists: 'The Placeholder Trio', album: 'Last Call',
  art: `/api/v2/song-art/${ART}`, url: 'https://open.spotify.com/track/0000000000000000000000',
};
const DAY = 86400000;

export function createSpotify() {
  let s;
  const reset = () => { s = { configured: true, connected: true, problem: null, song: SONG }; };
  reset();
  const status = () => ({
    configured: s.configured, connected: s.connected, problem: s.problem,
    ends_at: s.connected ? new Date(Date.now() + 180 * DAY).toISOString().slice(0, 10) + 'T12:00:00.000Z' : null,
    song: s.connected ? s.song : null, redirect_uri: 'https://streeter.cc/now-playing/',
  });

  async function handle({ method, path, role, session, body, send }) {
    if (!session) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (method === 'GET' && path === '/spotify') return send(200, status());
    if (method === 'DELETE' && path === '/spotify') {
      s = { ...s, connected: false, problem: null };
      return send(200, status());
    }
    if (method === 'POST' && path === '/spotify/start') return send(200, { url: 'https://accounts.spotify.com/authorize?state=mock' });
    if (method === 'POST' && path === '/spotify/connect') {
      if ((await body())?.state !== 'mock') return send(400, { error: 'That approval is no longer valid. Press Connect again.', code: 'stale' });
      s = { ...s, connected: true, problem: null };
      return send(200, status());
    }
    return send(404, { error: 'Not found' });
  }

  return {
    handle, reset, art: `/song-art/${ART}`,
    playing: open => (open && s.configured && s.connected ? s.song : null),
    control: body => { if (body.spotify) s = { ...s, ...body.spotify }; },
  };
}
