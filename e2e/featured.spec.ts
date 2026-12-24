// Drink of the week: the owner queues drinks on /featured/, and the one that is running gets a spot on the home page.
import { openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, test, type Page, type Stack } from './support/test.ts';

interface Entry { id: string; name: string; starts_on: string; ends_on: string; status: string }
interface Schedule { today: string; next_open: string; entries: Entry[] }

const schedule = async (stack: Stack) => (await stack.api<Schedule>('/featured/schedule', { as: 'owner' })).body;

/** Queue a drink through the API, on the first free day. */
async function queue(stack: Stack, slug: string, blurb: string | null = null): Promise<Entry> {
  const starts_on = (await schedule(stack)).next_open;
  const r = await stack.api<Schedule>('/featured', { method: 'POST', as: 'owner', body: { slug, starts_on, blurb } });
  expect(r.status, r.text).toBe(201);
  return r.body.entries.find(e => e.starts_on === starts_on)!;
}

/** A pasted link: one long word that a phone has to break. */
const LINK = 'https://example.com/watch?v=abcdefghijk&list=PLabcdefghijklmnopqrstuvwxyz012345';

const plusDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const inWords = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const inShort = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// The owner page.
const group = (page: Page, title: string) => page.locator('.fw-group', { has: page.getByRole('heading', { name: title, exact: true }) });
async function pick(page: Page, search: string, name: string): Promise<void> {
  await page.locator('#fw-q').fill(search);
  await page.getByRole('button', { name: `Pick ${name}`, exact: true }).click();
  await expect(page.locator('.fw-chosen')).toContainText(name);
}

// The home page. The spot is hidden until the API has answered, so "not there" only counts after that answer.
const spot = (page: Page) => page.locator('[data-featured]');
async function reloadHome(page: Page): Promise<void> {
  const [answer] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === '/api/v2/featured'),
    page.reload(),
  ]);
  expect(answer.status()).toBe(200);
  await expect(page.locator('[data-menu-preview] .card')).toHaveCount(4);
}

test('the owner queues drinks for the coming weeks, and a day can only be taken once', async ({ stack, open }) => {
  const { today } = await schedule(stack);
  const page = await open('/featured/', { as: 'owner' });
  const live = group(page, 'On the home page');
  const next = group(page, 'Up next');
  const hint = page.locator('#fw-date-hint');
  const error = page.locator('[data-fw-error]');
  const add = page.getByRole('button', { name: 'Add to the queue' });
  await expect(live).toContainText('Nothing right now, so the spot is hidden.');
  await expect(next).toContainText('Nothing queued.');

  await test.step('the form needs a drink', async () => {
    await add.click();
    await expect(error).toHaveText('Pick a drink first.');
    await expect(page.locator('#fw-q')).toBeFocused();
  });

  await test.step('the first drink starts today and runs for a week', async () => {
    await pick(page, 'painkiller', 'Painkiller');
    await expect(page.locator('#fw-date')).toHaveValue(today);
    await expect(hint).toHaveText(`Runs ${inWords(today)} to ${inWords(plusDays(today, 6))}.`);
    await page.locator('#fw-blurb').fill('Rum, pineapple and coconut.');
    await add.click();
    await expect(live.locator('.fw-row')).toHaveCount(1);
    await expect(live.locator('.fw-row')).toContainText('Painkiller');
    await expect(live.locator('.fw-row')).toContainText('Rum, pineapple and coconut.');
    await expect(live.locator('.fw-row__dates')).toHaveText(`${inShort(today)} - ${inShort(plusDays(today, 6))}`);
  });

  await test.step('the next drink is offered the day after', async () => {
    await pick(page, 'final', 'Final Ward');
    await expect(page.locator('#fw-date')).toHaveValue(plusDays(today, 7));
    await add.click();
    await expect(next.locator('.fw-row')).toHaveCount(1);
    await expect(next.locator('.fw-row')).toContainText('Final Ward');
    await expect(live.locator('.fw-row')).toContainText('Painkiller');
  });

  await test.step('a taken day is flagged while typing and refused, and the form keeps the drink', async () => {
    await pick(page, 'london', 'London Fog');
    await page.locator('#fw-date').fill(plusDays(today, 7));
    await expect(hint).toHaveText('Final Ward already starts that day.');
    await add.click();
    await expect(error).toHaveText('Another drink already starts that day');
    await expect(page.locator('.fw-chosen')).toContainText('London Fog');
    await expect(page.locator('#fw-date')).toHaveValue(plusDays(today, 7));
    await expect(next.locator('.fw-row')).toHaveCount(1);
  });

  await test.step('a day in the middle of a week cuts the running drink short', async () => {
    await page.locator('#fw-date').fill(plusDays(today, 3));
    await expect(hint).toHaveText(`Runs ${inWords(plusDays(today, 3))} to ${inWords(plusDays(today, 6))}. Final Ward takes over after that. It cuts Painkiller short.`);
    await add.click();
    await expect(live.locator('.fw-row__dates')).toHaveText(`${inShort(today)} - ${inShort(plusDays(today, 2))}`);
    await expect(next.locator('.pm-drink__name')).toHaveText(['London Fog', 'Final Ward']);
    await expect(next.locator('.fw-row__dates')).toHaveText([
      `${inShort(plusDays(today, 3))} - ${inShort(plusDays(today, 6))}`, `${inShort(plusDays(today, 7))} - ${inShort(plusDays(today, 13))}`,
    ]);
  });
});

