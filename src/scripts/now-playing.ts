// /now-playing/ (owner): connect Spotify. Spotify also sends the owner back here, with ?code&state or ?error.
import { api } from '../lib/api';
import { $, h, stateBlock, toast } from '../lib/dom';
import { confirmAction, staffError } from '../lib/queue-ui';
import { getSession, onSessionChange } from '../lib/session';
import { openSignIn } from '../lib/signin';
import { songCard } from '../lib/song';
import type { Song } from '../lib/types';

interface Status {
  configured: boolean;
  connected: boolean;
  /** When Spotify ends the approval. */
  ends_at: string | null;
  problem: 'expired' | 'bad_client' | 'refused' | null;
  song: Song | null;
  redirect_uri: string;
}

const PROBLEM: Record<NonNullable<Status['problem']>, string> = {
  expired: 'Spotify\'s approval ran out or was removed. Press Connect to approve it again.',
  bad_client: 'Spotify does not accept the app\'s Client ID and secret. Check both in Cloudflare.',
  refused: 'Spotify refuses this account. Check that it has Premium and is on the app\'s user list under User Management.',
};
const POLL_MS = 15000;

const host = $('[data-np]')!;
const on = (fn: () => void) => fn as EventListener;
let shown = '';
let busy = false;

const isOwner = () => getSession()?.role === 'owner';
const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

function show(s: Status) {
  // The page asks again every few seconds: leave it alone unless something changed, so focus stays put.
  const key = JSON.stringify(s);
  if (key === shown) return;
  shown = key;
  host.replaceChildren(h('section', { class: 'pm-panel np-panel' }, ...panel(s)));
}

function panel(s: Status): (Node | null)[] {
  if (!s.configured) {
    return [
      h('h2', {}, 'Spotify is not set up yet'),
      h('ol', { class: 'np-steps' },
        h('li', {}, 'In the ', h('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', rel: 'noopener' }, 'Spotify developer dashboard'),
          ', create an app with this redirect URI: ', h('code', {}, s.redirect_uri)),
        h('li', {}, 'In Cloudflare, open the streeter-api Worker, then Settings, then Variables and Secrets. Add the app\'s Client ID as ',
          h('code', {}, 'SPOTIFY_CLIENT_ID'), ' and its secret as ', h('code', {}, 'SPOTIFY_CLIENT_SECRET'), '.'),
        h('li', {}, 'Come back here and connect.')),
    ];
  }
  const problem = s.problem && h('p', { class: 'notice notice--warn', role: 'alert' }, PROBLEM[s.problem]);
  if (!s.connected) {
    return [
      h('h2', {}, 'Not connected'),
      problem,
      h('p', { class: 'muted' }, 'The site can only see what is playing. It can\'t control your music or read your playlists.'),
      h('div', { class: 'np-actions' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: on(() => void start()) }, 'Connect Spotify')),
    ];
  }
  return [
    h('h2', {}, 'Connected'),
    problem,
    s.song ? h('div', { class: 'song' }, ...songCard(s.song)) : h('p', {}, 'No song right now. Play one on Spotify and it shows up here in a few seconds.'),
    h('p', { class: 'muted' }, 'You see it here even when the bar is closed. Guests see it while the bar is open and they are signed in.'),
    s.ends_at ? h('p', { class: 'muted' }, `Spotify's approval ends ${longDate(s.ends_at)}. Renew it any time before then.`) : null,
    h('div', { class: 'np-actions' },
      h('button', { class: 'btn', type: 'button', onclick: on(() => void start()) }, 'Renew'),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: on(() => void disconnect()) }, 'Disconnect')),
  ];
}

async function act(fn: () => Promise<void>) {
  if (busy) return;
  busy = true;
  host.inert = true;
  try {
    await fn();
  } catch (err) {
    toast(staffError(err), 'error');
  } finally {
    busy = false;
    host.inert = false;
  }
}

const start = () => act(async () => {
  const { url } = await api<{ url: string }>('/spotify/start', { method: 'POST' });
  if (url.startsWith('https://accounts.spotify.com/')) location.assign(url);
});

const disconnect = () => act(async () => {
  if (!(await confirmAction({ title: 'Disconnect Spotify?', body: 'The song disappears from the menu and the queue. You can connect again any time.', ok: 'Disconnect', danger: true }))) return;
  show(await api<Status>('/spotify', { method: 'DELETE' }));
});

// Anyone can open this address, so what the page is for is only said to the owner.
function heading(owner: boolean) {
  const title = owner ? 'Now playing' : 'Owner tools';
  $('[data-np-title]')!.textContent = title;
  document.title = document.title.replace(/^(Now playing|Owner tools)/, title);
  const lede = $('[data-np-lede]')!;
  lede.hidden = !owner;
  lede.textContent = owner ? 'While the bar is open, the menu and the bar queue show the song on your Spotify to everyone who is signed in.' : '';
}

async function load(quiet = false) {
  heading(isOwner());
  if (!isOwner()) {
    shown = '';
    host.replaceChildren(stateBlock('empty', 'Owner only', 'Sign in with the owner password.', { label: 'Sign in', onClick: () => openSignIn() }));
    return;
  }
  if (busy) return;
  if (!shown) host.replaceChildren(stateBlock('loading', 'Asking Spotify...'));
  const back = new URLSearchParams(location.search);
  const code = back.get('code');
  try {
    if (back.has('error')) {
      history.replaceState(null, '', location.pathname);
      toast('Spotify was not connected.', 'info');
    } else if (code) {
      // Good once: take it out of the address before using it, so a reload can't send it again.
      history.replaceState(null, '', location.pathname);
      busy = true;
      try {
        show(await api<Status>('/spotify/connect', { method: 'POST', body: { code, state: back.get('state') } }));
        toast('Spotify is connected', 'success');
        return;
      } catch (err) {
        toast(staffError(err), 'error');
      } finally {
        busy = false;
      }
    }
    show(await api<Status>('/spotify'));
  } catch (err) {
    if (quiet) return; // the next poll may work; keep what is on screen
    shown = '';
    host.replaceChildren(stateBlock('error', 'Could not load', staffError(err), { label: 'Try again', onClick: () => void load() }));
  }
}

onSessionChange(() => void load());
window.setInterval(() => { if (shown && document.visibilityState === 'visible') void load(true); }, POLL_MS);
void load();
