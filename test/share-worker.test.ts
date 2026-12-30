// Runs the real Worker with the real wrangler.toml and the built site in dist/, against a stand-in streeter-api.
// Needs `npm run build` first; without it these are skipped (but never in CI).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';

const built = existsSync('dist/cocktail/index.html');
if (!built && process.env.CI) throw new Error('Run `npm run build` before `npm test`');

describe.skipIf(!built)('link previews on /cocktail/', () => {
  const server = createTestHarness({
    workers: [
      { configPath: './wrangler.toml' },
      { config: { name: 'streeter-api', main: 'test/stubs/streeter-api.ts', compatibility_date: '2026-12-01' } },
    ],
  });
  beforeAll(() => server.listen(), 60_000);
  afterAll(() => server.close());

  const file = built ? readFileSync('dist/cocktail/index.html', 'utf8') : '';
  const page = async (path: string, init: { method?: string; headers?: Record<string, string> } = {}) => {
    const res = await server.fetch(`https://streeter.cc${path}`, { redirect: 'manual', ...init });
    return { res, html: await res.text() };
  };
  const calls = async () => (await (await server.getWorker('streeter-api').fetch('https://streeter.cc/calls')).json()) as { path: string; auth: string | null; cookie: string | null }[];
  const tag = (html: string, prop: string) => new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`).exec(html)?.[1];

  it('shows the drink\'s own name, words and photo, and nothing private', async () => {
    await calls();
    const { res, html } = await page('/cocktail/?s=final-ward', { headers: { Authorization: 'Bearer secret', Cookie: 'a=b', 'If-None-Match': '*' } });
    expect(res.status).toBe(200);
    expect(html).toContain('<title>Final Ward | Streeters</title>');
    expect(tag(html, 'og:title')).toBe('Final Ward');
    expect(tag(html, 'og:description')).toBe('Final Ward: Rye, Lime Juice.');
    expect(tag(html, 'description')).toBe('Final Ward: Rye, Lime Juice.');
    expect(tag(html, 'og:url')).toBe('https://streeter.cc/cocktail/?s=final-ward');
    expect(tag(html, 'og:image')).toBe('https://streeter.cc/api/v2/photos/final-ward/101-0000beef');
    expect(html).toContain('<link rel="canonical" href="https://streeter.cc/cocktail/?s=final-ward"');
    expect(html).not.toContain('og:image:width');
    expect(html).not.toMatch(/1\.75|0\.75|Shake hard|Lime wheel|bar-api/);
    // Same security headers as every other page, and no ETag to go stale.
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(res.headers.get('ETag')).toBeNull();
    // The body is untouched, and the API was asked without anyone's login.
    expect(html.slice(html.indexOf('<body'))).toBe(file.slice(file.indexOf('<body')));
    expect(await calls()).toEqual([{ path: '/api/v2/cocktails/final-ward', auth: null, cookie: null }]);
  });

  // public/_headers: the kitchen panel shows these two pages in a frame, and nothing else may be framed by another site.
  it('lets only the kitchen panel frame the kiosk and the queue', async () => {
    const framers = async (path: string) => (await page(path)).res.headers.get('Content-Security-Policy');
    const panel = "frame-ancestors 'self' http://10.86.50.5 http://10.86.40.70 https://ha.streeter.cc";
    expect(await framers('/kiosk/')).toBe(panel);
    expect(await framers('/queue/')).toBe(panel);
    for (const path of ['/', '/menu/', '/stats/', '/parties/', '/cocktail/?s=final-ward']) expect(await framers(path)).toBeNull();
  });

  it('remembers a drink instead of asking every time', async () => {
    await page('/cocktail/?s=final-ward');
    await page('/cocktail/?s=FINAL-WARD&utm_source=x');
    expect(await calls()).toEqual([]);
  });

  it('keeps the generic picture when there is no usable photo', async () => {
    for (const [slug, name] of [['no-photo', 'No Photo'], ['bad-photo', 'Bad Photo']]) {
      const { html } = await page(`/cocktail/?s=${slug}`);
      expect(tag(html, 'og:title')).toBe(name);
      expect(tag(html, 'og:image')).toBe('https://streeter.cc/brand/og-image.jpg');
      expect(html).toContain('og:image:width');
    }
  });

  it('escapes names and descriptions', async () => {
    const { html } = await page('/cocktail/?s=nasty');
    const head = html.slice(0, html.indexOf('<body'));
    expect(head).not.toContain('<script>alert');
    expect(head).toContain('&lt;script&gt;alert(1)&lt;/script&gt; Rock &amp;amp; Rye | Streeters</title>');
    expect(tag(html, 'og:title')).toBe('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; Rock &amp;amp; Rye');
  });

  it('serves the page exactly as built for an unknown drink, a broken API or no drink', async () => {
    for (const path of ['/cocktail/?s=nope', '/cocktail/?s=api-down', '/cocktail/?s=garbage', '/cocktail/?s=%3Cscript%3E', '/cocktail/?s=', '/cocktail/']) {
      const { res, html } = await page(path);
      expect(res.status, path).toBe(200);
      expect(html, path).toBe(file);
    }
  });

  it('gives up on a slow API after two seconds, then has the answer ready', async () => {
    const start = Date.now();
    expect((await page('/cocktail/?s=slow')).html).toBe(file);
    expect(Date.now() - start).toBeLessThan(3500);
    await new Promise(done => { setTimeout(done, 3000); });
    expect(tag((await page('/cocktail/?s=slow')).html, 'og:title')).toBe('Slow One');
  }, 15_000);

  it('asks an API that hangs once a minute, not on every view', async () => {
    await calls();
    expect((await page('/cocktail/?s=stuck')).html).toBe(file);
    await new Promise(done => { setTimeout(done, 9000); });
    const start = Date.now();
    expect((await page('/cocktail/?s=stuck')).html).toBe(file);
    expect(Date.now() - start).toBeLessThan(1000);
    expect((await calls()).map(c => c.path)).toEqual(['/api/v2/cocktails/stuck']);
  }, 20_000);

  it('serves a drink whose description is cut inside an emoji', async () => {
    const { res, html } = await page('/cocktail/?s=emoji');
    expect(res.status).toBe(200);
    expect(tag(html, 'og:description')).toMatch(/^\u{1F378}+\.\.\.$/u);
  });

  it('leaves every other address alone', async () => {
    await calls();
    const home = await page('/?s=final-ward');
    expect(home.html).toBe(readFileSync('dist/index.html', 'utf8'));
    expect((await page('/cocktails/')).html).toBe(readFileSync('dist/cocktails/index.html', 'utf8'));
    const missing = await page('/nope/');
    expect(missing.res.status).toBe(404);
    expect(missing.html).toBe(readFileSync('dist/404.html', 'utf8'));
    const old = await page('/cocktails.html');
    expect([old.res.status, old.res.headers.get('Location')]).toEqual([301, '/cocktails/']);
    const noSlash = await page('/cocktail?s=final-ward');
    expect(noSlash.res.status).toBe(307);
    expect(noSlash.res.headers.get('Location')).toBe('/cocktail/?s=final-ward');
    const head = await page('/cocktail/?s=final-ward', { method: 'HEAD' });
    expect([head.res.status, head.html]).toEqual([200, '']);
    expect(await calls()).toEqual([]);
  });
});