test('the owner edits a queued drink, and is asked before an unsaved one is dropped', async ({ stack, open }) => {
  await queue(stack, 'painkiller');
  const ward = await queue(stack, 'final-ward', 'Old words.');
  const page = await open('/featured/', { as: 'owner' });
  const next = group(page, 'Up next');
  const dialog = page.getByRole('dialog', { name: 'Drop your changes?' });
  const edit = page.getByRole('button', { name: 'Edit Final Ward' });
  await expect(next.locator('.fw-row')).toContainText('Old words.');

  await pick(page, 'london', 'London Fog');
  await test.step('keep editing: the unsaved drink is still in the form', async () => {
    await edit.click();
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Queue a drink' })).toBeVisible();
    await expect(page.locator('.fw-chosen')).toContainText('London Fog');
  });

  await test.step('drop them: the form holds the queued drink', async () => {
    await edit.click();
    await dialog.getByRole('button', { name: 'Drop them' }).click();
    await expect(page.getByRole('heading', { name: 'Edit Final Ward' })).toBeVisible();
    await expect(page.locator('.fw-chosen')).toContainText('Final Ward');
    await expect(page.locator('#fw-blurb')).toHaveValue('Old words.');
    await expect(page.locator('#fw-date')).toHaveValue(ward.starts_on);
  });

  await test.step('save changes the words and nothing else', async () => {
    await page.locator('#fw-blurb').fill('Rye, sharp and herbal.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Queue a drink' })).toBeVisible();
    await expect(next.locator('.fw-row')).toHaveCount(1);
    await expect(next.locator('.fw-row')).toContainText('Rye, sharp and herbal.');
    await expect(next.locator('.fw-row')).not.toContainText('Old words.');
    const { entries } = await schedule(stack);
    expect(entries.map(e => [e.name, e.starts_on])).toEqual([['Painkiller', plusDays(ward.starts_on, -7)], ['Final Ward', ward.starts_on]]);
  });
});

