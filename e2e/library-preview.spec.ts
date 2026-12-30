// The library for somebody who isn't signed in: four drinks, no search, and the way in. The rest never leaves the API.
import { openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, PASSWORDS, test, type Page, type Stack } from './support/test.ts';

interface Library { data: { slug: string }[]; meta: { total: number; preview?: boolean } }
const cards = (page: Page) => page.locator('[data-results] .card');
const filters = (page: Page) => page.locator('[data-filters]');
const locked = (page: Page) => page.locator('[data-locked]');
const count = (page: Page) => page.locator('[data-results-meta]');
const total = async (stack: Stack) => (await stack.api<Library>('/cocktails', { as: 'friend' })).body.meta.total;

async function expectFour(page: Page, all: number) {
  await expect(count(page)).toHaveText(`4 of ${all} cocktails, a new pick every day`);
  await expect(cards(page)).toHaveCount(4);
  await expect(filters(page)).toBeHidden();
  await expect(page.locator('[data-pager]')).toBeHidden();
  await expect(locked(page).getByRole('heading', { name: 'More drinks behind the bar' })).toBeVisible();
  await expect(locked(page)).toContainText(`Sign in to see the other ${all - 4}.`);
}
async function expectAll(page: Page, all: number) {
  await expect(count(page)).toHaveText(`${all} cocktails`);
  await expect(cards(page)).toHaveCount(Math.min(24, all));
  await expect(filters(page)).toBeVisible();
  await expect(locked(page)).toBeHidden();
}

test('a visitor sees four drinks, and signing in opens the rest on the spot', async ({ stack, open }) => {
  const all = await total(stack);
  const phone = await open('/', { device: 'phone' });
  await test.step('four, however the page is opened', async () => {
    for (const path of ['/cocktails/', '/cocktails/?page=2', '/cocktails/?in_stock=1&sort=-abv', '/cocktails/?q=painkiller']) {
      await phone.goto(path);
      await expectFour(phone, all);
      await expectNoSidewaysScroll(phone, path);
    }
  });

  await test.step('the ones that fade out are only a picture', async () => {
    const ghosts = locked(phone).locator('[data-locked-cards]');
    await expect(ghosts).toHaveText('');
    await expect(ghosts.locator('a, button')).toHaveCount(0);
  });

  await test.step('one of the four opens like any drink', async () => {
    const name = await cards(phone).first().getByRole('heading').innerText();
    await cards(phone).first().getByRole('link', { name }).tap();
    await expect(phone.getByRole('heading', { level: 1 })).toHaveText(name);
    await phone.goBack();
    await expectFour(phone, all);
  });

  await test.step('signing in there gives what the address asked for, then everything', async () => {
    await locked(phone).getByRole('button', { name: 'Sign in' }).tap();
    await phone.locator('#signin-password').fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await expect(count(phone)).toHaveText('1 cocktail found');
    await expect(cards(phone).getByRole('heading')).toHaveText('Painkiller');
    await expect(filters(phone).getByRole('searchbox', { name: 'Search cocktails by name' })).toHaveValue('painkiller');
    await expect(filters(phone), 'the search is in sight, not somewhere above').toBeInViewport({ ratio: 1 });
    await expect(filters(phone)).toBeFocused();
    await phone.goto('/cocktails/');
    await expectAll(phone, all);
  });
});

test('everybody with a login has the whole library, until they sign out', async ({ stack, open }) => {
  await openBar(stack);
  const all = await total(stack);
  for (const as of ['customer', 'friend', 'staff', 'owner'] as const) {
    await test.step(as, async () => expectAll(await open('/cocktails/', { as }), all));
  }
  const page = await open('/cocktails/', { as: 'friend' });
  await expectAll(page, all);
  await page.locator('[data-account]').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expectFour(page, all);
  await expectNoSidewaysScroll(page, 'four drinks on a computer');
});

test('a login that has ended says so, and leaves the four behind it', async ({ stack, open }) => {
  const all = await total(stack);
  const page = await open('/about/');
  await page.evaluate(() => localStorage.setItem('streeters.session.v1', JSON.stringify({ role: 'customer', token: 'no-longer-valid', exp: null })));
  await page.goto('/cocktails/?q=painkiller');
  await expect(page.locator('#signin-password')).toBeVisible();
  await expectFour(page, all);
  await page.locator('#signin-password').fill(PASSWORDS.customer);
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('1 cocktail found');
});

test('with an API from before this, a visitor has the whole library and can type in the search box', async ({ stack, open }) => {
  const all = await total(stack);
  const as = await stack.login('customer');
  const page = await open('/about/');
  // What that API said to a visitor is what a guest gets today.
  await page.route(/\/api\/v2\/cocktails\?/, async route => {
    const answer = await route.fetch({ headers: { ...route.request().headers(), authorization: `Bearer ${as}` } });
    await new Promise(done => setTimeout(done, 200));
    await route.fulfill({ response: answer });
  });
  await page.goto('/cocktails/');
  await expectAll(page, all);
  await filters(page).getByRole('searchbox', { name: 'Search cocktails by name' }).pressSequentially('painkiller', { delay: 120 });
  await expect(page).toHaveURL(/q=painkiller$/);
  await expect(count(page)).toHaveText('1 cocktail found');
});

test('the API keeps the rest to itself', async ({ stack }) => {
  const four = (await stack.api<Library>('/cocktails')).body;
  expect(four.data).toHaveLength(4);
  expect(four.meta.preview).toBe(true);
  for (const query of ['page=2', 'q=painkiller', 'ingredient=gin', 'sort=-name', 'in_stock=true', 'glass=1', 'method=1', 'per_page=100']) {
    const { body } = await stack.api<Library>(`/cocktails?${query}`);
    expect(body.data.map(c => c.slug), query).toEqual(four.data.map(c => c.slug));
  }
  // Bar Assistant's numbers are easy to count through, so only the name in a link opens a drink for a visitor.
  const menu = await stack.api<{ categories: { items: { id: number; slug: string }[] }[] }>('/menu');
  const { id, slug } = menu.body.categories[0]!.items[0]!;
  expect((await stack.api(`/cocktails/${id}`, { as: 'customer' })).body, 'the number is right').toMatchObject({ slug });
  expect((await stack.api(`/cocktails/${id}`)).status).toBe(404);
  expect((await stack.api(`/cocktails/${slug}`)).status, 'a shared link').toBe(200);
});
