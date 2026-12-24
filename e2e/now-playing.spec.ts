// Now playing: the song on the owner's Spotify shows on the menu and the bar queue while the bar is open, but only to
// people who are signed in. Spotify itself is a stand-in (support/fakes/spotify.ts) with made-up songs.
import { openBar } from './support/bar.ts';
import { GOOD_CODE, SONGS, SPOTIFY_CLIENT_ID } from './support/fakes/spotify.ts';
import { expect, expectNoSidewaysScroll, signIn, test, type OpenOptions, type Page, type Problems, type Role, type Stack } from './support/test.ts';

const [FIRST, SECOND] = SONGS as [typeof SONGS[number], typeof SONGS[number]];
const DAY = 24 * 3600_000;
// The menu and the queue each ask for news every 20 seconds.
const PAGE_ASKS_EVERY = 20_000;

/** The song strip on the menu and the bar queue. */
const strip = (page: Page) => page.locator('[data-song]');
const songFor = async (stack: Stack, as: Role) => (await stack.api('/bar', { as })).body.now_playing?.title ?? null;

/** Connect Spotify the way the owner's page does, without the page. */
async function connectSpotify(stack: Stack): Promise<void> {
  const start = await stack.api('/spotify/start', { method: 'POST', as: 'owner' });
  expect(start.status, start.text).toBe(200);
  const state = new URL(start.body.url).searchParams.get('state');
  const done = await stack.api('/spotify/connect', { method: 'POST', as: 'owner', body: { code: GOOD_CODE, state } });
  expect(done.status, done.text).toBe(200);
}

/** The API asks Spotify at most every 15 seconds. Skip the wait until it has heard that this song (or nothing) is on. */
async function untilTheApiKnows(stack: Stack, title: string | null): Promise<void> {
  await stack.sql('UPDATE spotify SET next_check = 0');
  await expect.poll(async () => (await stack.api('/spotify', { as: 'owner' })).body.song?.title ?? null).toBe(title);
}

/** Open a page whose clock the test can move, so "within 20 seconds" takes no time. */
async function openWithClock(open: (path: string, options?: OpenOptions) => Promise<Page>, path: string, options: OpenOptions): Promise<Page> {
  const page = await open('about:blank', options);
  await page.clock.install();
  await page.goto(path);
  return page;
}

/** The cover has really loaded, from our own address, and the address does not give Spotify's public id away. */
async function expectCover(page: Page, spotifyId: string): Promise<void> {
  const art = page.locator('.song__art');
  await expect(art).toHaveAttribute('src', /^\/api\/v2\/song-art\/[0-9a-f]{40}$/);
  await expect(art).not.toHaveAttribute('src', new RegExp(spotifyId));
  await expect.poll(() => art.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0)), 'the cover is 300 pixels wide').toBe(300);
}

/** Spotify's own approval page, which the owner's browser is sent to. It answers at once with what the test picked. */
async function fakeApprovalPage(page: Page, problems: Problems) {
  // The one outside address a browser may open, and only from the owner's page.
  problems.allow(/^\/now-playing\/ asked for an outside address: https:\/\/accounts\.spotify\.com\/authorize\?/);
  const approval = { answer: `code=${GOOD_CODE}`, asked: new URLSearchParams() };
  await page.context().route(/^https:\/\/accounts\.spotify\.com\/authorize\?/, route => {
    approval.asked = new URL(route.request().url()).searchParams;
    return route.fulfill({ status: 302, headers: { Location: `${approval.asked.get('redirect_uri')}?${approval.answer}&state=${approval.asked.get('state')}` } });
  });
  return approval;
}

