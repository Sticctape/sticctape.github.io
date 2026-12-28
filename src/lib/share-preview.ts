// What a shared link to one drink says: title, description, address and photo. Used by the Worker that fills in
// the preview tags (worker/index.ts) and by the cocktail page itself. No DOM and no API calls.
//
// Only ever built from the name, description, ingredient names and photo, all of which the public already sees.
// Amounts, method and garnish must never be added here: chat apps keep their own copy of a preview.
import { site } from '../content/site';

export interface PreviewSource {
  slug: string;
  name: string;
  description?: string | null;
  image?: string | null;
  ingredients?: { name: string }[];
}

export interface SharePreview {
  title: string;     // what the chat app shows
  pageTitle: string; // the browser tab
  description: string;
  url: string;
  image: string | null; // null: keep the generic Streeters picture
}

export const SLUG_RE = /^[a-z0-9-]{1,120}$/;
const PHOTO_RE = /^\/api\/v2\/photos\/[a-z0-9-]{1,120}\/\d{1,10}-[0-9a-f]{8}$/;
const MAX_DESCRIPTION = 200;

/** The drink a /cocktail/?s=<slug> address asks for, or null when it names none. */
export function slugFrom(params: URLSearchParams): string | null {
  const slug = (params.get('s') ?? '').trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : null;
}

const oneLine = (s: string) => s.replace(/[\s\p{Cc}]+/gu, ' ').trim();

function shorten(s: string, max: number) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 3).replace(/[\uD800-\uDBFF]$/, ''); // never half an emoji: the Worker can't write that
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, '')}...`;
}

export function sharePreview(c: PreviewSource): SharePreview {
  const name = oneLine(c.name);
  const parts = (c.ingredients ?? []).map(i => oneLine(i.name)).filter(Boolean).join(', ');
  const description = oneLine(c.description ?? '') || (parts ? `${name}: ${parts}.` : `${name} at ${site.name}.`);
  return {
    title: name,
    pageTitle: `${name} | ${site.name}`,
    description: shorten(description, MAX_DESCRIPTION),
    url: `${site.url}/cocktail/?s=${encodeURIComponent(c.slug)}`,
    image: c.image && PHOTO_RE.test(c.image) ? `${site.url}${c.image}` : null,
  };
}
