import { h } from './dom';

const PLACEHOLDER = '/img/bottle-placeholder.svg';

/** A bottle's photo, or a plain bottle shape. Decorative: the name is always next to it. */
export function bottleImage(src: string | null, eager = false) {
  const img = h('img', { src: src || PLACEHOLDER, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', class: 'bottle-img' });
  img.addEventListener('error', () => { if (img.getAttribute('src') !== PLACEHOLDER) img.src = PLACEHOLDER; }, { once: true });
  return img;
}
