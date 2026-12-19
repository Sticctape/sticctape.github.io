// Tiny DOM helpers. API data only ever reaches the page through textContent and
// setAttribute on safe attributes, never innerHTML.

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
export function safeUrl(url: string): string {
  const u = url.trim();
  if (u.startsWith('/') || u.startsWith('./') || u.startsWith('?') || u.startsWith('#')) return u;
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
export function drinkImage(src: string | null, alt: string, opts: { eager?: boolean; sizes?: string } = {}) {
  const img = h('img', {
    src: src || PLACEHOLDER_IMG,
    alt,
    loading: opts.eager ? 'eager' : 'lazy',
    decoding: 'async',
    width: 360,
    height: 360,
    class: src ? 'drink-img' : 'drink-img is-placeholder',
  });
  img.addEventListener('error', () => {
    if (img.getAttribute('src') !== PLACEHOLDER_IMG) {
      img.src = PLACEHOLDER_IMG;
      img.classList.add('is-placeholder');
    }
  }, { once: true });
  return img;
}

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