test('a guest sees the drink of the week on the home page and adds it to their round', async ({ stack, open }) => {
  await openBar(stack);
  await queue(stack, 'painkiller', 'Rum under a snowdrift of nutmeg. <b>It tastes like a day off.</b>');
  await queue(stack, 'final-ward', 'Not yet.');

  await test.step('signed in as a guest', async () => {
    const home = await open('/', { as: 'customer' });
    await expect(spot(home).getByRole('heading')).toHaveText('Painkiller');
    await expect(spot(home)).toContainText('Drink of the week');
    // What the owner typed is shown as it is, never as HTML.
    await expect(spot(home).locator('.featured__blurb')).toHaveText('Rum under a snowdrift of nutmeg. <b>It tastes like a day off.</b>');
    await expect(spot(home).locator('.featured__blurb b')).toHaveCount(0);
    await expect(spot(home).getByRole('link', { name: 'See the drink: Painkiller' })).toHaveAttribute('href', '/cocktail/?s=painkiller');
    // The order button comes in once the menu and the bar's state are known, and the section is drawn again with it.
    const add = spot(home).getByRole('button', { name: 'Add a Painkiller to your round' });
    await expect(add).toBeVisible();
    const photo = spot(home).locator('.featured__media img').last();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((i: HTMLImageElement) => /\/photos\//.test(i.currentSrc) && i.naturalWidth > 0), 'the photo of the drink loads').toBe(true);

    await add.click();
    await expect(home.locator('[data-cart-count]').first()).toHaveText('1');
    await home.locator('[data-open-cart]:visible').first().click();
    await expect(home.locator('.cart-item')).toHaveCount(1);
    await expect(home.locator('.cart-item')).toContainText('Painkiller');
  });

  await test.step('signed out: the drink is shown, without an order button', async () => {
    const visitor = await open('/');
    await expect(spot(visitor).getByRole('heading')).toHaveText('Painkiller');
    // The button waits for the menu and the bar's state, so look for it only after both are in.
    await expect(visitor.locator('[data-menu-preview] .card')).toHaveCount(4);
    await expect(visitor.locator('[data-live-text]')).toHaveText('The bar is open - ordering is live');
    await expect(spot(visitor).getByRole('link', { name: 'See the drink: Painkiller' })).toBeVisible();
    await expect(spot(visitor).getByRole('button')).toHaveCount(0);
  });

  await test.step('guests are never sent the amounts, friends are', async () => {
    for (const as of ['customer', undefined] as const) {
      const { text } = await stack.api('/featured', { as });
      expect(text).toContain('Painkiller');
      expect(text).not.toMatch(/"(amount|amount_max|units|instructions|garnish|method|glass|abv)"/);
    }
    expect((await stack.api('/featured', { as: 'friend' })).text).toMatch(/"amount":\d/);
  });
});

test('the home page has no drink of the week before one is queued, or after it is removed', async ({ stack, open }) => {
  const home = await open('/');
  await reloadHome(home);
  await expect(spot(home)).toBeHidden();
  await expect(spot(home)).toBeEmpty();

  await queue(stack, 'painkiller');
  await reloadHome(home);
  await expect(spot(home).getByRole('heading')).toHaveText('Painkiller');
  // No words from the owner: the drink's own description is used.
  await expect(spot(home).locator('.featured__blurb')).toHaveText(stack.ba.cocktail('painkiller').description!);

  const owner = await open('/featured/', { as: 'owner' });
  const dialog = owner.getByRole('dialog', { name: 'Remove Painkiller?' });
  await owner.getByRole('button', { name: 'Remove Painkiller' }).click();
  await expect(dialog).toContainText('It comes off the home page now.');
  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(owner.locator('.fw-row')).toHaveCount(0);
  await expect(group(owner, 'On the home page')).toContainText('Nothing right now, so the spot is hidden.');

  await reloadHome(home);
  await expect(spot(home)).toBeHidden();
  await expect(spot(home)).toBeEmpty();
});

test('only the owner can see or change the queue', async ({ stack, open }) => {
  const live = await queue(stack, 'painkiller');
  const friend = await open('/featured/', { as: 'friend' });
  await expect(friend.getByText('Owner only')).toBeVisible();
  await expect(friend.locator('.fw-row, .fw-form')).toHaveCount(0);

  for (const [as, status] of [['friend', 403], ['staff', 403], ['customer', 403], [undefined, 401]] as const) {
    const who = as ?? 'signed out';
    expect((await stack.api('/featured/schedule', { as })).status, `${who} reads the queue`).toBe(status);
    expect((await stack.api('/featured', { method: 'POST', as, body: { slug: 'final-ward', starts_on: plusDays(live.starts_on, 7), blurb: null } })).status, `${who} queues a drink`).toBe(status);
    expect((await stack.api(`/featured/${live.id}`, { method: 'PATCH', as, body: { blurb: 'Mine now' } })).status, `${who} edits a drink`).toBe(status);
    expect((await stack.api(`/featured/${live.id}`, { method: 'DELETE', as })).status, `${who} removes a drink`).toBe(status);
  }
  expect((await schedule(stack)).entries).toMatchObject([{ name: 'Painkiller', blurb: null }]);
});

test.describe('awkward drink names', () => {
  test.use({ stackOptions: { ba: { nasty: true } } });

  test('the home page and the owner page fit on a phone, even with a very long drink name', async ({ stack, open }) => {
    await openBar(stack);
    const { name } = stack.ba.cocktail('very-long');
    expect(name.length).toBeGreaterThan(80);
    await queue(stack, 'very-long', `Listen along: ${LINK}`);

    const home = await open('/', { as: 'customer', device: 'phone' });
    await expect(spot(home).getByRole('heading')).toHaveText(name);
    await expect(spot(home).locator('.featured__blurb')).toContainText(LINK);
    await expect(spot(home).getByRole('button')).toBeVisible();
    await expectNoSidewaysScroll(home, 'the home page on a phone');

    // The owner page gets plain words: a link there is the next test.
    const { entries } = await schedule(stack);
    await stack.api(`/featured/${entries[0]!.id}`, { method: 'PATCH', as: 'owner', body: { blurb: 'Rum, pineapple and coconut under a snowdrift of nutmeg.' } });
    await queue(stack, 'xss-test');
    const owner = await open('/featured/', { as: 'owner', device: 'phone' });
    await expect(owner.locator('.fw-row')).toHaveCount(2);
    await expect(group(owner, 'On the home page')).toContainText(name);
    // The other awkward name is HTML. It stays text.
    await expect(group(owner, 'Up next').locator('.fw-row')).toContainText('<img src=x onerror=alert(1)> "Quote" & Co');
    await expect(owner.locator('img[onerror]')).toHaveCount(0);
    await expectNoSidewaysScroll(owner, 'the owner page on a phone');

    const results = owner.locator('.fw-results').getByRole('button');
    await owner.locator('#fw-q').fill('a');
    await expect(results.nth(3)).toBeVisible();
    await expectNoSidewaysScroll(owner, 'the owner page on a phone, with search results');
    await results.first().tap();
    await expect(owner.locator('.fw-chosen')).toBeVisible();
    await expectNoSidewaysScroll(owner, 'the owner page on a phone, with a drink picked');
  });
});

test('the owner page fits on a phone when the owner\'s words hold a link', async ({ stack, open }) => {
  // BUG in the site: .pm-pick__ing (src/styles/party.css) doesn't break long words, and nothing around it may shrink
  // (.fw-group in src/styles/featured.css), so any word over about 28 letters makes the page wider than the phone.
  // The home page does break them. Remove test.fail() when it is fixed.
  await queue(stack, 'painkiller', `Listen along: ${LINK}`);
  const owner = await open('/featured/', { as: 'owner', device: 'phone' });
  await expect(owner.locator('.fw-row')).toContainText(LINK);
  test.fail();
  await expectNoSidewaysScroll(owner, 'the owner page on a phone');
});