test('the owner connects Spotify from a phone, and nobody else can', async ({ stack, open, problems }) => {
  await test.step('guests, friends and bar staff are turned away', async () => {
    const guest = await open('/now-playing/', { as: 'customer' });
    await expect(guest.locator('[data-np]')).toContainText('Owner only');
    await expect(guest.getByRole('heading', { level: 1 })).toHaveText('Owner tools');
    await expect(guest.getByRole('button', { name: /Spotify/ })).toHaveCount(0);
    for (const as of ['customer', 'friend', 'staff'] as const) {
      expect((await stack.api('/spotify', { as })).status, `${as} looks`).toBe(403);
      expect((await stack.api('/spotify/start', { method: 'POST', as })).status, `${as} connects`).toBe(403);
      expect((await stack.api('/spotify', { method: 'DELETE', as })).status, `${as} disconnects`).toBe(403);
    }
    expect((await stack.api('/spotify')).status, 'signed out').toBe(401);
  });

  // A fixed time zone, so the end date below reads the same wherever the tests run.
  const page = await open('/now-playing/', { as: 'owner', device: 'phone', context: { timezoneId: 'UTC' } });
  const approval = await fakeApprovalPage(page, problems);
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const connect = page.getByRole('button', { name: 'Connect Spotify' });
  const cleanAddress = `${stack.url}/now-playing/`;

  await test.step('saying no at Spotify is not an error', async () => {
    await expect(heading('Not connected')).toBeVisible();
    approval.answer = 'error=access_denied';
    await connect.tap();
    await expect(page.locator('.toast')).toHaveText('Spotify was not connected.');
    await expect(page).toHaveURL(cleanAddress);
    await expect(heading('Not connected')).toBeVisible();
    expect(stack.spotify.calls.token, 'nothing to trade in').toBe(0);
  });

  await test.step('an approval Spotify does not accept says so', async () => {
    approval.answer = 'code=bad-code';
    await connect.tap();
    await expect(page.locator('.toast--error')).toContainText('Spotify did not finish the connection');
    await expect(page).toHaveURL(cleanAddress);
    await expect(heading('Not connected')).toBeVisible();
    expect(stack.spotify.calls.token).toBe(1);
  });

  await test.step('saying yes connects, and shows the song that is on', async () => {
    approval.answer = `code=${GOOD_CODE}`;
    await connect.tap();
    await expect(heading('Connected')).toBeVisible();
    await expect(page.locator('.song__title')).toHaveText(FIRST.name);
    await expect(page.locator('.song__artists')).toHaveText(FIRST.artists.join(', '));
    await expectCover(page, FIRST.art);
    await expect(page, 'the one-time code is gone from the address').toHaveURL(cleanAddress);
    await expectNoSidewaysScroll(page, 'the owner\'s Spotify page on a phone');
  });

  await test.step('it only asked to see what is playing', async () => {
    expect(approval.asked.get('scope')).toBe('user-read-currently-playing');
    expect(approval.asked.get('response_type')).toBe('code');
    expect(approval.asked.get('client_id')).toBe(SPOTIFY_CLIENT_ID);
    expect(approval.asked.get('redirect_uri')).toBe(cleanAddress);
  });

  await test.step('it says when the approval runs out, 180 days from now', async () => {
    const endsAt = new Date((await stack.api('/spotify', { as: 'owner' })).body.ends_at);
    expect(Math.abs(endsAt.getTime() - (Date.now() + 180 * DAY)), 'milliseconds off').toBeLessThan(60_000);
    const shown = endsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    await expect(page.locator('[data-np]')).toContainText(`approval ends ${shown}.`);
  });
});

