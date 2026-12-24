// The song playing at the bar. It comes with /bar, so showing it costs no extra requests.
// Only signed-in people get it; signed out, the page must not hint at it.
// Contract and Spotify's display rules: InventoryAPI README, "Now playing".
import { photo } from './api';
import { barState, onBar, refreshBar } from './bar';
import { h } from './dom';
import { getSession, onSessionChange } from './session';
import type { Song } from './types';

/** Only a song page on Spotify may be linked. */
export const songUrl = (url: string) => (/^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+$/.test(url) ? url : null);

/** Cover, title, artists, and Spotify's logo linking to the song. The text wraps rather than being cut (their rule). */
export function songCard(song: Song) {
  const url = songUrl(song.url);
  const art = photo(song.art);
  const img = art && h('img', { class: 'song__art', src: art, alt: '', width: 56, height: 56, decoding: 'async' });
  if (img) img.addEventListener('error', () => img.remove(), { once: true });
  return [
    img,
    h('div', { class: 'song__text' },
      h('p', { class: 'eyebrow' }, 'Now playing'),
      h('p', { class: 'song__title' }, song.title),
      h('p', { class: 'song__artists' }, song.artists)),
    url && h('a', { class: 'song__link', href: url, target: '_blank', rel: 'noopener', 'aria-label': `Listen to ${song.title} on Spotify` },
      h('img', { src: '/img/spotify-logo-white.webp', alt: '', width: 84, height: 23 })),
  ].filter(x => x !== null);
}

/** Keeps `host` showing the current song to signed-in people while the bar is open, and hides it otherwise. */
export function setupSong(host: HTMLElement, opts: { pollMs?: number } = {}) {
  let shown = '';
  const render = (bar = barState()) => {
    const song = (getSession() && bar?.open && bar.now_playing) || null;
    const key = song ? JSON.stringify(song) : '';
    if (key === shown) return;
    shown = key;
    host.hidden = !song;
    if (song) host.setAttribute('aria-label', 'Now playing');
    else host.removeAttribute('aria-label');
    host.replaceChildren(...(song ? songCard(song) : []));
  };
  onBar(bar => render(bar));
  onSessionChange(s => {
    render();                              // signed out: gone at once
    // Signed in: /bar has more to say now. A request already on its way was asked without the login, so ask after it.
    if (s) void refreshBar().then(refreshBar);
  });
  // Pages that already refresh /bar often enough leave this out.
  if (opts.pollMs) window.setInterval(() => { if (document.visibilityState === 'visible') void refreshBar(); }, opts.pollMs);
}
