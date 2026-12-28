// Fills in the link preview tags on /cocktail/?s=<slug>, so a drink texted to a friend shows its own name and photo.
//
// The site is static files and chat apps don't run scripts, so this is the one page that needs a Worker. Every other
// address is served straight from the files without running it (run_worker_first in wrangler.toml).
// Anything that goes wrong here (unknown drink, API down or slow) serves the page exactly as it was built.
import { type PreviewSource, type SharePreview, sharePreview, slugFrom } from '../src/lib/share-preview';

export interface Env {
  ASSETS: Fetcher;
  /** streeter-api, through a service binding: a normal request to our own domain would not reach it. */
  API: Fetcher;
}

// People wait for this too, not just chat apps, so a slow answer is dropped (it still lands in the cache).
const LOOKUP_TIMEOUT_MS = 2000;
// Its answer may take this long to reach the cache. After that it counts as down, so it is not asked on every view.
const API_TIMEOUT_MS = 10_000;
const FOUND_TTL = 600;
const UNKNOWN_TTL = 300;
const FAILED_TTL = 60; // while the API is down, only one visitor a minute per drink waits for it

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const reading = req.method === 'GET' || req.method === 'HEAD';
    const slug = reading && url.pathname === '/cocktail/' ? slugFrom(url.searchParams) : null;
    if (!slug) return env.ASSETS.fetch(req);

    // The file's ETag says nothing about the drink, so a "not modified" answer could keep an old preview alive.
    const headers = new Headers(req.headers);
    headers.delete('If-None-Match');
    headers.delete('If-Modified-Since');
    const [page, preview] = await Promise.all([
      env.ASSETS.fetch(new Request(req, { headers })),
      previewInTime(slug, env, ctx),
    ]);
    if (!preview || page.status !== 200) return page;

    const out = new Response(fillTags(page, preview).body, page);
    out.headers.delete('ETag');
    out.headers.delete('Content-Length');
    return out;
  },
} satisfies ExportedHandler<Env>;

async function previewInTime(slug: string, env: Env, ctx: ExecutionContext): Promise<SharePreview | null> {
  const found = lookUp(slug, env).catch(err => {
    console.error('Share preview lookup failed', slug, err);
    return null;
  });
  ctx.waitUntil(found);
  const late = new Promise<null>(done => { setTimeout(() => done(null), LOOKUP_TIMEOUT_MS); });
  return Promise.race([found, late]);
}

async function lookUp(slug: string, env: Env): Promise<SharePreview | null> {
  const cache = caches.default;
  const key = `https://share-preview.internal/cocktail/${slug}`;
  const hit = await cache.match(key);
  if (hit) return hit.json();

  // No login is passed on, so this is always the public view: no amounts, no method.
  let preview: SharePreview | null = null;
  let ttl = FAILED_TTL;
  try {
    const res = await env.API.fetch(`https://streeter.cc/api/v2/cocktails/${slug}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(API_TIMEOUT_MS) });
    if (res.ok) {
      preview = sharePreview(await res.json<PreviewSource>());
      ttl = FOUND_TTL;
    } else {
      await res.body?.cancel();
      if (res.status === 404) ttl = UNKNOWN_TTL;
    }
  } catch (err) {
    console.error('Share preview: streeter-api did not answer', err);
  }
  await cache.put(key, Response.json(preview, { headers: { 'Cache-Control': `max-age=${ttl}` } }));
  return preview;
}

function fillTags(page: Response, p: SharePreview): Response {
  const set = (attr: string, value: string) => ({ element(el: Element) { el.setAttribute(attr, escapeText(value)); } });
  const rw = new HTMLRewriter()
    .on('head > title', { element(el) { el.setInnerContent(p.pageTitle); } })
    .on('meta[name="description"]', set('content', p.description))
    .on('link[rel="canonical"]', set('href', p.url))
    .on('meta[property="og:title"]', set('content', p.title))
    .on('meta[property="og:description"]', set('content', p.description))
    .on('meta[property="og:url"]', set('content', p.url));
  if (p.image) {
    // The size tags describe the generic picture, not this photo.
    const drop = { element(el: Element) { el.remove(); } };
    rw.on('meta[property="og:image"]', set('content', p.image))
      .on('meta[property="og:image:width"]', drop)
      .on('meta[property="og:image:height"]', drop);
  }
  return rw.transform(page);
}

// setAttribute only escapes quotes. Browsers accept a bare < there, but some link scrapers are sloppier.
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