test('a guest and the bartender see the song, and the next one shows up by itself', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await openWithClock(open, '/menu/', { as: 'customer', device: 'phone' });

  await test.step('nothing shows until the owner has connected Spotify', async () => {
    await expect(phone.locator('.card').first()).toBeVisible();
    await expect(phone.locator('[data-bar-status]')).toHaveText('Bar open');
    await expect(strip(phone)).toBeHidden();
  });

  await connectSpotify(stack);
  await phone.reload();
  await test.step('the guest sees the song, its cover and a link to it on Spotify', async () => {
    await expect(strip(phone)).toBeVisible();
    await expect(strip(phone).locator('.song__title')).toHaveText(FIRST.name);
    await expect(strip(phone).locator('.song__artists')).toHaveText(FIRST.artists.join(', '));
    await expectCover(phone, FIRST.art);
    const link = phone.getByRole('link', { name: `Listen to ${FIRST.name} on Spotify` });
    await expect(link).toHaveAttribute('href', `https://open.spotify.com/track/${FIRST.id}`);
    // Big enough to tap, and Spotify's logo may not be drawn narrower than 70 pixels.
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect((await link.locator('img').boundingBox())!.width).toBeGreaterThanOrEqual(70);
    await expectNoSidewaysScroll(phone, 'the menu with a song');
  });

  const ipad = await openWithClock(open, '/queue/', { as: 'staff', device: 'tablet' });
  await test.step('the bartender sees it above the queue', async () => {
    await expect(strip(ipad)).toBeVisible();
    await expect(strip(ipad).locator('.song__title')).toHaveText(FIRST.name);
    await expectCover(ipad, FIRST.art);
    await expectNoSidewaysScroll(ipad, 'the queue with a song');
  });

  await test.step('the next song replaces it on both screens without a reload', async () => {
    // Marks that a reload would wipe.
    for (const page of [phone, ipad]) await page.evaluate(() => { document.body.dataset.sameLoad = 'yes'; });
    stack.spotify.song = 1;
    await untilTheApiKnows(stack, SECOND.name);
    for (const page of [phone, ipad]) {
      await page.clock.fastForward(PAGE_ASKS_EVERY);
      // The title has a <b> tag in it: it must show as typed.
      await expect(strip(page).locator('.song__title')).toHaveText(SECOND.name);
      await expect(strip(page).locator('b')).toHaveCount(0);
      await expect(strip(page).locator('.song__artists')).toHaveText(SECOND.artists.join(', '));
      await expectCover(page, SECOND.art);
      await expect(page.locator('body')).toHaveAttribute('data-same-load', 'yes');
    }
  });

  await test.step('a very long title wraps and is not cut off', async () => {
    const title = strip(phone).locator('.song__title');
    const size = await title.evaluate(e => ({
      lines: Math.round(e.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(e).lineHeight)),
      hidden: Math.max(e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight),
    }));
    expect(size.lines, 'lines').toBeGreaterThan(1);
    expect(size.hidden, 'pixels of the title that do not show').toBeLessThanOrEqual(1);
    await expectNoSidewaysScroll(phone, 'the menu with a long song title');
  });
});

test('someone who is not signed in cannot tell that a song is playing', async ({ stack, open }) => {
  await openBar(stack);
  await connectSpotify(stack);
  expect(await songFor(stack, 'customer'), 'a signed-in guest does get it').toBe(FIRST.name);

  const HINT = /spotify|now playing|\bsong\b|moonlight|placeholder trio/i;
  // What a visitor can see or hear: the tab title, the visible text and the labels of what is on screen.
  const seen = (page: Page) => page.evaluate(() => [
    document.title, document.body.innerText,
    ...[...document.querySelectorAll<HTMLElement>('[aria-label],[alt],[title]')].filter(e => e.offsetParent)
      .map(e => ['aria-label', 'alt', 'title'].map(a => e.getAttribute(a) ?? '').join(' ')),
  ].join('\n'));

  await test.step('the API does not mention it', async () => {
    const bar = await stack.api('/bar');
    expect(bar.body.open).toBe(true);
    expect(bar.body).not.toHaveProperty('now_playing');
    expect(bar.text).not.toMatch(HINT);
    // Cover ids on Spotify are public, so asking for one must not answer "is this song on?".
    expect((await stack.api(`/song-art/${FIRST.art}`)).status).toBe(404);
  });

  const visitor = await open('about:blank', { device: 'phone' });
  const pictures: string[] = [];
  visitor.on('request', r => { if (r.resourceType() === 'image' && /song|spotify/i.test(r.url())) pictures.push(r.url()); });
  for (const path of ['/', '/queue/', '/cocktails/', '/shelf/', '/now-playing/', '/menu/']) {
    await test.step(`nothing on ${path}`, async () => {
      // Every page asks whether the bar is open. Once that answer is in and the page is quiet, a song would be showing.
      const asked = visitor.waitForResponse(r => new URL(r.url()).pathname === '/api/v2/bar');
      await visitor.goto(path, { waitUntil: 'networkidle' });
      expect((await asked).status()).toBe(200);
      expect(await seen(visitor)).not.toMatch(HINT);
      await expect(visitor.locator('.song:visible')).toHaveCount(0);
      if (path === '/now-playing/') await expect(visitor.locator('[data-np]')).toContainText('Owner only');
    });
  }
  expect(pictures, 'no cover and no Spotify logo is loaded').toEqual([]);

  await test.step('signing in brings the song without a reload', async () => {
    await signIn(visitor, 'customer');
    await expect(strip(visitor)).toBeVisible();
    await expect(strip(visitor).locator('.song__title')).toHaveText(FIRST.name);
    await expectCover(visitor, FIRST.art);
  });

  await test.step('signing out takes it away at once', async () => {
    await visitor.locator('[data-account-toggle]').tap();
    await visitor.getByRole('button', { name: 'Sign out' }).tap();
    // Well before the page's next question to the API, 20 seconds later.
    await expect(strip(visitor)).toBeHidden({ timeout: 1500 });
    await expect(strip(visitor)).toBeEmpty();
    expect(await seen(visitor)).not.toMatch(HINT);
  });
});

