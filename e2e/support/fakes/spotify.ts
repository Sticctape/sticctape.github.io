// Stand-in for Spotify: the login exchange, "what is playing" and the album cover. Made-up songs only.
// The API's requests to accounts.spotify.com, api.spotify.com and i.scdn.co are sent here (see stack.ts).
import sharp from 'sharp';
import { FakeServer, type FakeReply, type FakeRequest } from './server.ts';

export const SPOTIFY_CLIENT_ID = 'fake-id';
export const SPOTIFY_CLIENT_SECRET = 'fake-secret';
/** The code the fake approval page hands back when the owner says yes. */
export const GOOD_CODE = 'good-code';

export interface FakeSong { id: string; name: string; artists: string[]; album: string; art: string; hue: number }

export const SONGS: FakeSong[] = [
  { id: 'AAAAAAAAAAAAAAAAAAAAAA', name: 'Moonlight on the Backbar', artists: ['The Placeholder Trio'], album: 'Last Call', art: 'a'.repeat(40), hue: 30 },
  { id: 'BBBBBBBBBBBBBBBBBBBBBB', name: '<b>A Very Long Song Title</b> That Keeps On Going (feat. Somebody Else) - 2011 Remaster', artists: ['Made Up Orchestra', 'Imaginary Choir'], album: 'B', art: 'b'.repeat(40), hue: 210 },
];

export class FakeSpotify extends FakeServer {
  /** playing, paused, nothing on, Spotify down, or the owner's approval taken away. */
  mode: 'playing' | 'paused' | 'none' | 'down' | 'revoked' = 'playing';
  /** Index into SONGS. */
  song = 0;
  /** How many times each endpoint was asked. */
  readonly calls = { token: 0, song: 0, art: 0 };

  protected async handle(req: FakeRequest): Promise<FakeReply | void> {
    if (this.mode === 'down') return { status: 503, json: {} };
    if (req.path === '/api/token') {
      this.calls.token++;
      const basic = `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')}`;
      if (req.headers.authorization !== basic) return { status: 400, json: { error: 'invalid_client' } };
      const form = new URLSearchParams(req.body);
      if (this.mode === 'revoked' || (form.get('grant_type') === 'authorization_code' && form.get('code') !== GOOD_CODE)) return { status: 400, json: { error: 'invalid_grant' } };
      return { json: { access_token: 'fake-access', token_type: 'Bearer', expires_in: 31, refresh_token: `fake-refresh-${this.calls.token}` } };
    }
    if (req.path === '/v1/me/player/currently-playing') {
      this.calls.song++;
      if (this.mode === 'none') return { status: 204, raw: '' };
      const s = SONGS[this.song]!;
      return { json: {
        is_playing: this.mode === 'playing', progress_ms: 30000, currently_playing_type: 'track',
        item: { type: 'track', id: s.id, name: s.name, duration_ms: 200000, is_local: false, artists: s.artists.map(name => ({ name })), album: { name: s.album, images: [{ width: 300, height: 300, url: `https://i.scdn.co/image/${s.art}` }] } },
      } };
    }
    const s = SONGS.find(x => req.path === `/image/${x.art}`);
    if (s) {
      this.calls.art++;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="hsl(${s.hue} 45% 22%)"/><circle cx="205" cy="105" r="62" fill="hsl(${s.hue} 80% 72%)"/><path d="M0 215q75-45 150 0t150 0v85H0z" fill="hsl(${s.hue} 50% 38%)"/></svg>`;
      return { raw: await sharp(Buffer.from(svg)).jpeg().toBuffer(), type: 'image/jpeg' };
    }
  }
}
