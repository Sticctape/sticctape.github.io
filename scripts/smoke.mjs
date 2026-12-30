#!/usr/bin/env node
// Post-deploy check of the live site's link previews. Read-only.
//   node scripts/smoke.mjs [https://streeter.cc]
// Asks for a drink's page the way chat apps do and prints each check as it runs. Exits 1 if any fail.
const SITE = (process.argv[2] ?? 'https://streeter.cc').replace(/\/+$/, '');
const APPS = {
  'iMessage and Facebook': 'facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  Discord: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  WhatsApp: 'WhatsApp/2.23.20.0',
  Slack: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
};
const MAX_PHOTO = 5 * 1024 * 1024; // chat apps skip pictures much bigger than this
let failures = 0;

async function check(name, fn) {
  try {
    console.log(`  PASS  ${name} - ${await fn()}`);
  } catch (err) {
    failures++;
    console.log(`  FAIL  ${name} - ${err instanceof Error ? err.message : err}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const get = (path, ua = APPS.Discord) => fetch(new URL(path, SITE), { headers: { 'User-Agent': ua }, redirect: 'manual' });
const tag = (html, prop) => new RegExp(`<meta property="${prop}" content="([^"]*)"`).exec(html)?.[1];

console.log(`Link previews on ${SITE}`);
let drink = null;
await check('A drink with a photo', async () => {
  const res = await get('/api/v2/cocktails');
  expect(res.ok, `the API answered ${res.status}`);
  drink = (await res.json()).data.find(c => c.image);
  expect(drink, 'no drink on page 1 has a photo');
  return drink.name;
});
if (drink) {
  let photo = null;
  for (const [app, ua] of Object.entries(APPS)) {
    await check(`${app} sees it`, async () => {
      const res = await get(`/cocktail/?s=${drink.slug}`, ua);
      const html = await res.text();
      expect(res.status === 200, `the page answered ${res.status}`);
      photo = tag(html, 'og:image');
      expect(photo?.includes(`/photos/${drink.slug}/`), `the picture is ${photo}`);
      return tag(html, 'og:title');
    });
  }
  if (photo) {
    await check('The photo opens', async () => {
      const res = await get(new URL(photo).pathname);
      const size = (await res.arrayBuffer()).byteLength;
      const type = res.headers.get('content-type') ?? '';
      expect(res.status === 200 && type.startsWith('image/'), `${res.status} ${type}`);
      expect(size < MAX_PHOTO, `${size} bytes is too big for a preview`);
      return `${type}, ${Math.round(size / 1024)} KB`;
    });
  }
}
await check('An unknown drink keeps the generic picture', async () => {
  const res = await get('/cocktail/?s=not-a-real-drink');
  const image = tag(await res.text(), 'og:image');
  expect(res.status === 200 && image?.endsWith('/brand/og-image.jpg'), `${res.status}, ${image}`);
  return 'ok';
});
await check('Other pages still answer', async () => {
  for (const [path, want] of [['/', 200], ['/menu/', 200], ['/cocktails/', 200], ['/cocktail/', 200], ['/no-such-page/', 404], ['/cocktails.html', 301]]) {
    const res = await get(path);
    await res.body?.cancel();
    expect(res.status === want, `${path} answered ${res.status}, not ${want}`);
  }
  return 'ok';
});
if (SITE === 'https://streeter.cc') {
  await check('www leads to the same page here', async () => {
    const res = await fetch('https://www.streeter.cc/menu/?from=www', { redirect: 'manual' });
    const to = res.headers.get('location');
    expect(res.status === 301 && to === `${SITE}/menu/?from=www`, `${res.status}, ${to}`);
    return 'ok';
  });
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