test('the song goes away when the music is paused and when the bar closes', async ({ stack, open }) => {
  await openBar(stack);
  await connectSpotify(stack);
  const phone = await openWithClock(open, '/menu/', { as: 'customer', device: 'phone' });
  await expect(strip(phone).locator('.song__title')).toHaveText(FIRST.name);

  await test.step('paused: no song', async () => {
    stack.spotify.mode = 'paused';
    await untilTheApiKnows(stack, null);
    await phone.clock.fastForward(PAGE_ASKS_EVERY);
    await expect(strip(phone)).toBeHidden();
    expect((await stack.api('/bar', { as: 'customer' })).body.now_playing).toBeNull();
  });

  await test.step('playing again: the song is back', async () => {
    stack.spotify.mode = 'playing';
    await untilTheApiKnows(stack, FIRST.name);
    await phone.clock.fastForward(PAGE_ASKS_EVERY);
    await expect(strip(phone).locator('.song__title')).toHaveText(FIRST.name);
  });

  await test.step('bar closed: no song for guests', async () => {
    expect((await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'cancel' } })).status).toBe(200);
    await phone.clock.fastForward(PAGE_ASKS_EVERY);
    await expect(phone.locator('[data-bar-status]')).toHaveText('Bar closed');
    await expect(strip(phone)).toBeHidden();
    expect((await stack.api('/bar', { as: 'customer' })).body.now_playing).toBeNull();
  });

  await test.step('bar closed: the owner still sees it, to test the connection before a party', async () => {
    const owner = await open('/now-playing/', { as: 'owner' });
    await expect(owner.getByRole('heading', { name: 'Connected', exact: true })).toBeVisible();
    await expect(owner.locator('.song__title')).toHaveText(FIRST.name);
  });
});

