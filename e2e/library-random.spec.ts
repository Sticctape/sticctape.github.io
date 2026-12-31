// "Random" in the library: a real shuffle that holds while somebody pages through it, and a new one when they ask again.
import { expect, expectNoSidewaysScroll, PASSWORDS, test, type Page, type Stack } from './support/test.ts';

const results = (page: Page) => page.locator('[data-results]');
const sort = (page: Page) => page.getByRole('combobox', { name: 'Sort' });
const pageLabel = (page: Page) => page.locator('[data-page-label]');
const again = (page: Page) => page.getByRole('button', { name: 'Shuffle again' });
const next = (page: Page) => page.getByRole('button', { name: 'Next' });

/** The drinks on screen, once they are loaded. */
async function names(page: Page): Promise<string[]> {
  await expect(results(page)).toHaveAttribute('aria-busy', 'false');
  return results(page).locator('.card').getByRole('heading').allInnerTexts();
}
/** Enough drinks for three pages. */
function fill(stack: Stack): string[] {
  const like = stack.ba.cocktail('final-ward');
  for (let i = 1; stack.ba.cocktails.length < 60; i++) stack.ba.cocktails.push({ ...like, id: 2000 + i, slug: `extra-${i}`, name: `Extra ${i}` });
  return stack.ba.cocktails.map(c => c.name);
}

test('a guest shuffles the library and pages through all of it', async ({ stack, open }) => {
  const all = fill(stack);
  const phone = await open('/cocktails/', { as: 'customer', device: 'phone' });
  const sorted = await names(phone);
  await expect(again(phone)).toBeHidden();
  await sort(phone).selectOption('Random');
  await expect(phone).toHaveURL(/\/cocktails\/\?sort=random$/);
  const first = await names(phone);
  expect(first).toHaveLength(24);
  expect(first).not.toEqual(sorted);
  await expectNoSidewaysScroll(phone, 'random');

  const seen = [...first];
  let second: string[] = [];
  await test.step('every drink comes up once', async () => {
    for (let n = 2; n <= 3; n++) {
      await next(phone).tap();
      await expect(pageLabel(phone)).toHaveText(`Page ${n} of 3`);
      const here = await names(phone);
      if (n === 2) second = here;
      seen.push(...here);
    }
    await expect(next(phone)).toBeDisabled();
    expect([...seen].sort()).toEqual([...all].sort());
  });

  await test.step('back from a drink is the same page of the same shuffle', async () => {
    await phone.getByRole('button', { name: 'Previous' }).tap();
    expect(await names(phone)).toEqual(second);
    await results(phone).getByRole('link', { name: second[5]!, exact: true }).first().tap();
    await expect(phone.getByRole('heading', { level: 1 })).toHaveText(second[5]!);
    await phone.goBack();
    await expect(pageLabel(phone)).toHaveText('Page 2 of 3');
    expect(await names(phone)).toEqual(second);
    await expect(sort(phone)).toHaveValue('random');
  });

  await test.step('a reload is a new shuffle, from its first page', async () => {
    await phone.reload();
    await expect(pageLabel(phone)).toHaveText('Page 1 of 3');
    await expect(phone).toHaveURL(/\/cocktails\/\?sort=random$/);
    expect(await names(phone)).not.toEqual(first);
  });

  await test.step('"Shuffle again" is one too, also from a later page', async () => {
    const before = await names(phone);
    await next(phone).tap();
    await expect(pageLabel(phone)).toHaveText('Page 2 of 3');
    await again(phone).tap();
    await expect(pageLabel(phone)).toHaveText('Page 1 of 3');
    await expect(phone).toHaveURL(/\/cocktails\/\?sort=random$/);
    const after = await names(phone);
    expect(after).toHaveLength(24);
    expect(after).not.toEqual(before);
    await expect(again(phone)).toBeVisible();
  });

  await test.step('and so is going to another order and back', async () => {
    const before = await names(phone);
    await sort(phone).selectOption('Name A to Z');
    await expect(phone).toHaveURL(/\/cocktails\/$/);
    expect(await names(phone)).toEqual(sorted);
    await expect(again(phone)).toBeHidden();
    await sort(phone).selectOption('Random');
    await expect(phone).toHaveURL(/sort=random$/);
    expect(await names(phone)).not.toEqual(before);
  });
});

test('search and "In stock only" leave the shuffle in its order', async ({ stack, open }) => {
  const extra = fill(stack).filter(n => n.startsWith('Extra')).length;
  stack.ba.cocktail('extra-7').makeable = false;
  const page = await open('/cocktails/?sort=random', { as: 'friend' });
  const search = page.getByRole('searchbox', { name: 'Search cocktails by name' });
  await search.fill('extra');
  await expect(page.locator('[data-results-meta]')).toHaveText(`${extra} cocktails found`);
  const extras = await names(page);
  await next(page).click();
  await expect(pageLabel(page)).toHaveText('Page 2 of 2');
  extras.push(...await names(page));
  expect(new Set(extras).size).toBe(extra);

  await page.getByRole('checkbox', { name: 'In stock only' }).check();
  await expect(page.locator('[data-results-meta]')).toHaveText(`${extra - 1} cocktails found`);
  expect(await names(page)).toEqual(extras.filter(n => n !== 'Extra 7').slice(0, 24));

  await search.fill('no such drink');
  await expect(page.getByText('No cocktails match')).toBeVisible();
  await expect(again(page)).toBeHidden();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('[data-results-meta]')).toHaveText('60 cocktails');
  await expect(sort(page)).toHaveValue('random');
  const some = (await names(page)).filter(n => n.startsWith('Extra'));
  expect(some, 'still the same shuffle').toEqual(extras.slice(0, some.length));
});

test('a link to a shuffled library is a new shuffle, and a visitor still gets the four', async ({ stack, open }) => {
  fill(stack);
  const [a, b] = [await open('/cocktails/?sort=random&page=2', { as: 'friend' }), await open('/cocktails/?sort=random&page=2', { as: 'friend' })];
  await expect(pageLabel(a)).toHaveText('Page 1 of 3');
  expect(await names(a)).not.toEqual(await names(b));

  const visitor = await open('/cocktails/?sort=random');
  const four = await names(visitor);
  expect(four).toHaveLength(4);
  await expect(visitor.locator('[data-filters]')).toBeHidden();
  await expect(again(visitor)).toBeHidden();
  await visitor.reload();
  expect(await names(visitor)).toEqual(four);
  await visitor.locator('[data-locked]').getByRole('button', { name: 'Sign in' }).click();
  await visitor.locator('#signin-password').fill(PASSWORDS.customer);
  await visitor.keyboard.press('Enter');
  await expect(visitor.locator('[data-results-meta]')).toHaveText('60 cocktails');
  await expect(sort(visitor)).toHaveValue('random');
});
