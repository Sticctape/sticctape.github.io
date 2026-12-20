// Tiny DOM helpers. API data only ever reaches the page through textContent and
// setAttribute on safe attributes, never innerHTML.
import { thumbHashToDataURL } from 'thumbhash';

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'class') {
      el.className = String(v);
    } else if (k === 'href' || k === 'src') {
      el.setAttribute(k, safeUrl(String(v)));
    } else if (v === true) {
      el.setAttribute(k, '');
    } else {
      el.setAttribute(k, String(v));
    }
  }
  append(el, ...children);
  return el;
}

export function append(el: Element, ...children: Child[]) {
  for (const c of children) {
    if (c == null || c === false) continue;
    el.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

// Only http(s), same-origin relative paths and data:image are allowed into href/src.
// "//host", "/\host" and "\\host" are other origins to a browser (it reads "\" as "/" and drops tabs and
// newlines, so "/\t/host" is "//host" too): anything with those characters is refused outright.
export function safeUrl(url: string): string {
  const u = url.trim();
  if (/[\\\t\n\r]/.test(u)) return '#';
  if (u.startsWith('/') && !u.startsWith('//')) return u;
  if (u.startsWith('./') || u.startsWith('?') || u.startsWith('#')) return u;
  if (/^https?:\/\//i.test(u)) return u;
  if (/^data:image\//i.test(u)) return u;
  return '#';
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

export function clear(el: Element) {
  el.replaceChildren();
}

export const PLACEHOLDER_IMG = '/img/glass-placeholder.webp';

// Lazy image with a graceful fallback (Bar Assistant photos may be missing or private).
// Photos start transparent and fade in once loaded.
export function drinkImage(src: string | null, alt: string, opts: { eager?: boolean; sizes?: string } = {}) {
  const img = h('img', {
    src: src || PLACEHOLDER_IMG,
    alt,
    loading: opts.eager ? 'eager' : 'lazy',
    decoding: 'async',
    width: 360,
    height: 360,
    class: src ? 'drink-img is-loading' : 'drink-img is-placeholder',
  });
  const loaded = () => img.classList.remove('is-loading');
  img.addEventListener('load', loaded, { once: true });
  img.addEventListener('error', () => {
    loaded();
    if (img.getAttribute('src') !== PLACEHOLDER_IMG) {
      img.src = PLACEHOLDER_IMG;
      img.classList.add('is-placeholder');
    }
  }, { once: true });
  return img;
}

// Base64 ThumbHash from Bar Assistant -> tiny PNG data URL, or null if it is not a valid hash.
export function thumbHashUrl(hash: string | null | undefined) {
  if (!hash) return null;
  try {
    const bin = atob(hash);
    if (bin.length < 5 || bin.length > 64) return null;
    return thumbHashToDataURL(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

const cssUrl = (u: string) => `url("${u.replace(/["\\\n\r]/g, ch => encodeURIComponent(ch))}")`;

export interface DrinkPhoto {
  src: string | null;
  placeholder?: string | null; // ThumbHash, shown blurred until the photo loads
  preview?: string | null; // a smaller (often already cached) image shown sharp under the photo while it loads
  small?: string | null; // used instead of src on narrow screens (the detail page's ~400px thumb on phones)
}

// Photo box for cards and the detail page: blurred ThumbHash, then an optional sharp preview, then the photo.
export function drinkMedia(className: string, photo: DrinkPhoto, alt: string, opts: { eager?: boolean } = {}) {
  const img = drinkImage(photo.src, alt, opts);
  const small = photo.src && photo.small && photo.small !== photo.src && safeUrl(photo.small) !== '#' ? photo.small : null;
  // <picture> so phones fetch the small image only; desktop gets the full photo.
  const main = small ? h('picture', {}, h('source', { media: SMALL_MEDIA, srcset: small }), img) : img;
  const box = h('div', { class: className });
  if (!photo.src) {
    box.append(main);
    return box;
  }
  const preview = photo.preview && photo.preview !== photo.src && safeUrl(photo.preview) !== '#'
    && !(small && matchMedia(SMALL_MEDIA).matches) ? photo.preview : null;
  if (preview) {
    // A real <img>, not part of the blurred layer, so the cached thumb paints sharp.
    const pre = h('img', { src: preview, alt: '', 'aria-hidden': 'true', decoding: 'async', class: 'drink-img drink-img--preview' });
    pre.addEventListener('error', () => pre.remove(), { once: true });
    img.addEventListener('load', () => setTimeout(() => pre.remove(), 600), { once: true });
    box.append(pre);
  }
  box.append(main);
  const hash = thumbHashUrl(photo.placeholder);
  if (hash) {
    // CSSOM (not a style attribute), so the CSP allows it; img-src covers the data: URL.
    box.style.setProperty('--preview', cssUrl(hash));
    box.classList.add('has-preview');
    img.addEventListener('load', () => box.classList.add('is-loaded'), { once: true });
  }
  img.addEventListener('error', () => {
    box.classList.remove('has-preview');
    box.querySelector('.drink-img--preview')?.remove();
    // Drop the <source> too, or phones would keep showing the broken small image instead of the glass.
    box.querySelector('picture source')?.remove();
  }, { once: true });
  return box;
}

const SMALL_MEDIA = '(max-width: 899px)';

// ---- small UI states ------------------------------------------------------

export function stateBlock(kind: 'loading' | 'empty' | 'error', title: string, detail?: string, action?: { label: string; onClick: () => void }) {
  const el = h('div', { class: `state state--${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    kind === 'loading' ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : null,
    h('p', { class: 'state__title' }, title),
    detail ? h('p', { class: 'state__detail' }, detail) : null,
  );
  if (action) el.append(h('button', { class: 'btn btn--ghost', type: 'button', onclick: action.onClick as EventListener }, action.label));
  return el;
}

export function skeletonCards(n: number) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    frag.append(h('div', { class: 'card card--skeleton', 'aria-hidden': 'true' },
      h('div', { class: 'card__media' }),
      h('div', { class: 'card__body' }, h('span', { class: 'sk sk--title' }), h('span', { class: 'sk sk--line' }), h('span', { class: 'sk sk--line sk--short' })),
    ));
  }
  return frag;
}

// ---- toasts ---------------------------------------------------------------

export function toast(message: string, kind: 'info' | 'success' | 'error' = 'info') {
  // Modal dialogs live in the top layer, so put the toasts inside the open one to keep them visible.
  const host = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body;
  let region = host.querySelector<HTMLElement>(':scope > .toasts');
  if (!region) {
    region = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    host.append(region);
  }
  const t = h('div', { class: `toast toast--${kind}` }, message);
  region.append(t);
  setTimeout(() => {
    t.classList.add('is-leaving');
    setTimeout(() => t.remove(), 300);
  }, 4200);
}

export function timeAgo(iso: string, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hr = Math.floor(m / 60);
  return `${hr} h ${m % 60} min ago`;
}

export function minutesSince(iso: string, now = Date.now()) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60000)) : 0;
}
