// Link previews: a drink texted to a friend shows that drink's own name, words and photo in the chat, and nothing that
// only the bar may see. The site Worker asks the API Worker for the drink (a direct line between the two) and writes
// the answer into the page's preview tags. Chat apps don't run scripts, so these tests read the page as it is sent.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR } from './support/paths.ts';
import { expect, signIn, test, type Stack } from './support/test.ts';

/** The public address of the site. The tags must name it in full, whatever address the page was asked for on. */
const PUBLIC = 'https://streeter.cc';
const GENERIC_PICTURE = `${PUBLIC}/brand/og-image.jpg`;

/** What a chat app gets when it looks at a link. */
async function lookLikeAChatApp(stack: Stack, path: string) {
  const res = await fetch(stack.url + path, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' } });
  const bytes = Buffer.from(await res.arrayBuffer());
  const html = bytes.toString('utf8');
  /** A preview tag exactly as sent, so code in it would show up. */
  const tag = (name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html)?.[1];
  return { status: res.status, type: res.headers.get('content-type'), bytes, html, tag };
}

/** The page as it was built, for a link that names no drink the public can see. */
function expectPlainPage(page: Awaited<ReturnType<typeof lookLikeAChatApp>>): void {
  expect(page.status).toBe(200);
  expect(page.html).toContain('<title>Cocktail | Streeters</title>');
  expect(page.tag('og:title')).toBe('Cocktail');
  expect(page.tag('og:description')).toBe('A cocktail from the Streeters library.');
  expect(page.tag('og:image')).toBe(GENERIC_PICTURE);
}

test('a drink link in a chat shows that drink\'s name, words and photo, and none of the recipe', async ({ stack, open }) => {
  const drink = stack.ba.cocktail('final-ward');
  Object.assign(drink, { instructions: 'SECRET METHOD', garnish: 'SECRET GARNISH', glass: { id: 9, name: 'SECRET GLASS' } });
  Object.assign(drink.ingredients[0]!, { amount: 13.37, units: 'SECRETOZ', note: 'SECRET NOTE' });

  await test.step('only the bar\'s friends see the recipe', async () => {
    const recipe = (await stack.api('/cocktails/final-ward', { as: 'friend' })).text;
    for (const secret of ['SECRET METHOD', 'SECRET GARNISH', 'SECRET GLASS', 'SECRETOZ', 'SECRET NOTE', '13.37']) expect(recipe).toContain(secret);
    expect((await stack.api('/cocktails/final-ward')).text, 'everyone else').not.toMatch(/SECRET|13\.37/);
  });

  const link = await lookLikeAChatApp(stack, '/cocktail/?s=final-ward');
  await test.step('the preview is about this drink', async () => {
    expect(link.status).toBe(200);
    expect(link.html).toContain('<title>Final Ward | Streeters</title>');
    expect(link.tag('og:title')).toBe('Final Ward');
    expect(link.tag('og:description')).toBe('A rye twist on the Last Word: equal parts, sharp and herbal.');
    expect(link.tag('og:url')).toBe(`${PUBLIC}/cocktail/?s=final-ward`);
    expect(link.tag('og:image')).toMatch(/^https:\/\/streeter\.cc\/api\/v2\/photos\/final-ward\/\d+-[0-9a-f]{8}$/);
    // These describe the generic picture, not this photo.
    expect(link.tag('og:image:width')).toBeUndefined();
    expect(link.tag('og:image:height')).toBeUndefined();
  });

  await test.step('no amounts, method or garnish, and not where Bar Assistant lives', async () => {
    expect(link.html).not.toMatch(/SECRET|13\.37/);
    expect(link.html).not.toContain(stack.ba.url);
  });

  await test.step('the photo opens without signing in, and it is this drink\'s photo', async () => {
    const photo = await lookLikeAChatApp(stack, new URL(link.tag('og:image')!).pathname);
    expect(photo.status).toBe(200);
    expect(photo.type).toBe('image/webp');
    expect(photo.bytes.equals(readFileSync(join(SITE_DIR, 'mock', 'photos', 'finalward.webp'))), 'same picture as Bar Assistant has').toBe(true);
  });

  await test.step('a drink without a description lists what is in it, without amounts', async () => {
    await stack.api('/cocktails/banana-stand');
    const page = await lookLikeAChatApp(stack, '/cocktail/?s=banana-stand');
    expect(page.tag('og:title')).toBe('Banana Stand');
    expect(page.tag('og:description')).toBe('Banana Stand: Rittenhouse Rye Whiskey, Pierre Ferrand 1840 Cognac, Giffard Banane du Bresil Banana Liqueur, Honey Syrup, Angostura Bitters.');
  });

  await test.step('the friend who opens the link gets the drink\'s page', async () => {
    const phone = await open('/cocktail/?s=final-ward', { device: 'phone' });
    await expect(phone.getByRole('heading', { level: 1, name: 'Final Ward', exact: true })).toBeVisible();
    await expect(phone).toHaveTitle('Final Ward | Streeters');
    await expect(phone.locator('.spec')).toContainText('Rittenhouse Rye Whiskey');
    await expect(phone.locator('body')).not.toContainText(/SECRET|13\.37/);
  });
});

test('a link to an unknown drink, or one from another bar, gives nothing away', async ({ stack, open }) => {
  // The owner's private bar: the API's login can see it, the public must not.
  stack.ba.otherBars.push({ ...stack.ba.cocktail('final-ward'), id: 900, bar_id: 2, slug: 'back-room', name: 'Back Room Secret', description: 'Back Room words' });

  for (const slug of ['not-a-drink', 'back-room']) {
    await test.step(slug, async () => {
      expect((await stack.api(`/cocktails/${slug}`)).status).toBe(404);
      const page = await lookLikeAChatApp(stack, `/cocktail/?s=${slug}`);
      expectPlainPage(page);
      expect(page.html).not.toMatch(/Back Room/);
    });
  }
  expect(stack.ba.requests.some(r => r.path === '/api/cocktails/back-room'), 'the API did look it up').toBe(true);

  await test.step('its photo does not open either', async () => {
    // The id and version of the private drink's photo, taken from the public drink it was copied from.
    const { image } = (await stack.api('/cocktails/final-ward')).body as { image: string };
    expect((await lookLikeAChatApp(stack, image)).status, 'the public drink\'s photo').toBe(200);
    expect((await lookLikeAChatApp(stack, image.replace('final-ward', 'back-room'))).status).toBe(404);
  });

  await test.step('a person who opens the link is told it is not there', async () => {
    const page = await open('/cocktail/?s=back-room');
    await expect(page.locator('[data-detail]')).toContainText('We could not find that cocktail');
    await expect(page.locator('body')).not.toContainText('Back Room');
    await expect(page).toHaveTitle('Cocktail | Streeters');
  });
});

// In the real library this one is named after a person. The API keeps it for people who sign in (src/library-preview.ts there).
test('the drink that is kept from visitors opens once somebody signs in, and its link says nothing', async ({ stack, open }) => {
  const LINK = '/cocktail/?s=captains-ideal-daiquiri';
  const page = await lookLikeAChatApp(stack, LINK);
  expectPlainPage(page);
  expect(page.html).not.toMatch(/captain|daiquiri/i);

  const phone = await open(LINK, { device: 'phone' });
  await expect(phone.locator('[data-detail]')).toContainText('We could not find that cocktail');
  await expect(phone.locator('body')).not.toContainText(/captain/i);
  await signIn(phone, 'customer');
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText('Captain\'s Ideal Daiquiri');
  await expect(phone).toHaveTitle('Captain\'s Ideal Daiquiri | Streeters');
});

test('an apostrophe or an & in a drink\'s words reads as one everywhere', async ({ stack, open }) => {
  // Bar Assistant sends these texts escaped for HTML.
  stack.ba.cocktail('amelia').garnish = 'A sailor\'s knot & "luck"';
  const WORDS = 'The captain\'s house drink, tart and dark.';
  stack.ba.cocktail('amelia').description = WORDS;

  await test.step('on the drink\'s page', async () => {
    const phone = await open('/cocktail/?s=amelia', { device: 'phone', as: 'customer' });
    await expect(phone.locator('.detail__desc')).toHaveText(WORDS);
  });
  await test.step('in the recipe', async () => {
    const page = await open('/cocktail/?s=amelia', { as: 'friend' });
    await expect(page.locator('.detail__method')).toHaveText(stack.ba.cocktail('amelia').instructions!);
    await expect(page.locator('.detail__body')).toContainText('A sailor\'s knot & "luck"');
  });
  await test.step('in a link', async () => {
    expect((await lookLikeAChatApp(stack, '/cocktail/?s=amelia')).tag('og:description')).toBe(WORDS);
  });
});

test.describe('hostile names', () => {
  test.use({ stackOptions: { ba: { nasty: true } } });

  test('code in a drink\'s name or description stays plain text in the preview', async ({ stack, open }) => {
    await stack.api('/cocktails/xss-test');
    const link = await lookLikeAChatApp(stack, '/cocktail/?s=xss-test');
    // As sent: not one raw < or quote from the name, so no chat app can mistake it for a tag.
    expect(link.tag('og:title')).toMatch(/^&lt;img src=x onerror=alert\(1\)&gt; &quot;Quote&quot; &amp; Co/);
    expect(link.tag('og:description')).toBe('&lt;script&gt;alert(2)&lt;/script&gt;');
    expect(link.html).not.toContain('<img src=x');
    expect(link.html).not.toContain('<script>alert(2)');

    // A pop-up would mean the code ran.
    const page = await open('about:blank');
    const popups: string[] = [];
    page.on('dialog', d => { popups.push(d.message()); void d.dismiss(); });
    await page.goto('/cocktail/?s=xss-test');
    await expect(page.locator('h1')).toContainText('<img src=x onerror=alert(1)> "Quote" & Co');
    await expect(page.locator('.detail__desc')).toHaveText('<script>alert(2)</script>');
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(popups).toEqual([]);
  });
});

test('with the homelab slow or down, a drink link still opens, with a plain message', async ({ stack, open }) => {
  await test.step('slow: the page does not wait for the preview', async () => {
    stack.ba.slowCocktailMs = 6000;
    const started = Date.now();
    expectPlainPage(await lookLikeAChatApp(stack, '/cocktail/?s=painkiller'));
    expect(Date.now() - started, 'milliseconds, when the homelab needs 6000').toBeLessThan(5000);
    stack.ba.slowCocktailMs = 0;
  });

  stack.ba.down = true;
  await test.step('down: a chat app gets the general Streeters preview', async () => {
    expectPlainPage(await lookLikeAChatApp(stack, '/cocktail/?s=final-ward'));
  });

  await test.step('down: a person gets the page, a message and a way to try again', async () => {
    const page = await open('/cocktail/?s=final-ward', { device: 'phone' });
    const detail = page.locator('[data-detail]');
    await expect(detail).toHaveAttribute('aria-busy', 'false');
    await expect(detail.getByRole('alert')).toContainText('Could not load this cocktail');
    await expect(detail.getByRole('alert')).toContainText('The bar is having trouble right now. Try again shortly.');

    stack.ba.down = false;
    await detail.getByRole('button', { name: 'Try again' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Final Ward', exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Final Ward | Streeters');
  });
});