test('a room full of phones asks Spotify once, and the login to Spotify is renewed when it runs out', async ({ stack }) => {
  await openBar(stack);
  await connectSpotify(stack);
  const { calls } = stack.spotify;
  const token = await stack.login('customer');
  const everyone = async () => {
    const answers = await Promise.all(Array.from({ length: 40 }, () => stack.api('/bar', { token })));
    expect(answers.map(a => a.body.now_playing?.title), 'every phone gets the song').toEqual(Array(40).fill(FIRST.name));
  };
  // Spotify's logins last an hour. Keep this one fresh, so the first half is only about songs.
  const loginLasts = (ms: number) => stack.sql('UPDATE spotify SET access_expires = ?, next_check = 0', Date.now() + ms);

  await test.step('40 phones at once, twice: one question to Spotify', async () => {
    const before = { ...calls };
    await loginLasts(3600_000);
    await everyone();
    await everyone();
    await expect.poll(() => calls.song).toBe(before.song + 1);
    // The next question 15 seconds later is the second one, so nothing extra was still on its way.
    await loginLasts(3600_000);
    await everyone();
    await expect.poll(() => calls.song).toBe(before.song + 2);
    expect(calls.token, 'a login that is still good is used again').toBe(before.token);
  });

  await test.step('a login that ran out is renewed, twice in a row', async () => {
    // Spotify hands out a new renewal key each time and may stop taking the old one.
    const savedKey = async () => (await stack.sql<{ refresh_token: string }>('SELECT refresh_token FROM spotify'))[0]!.refresh_token;
    for (const round of ['first', 'second']) {
      const before = { ...calls };
      const key = await savedKey();
      await loginLasts(0);
      await stack.api('/bar', { token });
      await expect.poll(() => calls.song, `${round} renewal`).toBe(before.song + 1);
      expect(calls.token).toBe(before.token + 1);
      const sent = new URLSearchParams(stack.spotify.requests.filter(r => r.path === '/api/token').at(-1)!.body);
      expect(Object.fromEntries(sent)).toEqual({ grant_type: 'refresh_token', refresh_token: key });
      expect(await savedKey()).toBe(`fake-refresh-${calls.token}`);
    }
    expect(await songFor(stack, 'customer'), 'the song stays on').toBe(FIRST.name);
  });
});

test('the owner is told when Spotify\'s approval is gone, connects again, and can disconnect', async ({ stack, open, problems }) => {
  await openBar(stack);
  await connectSpotify(stack);
  expect(await songFor(stack, 'customer')).toBe(FIRST.name);

  // The approval ran out, or the owner removed it in their Spotify settings. It shows at the next renewal.
  stack.spotify.mode = 'revoked';
  await stack.sql('UPDATE spotify SET access_expires = 0, next_check = 0');
  // Wait for that before opening the page: on it, the bar status and this page ask at the same time and only one of them checks.
  await expect.poll(async () => (await stack.api('/spotify', { as: 'owner' })).body.connected).toBe(false);
  const page = await open('/now-playing/', { as: 'owner', device: 'phone' });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  await test.step('the page says what happened, and guests see no song', async () => {
    await expect(page.getByRole('alert').filter({ hasText: 'approval ran out or was removed' })).toBeVisible();
    await expect(heading('Not connected')).toBeVisible();
    await expect(page.locator('.song')).toHaveCount(0);
    expect((await stack.api('/bar', { as: 'customer' })).body.now_playing).toBeNull();
  });

  await test.step('connecting again fixes it', async () => {
    stack.spotify.mode = 'playing';
    await fakeApprovalPage(page, problems);
    await page.getByRole('button', { name: 'Connect Spotify' }).tap();
    await expect(heading('Connected')).toBeVisible();
    await expect(page.locator('[data-np] .notice--warn')).toHaveCount(0);
    await expect(page.locator('.song__title')).toHaveText(FIRST.name);
    expect(await songFor(stack, 'customer')).toBe(FIRST.name);
  });

  const dialog = page.locator('#confirm-dialog');
  await test.step('Disconnect asks first, and Cancel changes nothing', async () => {
    await page.getByRole('button', { name: 'Disconnect' }).tap();
    await expect(dialog).toContainText('Disconnect Spotify?');
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await expect(dialog).toBeHidden();
    await expect(heading('Connected')).toBeVisible();
    expect((await stack.api('/spotify', { as: 'owner' })).body.connected).toBe(true);
  });

  await test.step('Disconnect forgets the account and takes the song away', async () => {
    await page.getByRole('button', { name: 'Disconnect' }).tap();
    await dialog.getByRole('button', { name: 'Disconnect' }).tap();
    await expect(heading('Not connected')).toBeVisible();
    await expect(page.locator('.song')).toHaveCount(0);
    expect((await stack.api('/spotify', { as: 'owner' })).body).toMatchObject({ connected: false, problem: null, song: null });
    expect(await songFor(stack, 'customer')).toBeNull();
    const kept = await stack.sql('SELECT refresh_token, access_token, connected_at, song FROM spotify');
    expect(kept).toEqual([{ refresh_token: null, access_token: null, connected_at: null, song: null }]);
  });
});
