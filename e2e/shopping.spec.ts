// The owner's shopping list (/shopping/), made for a phone in a store aisle: bottles that run low land on it by
// themselves, groceries go on by hand, and "Got it" puts the bottle on the shelf.
import { addBottle, bottles, type Bottle } from './support/bar.ts';
import { sleep } from './support/fakes/server.ts';
import { PASSWORDS, expect, expectNoSidewaysScroll, test, type Page, type Role, type Stack } from './support/test.ts';

interface ShoppingList { lines: { id: string; label: string; qty: number; note: string | null }[]; bought: { label: string; qty: number }[] }
interface Shown extends Bottle { target: number | null; listed: boolean; kind: string; ingredient: { id: number; name: string; in_stock: boolean | null } | null }

const RYE = { brand: 'Millstone', name: 'Straight Rye', kind: 'rye' };
const GIN = { brand: 'Juniper Lane', name: 'London Dry', kind: 'gin', size_ml: 1000 };
const ODD = { brand: '<b>Odd</b>', name: 'Mystery "Quoted" & Co', kind: 'bitters', size_ml: 200 };
const AMARO = { brand: 'Campari', name: 'Campari', kind: 'amaro' };

const row = (page: Page, text: string) => page.locator('.sl-row', { hasText: text });
/** The line's big button: "Got it", or "Got 2". Not the name, which opens the edit form. */
const got = (page: Page, text: string) => row(page, text).locator('.sl-got');
const openLine = (page: Page, label: string) => row(page, label).getByRole('button', { name: label, exact: true }).tap();
const section = (page: Page, title: string) => page.locator('[data-sl-lines] section', { has: page.getByRole('heading', { name: title, exact: true }) });
/** What the page tells a screen reader once a change is saved and the page has settled. */
const said = (page: Page) => page.locator('[data-sl-live]');
const toast = (page: Page, text: string | RegExp) => page.locator('.toast', { hasText: text });

const bottle = async (stack: Stack, id: string) => (await bottles(stack)).find(b => b.id === id) as Shown;
const list = async (stack: Stack) => (await stack.api<ShoppingList>('/shopping', { as: 'owner' })).body;
const setLevel = async (stack: Stack, id: string, level: number) => {
  const r = await stack.api(`/bottles/${id}/level`, { method: 'POST', as: 'owner', body: { level } });
  expect(r.status, r.text).toBe(200);
};
const addLine = async (stack: Stack, line: { label: string; qty?: number; note?: string }) => {
  const r = await stack.api('/shopping', { method: 'POST', as: 'owner', body: line });
  expect(r.status, r.text).toBe(201);
};
/** The phone comes back out of the pocket: the page looks for news. */
const comeBack = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

test('the owner says how many of each bottle to keep, and the ones that run low land on the list', async ({ stack, open }) => {
  const rye = await addBottle(stack, RYE);
  const gin = await addBottle(stack, GIN);
  const odd = await addBottle(stack, ODD);
  await addBottle(stack, AMARO);
  const phone = await open('/shopping/', { device: 'phone' });
  const main = phone.locator('main');

  await test.step('signed out it only asks for the owner password', async () => {
    await expect(main).toContainText('Owner only');
    await expect(phone.locator('#sl-label')).toBeHidden();
    await main.getByRole('button', { name: 'Sign in' }).tap();
    await phone.locator('#signin-password').fill(PASSWORDS.owner);
    await phone.keyboard.press('Enter');
    await expect(main).toContainText('Nothing to buy yet');
  });

  await test.step('one tap keeps one of every bottle', async () => {
    await phone.getByRole('button', { name: 'Set what to keep' }).tap();
    await expect(phone.locator('[data-sl-watched]')).toHaveText('0 of 4 bottles watched');
    await phone.getByRole('button', { name: 'Keep 1 of the other 4' }).tap();
    await expect(phone.locator('[data-sl-watched]')).toHaveText('4 of 4 bottles watched');
    // All four are full, so there is still nothing to buy.
    await expect(main).toContainText('Everything is at or above what you want to keep on hand');
    await expect.poll(async () => (await bottles(stack)).map(b => b.target)).toEqual([1, 1, 1, 1]);
  });

  await test.step('two quick taps on + count as two, and the short bottle is on the list', async () => {
    // Slow answers, so the second tap really comes before the first one is saved.
    await phone.route('**/shopping/targets', async r => { await sleep(300); await r.continue(); });
    const more = phone.getByRole('button', { name: 'Keep more Millstone Straight Rye' });
    await more.tap();
    await more.tap();
    await expect(phone.getByRole('group', { name: 'Millstone Straight Rye' }).locator('b')).toHaveText('3');
    await expect.poll(async () => (await bottle(stack, rye.id)).target).toBe(3);
    await expect(row(phone, 'Millstone')).toContainText('1 left, keeping 3 · 750 ml');
    await expect(got(phone, 'Millstone')).toHaveText('Got 2');
    await expect(more, 'the redraw keeps the focus on the button').toBeFocused();
    await phone.unroute('**/shopping/targets');
  });

  await test.step('a name with markup in it is shown as text', async () => {
    await expect(phone.locator('.sl-target', { hasText: 'Mystery' })).toContainText('<b>Odd</b> Mystery "Quoted" & Co');
    await expect(main.locator('b', { hasText: 'Odd' })).toHaveCount(0);
  });

  await test.step('down to nothing means: stop watching it', async () => {
    await phone.getByRole('button', { name: 'Keep fewer <b>Odd</b>' }).tap();
    await expect(said(phone)).toHaveText('Not watching <b>Odd</b> Mystery "Quoted" & Co');
    await expect(phone.locator('[data-sl-watched]')).toHaveText('3 of 4 bottles watched');
    expect((await bottle(stack, odd.id)).target).toBeNull();
  });

  await test.step('a bottle that ran low at the bar is there when the phone comes out again', async () => {
    await expect(row(phone, 'Juniper')).toHaveCount(0);
    await setLevel(stack, gin.id, 2);
    expect((await list(stack)).lines.map(l => l.label), 'half a bottle still counts as one').toEqual(['Millstone Straight Rye']);
    await setLevel(stack, gin.id, 1);
    await comeBack(phone);
    await expect(row(phone, 'Juniper')).toContainText('Nearly empty, keeping 1 · 1 L');
    await setLevel(stack, gin.id, 0);
    await comeBack(phone);
    await expect(row(phone, 'Juniper')).toContainText('None left, keeping 1');
    await expect(phone.locator('.sl-row')).toHaveCount(2);
  });

  await test.step('the bottle\'s own form has the same number', async () => {
    const form = await open(`/bottles/#${gin.id}`, { sameVisitorAs: phone });
    const keep = form.getByLabel('Keep on hand');
    await expect(keep).toHaveValue('1');
    await keep.fill('30');
    await form.getByRole('button', { name: 'Save' }).tap();
    await expect(form.locator('.pm-edit .form-error')).toHaveText('Keep on hand is a whole number up to 24.');
    await keep.fill('2');
    await form.getByRole('button', { name: 'Save' }).tap();
    await expect(form.locator('.bt-row', { hasText: 'Juniper' })).toContainText('keep 2');
    expect((await bottle(stack, gin.id)).target).toBe(2);
    await comeBack(phone);
    await expect(got(phone, 'Juniper')).toHaveText('Got 2');
  });
});

test('groceries go on by hand, sorted by where they are in the store, and typing is never lost', async ({ stack, open }) => {
  const phone = await open('/shopping/', { as: 'owner', device: 'phone' });
  const add = async (label: string) => {
    await phone.locator('#sl-label').fill(label);
    await phone.keyboard.press('Enter');
  };

  await test.step('add limes, a syrup and a bottle', async () => {
    await phone.locator('#sl-label').fill('Limes');
    await phone.locator('#sl-qty').fill('12');
    await phone.getByRole('button', { name: 'Add', exact: true }).tap();
    await expect(got(phone, 'Limes')).toHaveText('Got 12');
    await expect(phone.locator('#sl-label'), 'ready for the next thing').toHaveValue('');
    await expect(phone.locator('#sl-qty')).toHaveValue('1');
    await add('<img src=x onerror=alert(1)> syrup');
    await expect(got(phone, 'onerror')).toHaveText('Got it');
    await add('Suze liqueur');
    await expect(row(phone, 'Suze')).toBeVisible();
    await expect(phone.locator('[data-sl-lines] h2')).toHaveText(['Liqueurs and amari', 'Fresh', 'Mixers and pantry']);
    await expect(section(phone, 'Fresh').locator('.sl-row')).toHaveText(/Limes/);
    await expect(section(phone, 'Liqueurs and amari').locator('.sl-row')).toHaveText(/Suze liqueur/);
  });

  await test.step('a label with markup in it is shown as text', async () => {
    await expect(row(phone, 'onerror').locator('.sl-row__name')).toHaveText('<img src=x onerror=alert(1)> syrup');
    await expect(phone.locator('.sl-row img')).toHaveCount(0);
  });

  await test.step('the same thing twice stays one line', async () => {
    await add('limes');
    await expect(toast(phone, 'limes is already on the list')).toBeVisible();
    await expect(row(phone, 'Limes')).toHaveCount(1);
    expect((await list(stack)).lines.map(l => [l.label, l.qty])).toEqual([['Suze liqueur', 1], ['Limes', 12], ['<img src=x onerror=alert(1)> syrup', 1]]);
  });

  await test.step('a half typed note survives crossing off another line', async () => {
    await openLine(phone, 'Limes');
    await phone.locator('#sl-e-note').fill('firm ones');
    await got(phone, 'onerror').tap();
    await expect(row(phone, 'onerror')).toHaveCount(0);
    await expect(phone.locator('#sl-e-note')).toHaveValue('firm ones');
  });

  await test.step('a wrong number is explained, a good one is saved with the note', async () => {
    await phone.locator('#sl-e-qty').fill('0');
    await phone.getByRole('button', { name: 'Save' }).tap();
    await expect(phone.locator('.sl-edit .form-error')).toHaveText('How many is a number from 1 to 24.');
    await phone.locator('#sl-e-qty').fill('8');
    await phone.getByRole('button', { name: 'Save' }).tap();
    await expect(phone.locator('.sl-edit')).toHaveCount(0);
    await expect(got(phone, 'Limes')).toHaveText('Got 8');
    await expect(row(phone, 'Limes')).toContainText('firm ones');
    expect((await list(stack)).lines.find(l => l.label === 'Limes')).toMatchObject({ qty: 8, note: 'firm ones' });
  });

  await test.step('a line someone else already took off goes away with a word about it', async () => {
    const limes = (await list(stack)).lines.find(l => l.label === 'Limes')!;
    await stack.api(`/shopping/${limes.id}`, { method: 'DELETE', as: 'owner' });
    await got(phone, 'Limes').tap();
    await expect(toast(phone, 'That is no longer on the list')).toBeVisible();
    await expect(row(phone, 'Limes')).toHaveCount(0);
    await expect(row(phone, 'Suze'), 'the rest of the list is still there').toBeVisible();
    expect((await list(stack)).bought.map(b => b.label), 'and it does not count as bought').toEqual(['<img src=x onerror=alert(1)> syrup']);
  });
});

test('Got it puts the bottle on the shelf, once, even when the store has bad signal, and Undo takes it back', async ({ stack, open }) => {
  const rye = await addBottle(stack, { ...RYE, target: 3 });
  const gin = await addBottle(stack, { ...GIN, level: 0, target: 1 });
  await addLine(stack, { label: 'Suze liqueur' });
  const phone = await open('/shopping/', { as: 'owner', device: 'phone' });
  const stock = async (id: string) => { const b = await bottle(stack, id); return { open: b.level_ml, spares: b.spares }; };

  /** The next purchase arrives, but the phone never hears about it. */
  const loseAnswer = () => phone.route('**/shopping/bought', async r => { await r.fetch(); await r.abort(); }, { times: 1 });

  await test.step('the answer gets lost and the signal stays away: tapping again does not buy a second one', async () => {
    await loseAnswer();
    await phone.route('**/api/v2/shopping', r => r.abort(), { times: 1 }); // the page looks what the bar has, and can't
    const onlyOne = async () => { await openLine(phone, 'Millstone Straight Rye'); await phone.getByRole('button', { name: 'Only got 1' }).tap(); };
    await onlyOne();
    await expect(toast(phone, 'We could not reach the bar')).toBeVisible();
    await expect(got(phone, 'Millstone'), 'the line stays until we know').toHaveText('Got 2');
    expect(await stock(rye.id)).toEqual({ open: 750, spares: 1 });
    await onlyOne();
    await expect(got(phone, 'Millstone'), 'one still to get').toHaveText('Got it');
    await expect(row(phone, 'Millstone')).toContainText('2 left, keeping 3');
    expect(await stock(rye.id)).toEqual({ open: 750, spares: 1 });
    await expect(phone.locator('.sl-bought__row')).toHaveCount(1);
    await expect(toast(phone, 'did go through')).toHaveCount(0);
  });

  await test.step('with none left, the new bottle is the open one, and the focus moves to the next line', async () => {
    await got(phone, 'Juniper').tap();
    await expect(row(phone, 'Juniper')).toHaveCount(0);
    expect(await stock(gin.id)).toEqual({ open: 1000, spares: 0 });
    await expect(got(phone, 'Suze')).toBeFocused();
  });

  await test.step('undo empties it again and puts the line back', async () => {
    await phone.getByRole('button', { name: 'Undo Juniper Lane London Dry' }).tap();
    await expect(row(phone, 'Juniper')).toContainText('None left, keeping 1');
    expect(await stock(gin.id)).toEqual({ open: 0, spares: 0 });
    await expect(phone.locator('.sl-bought__row', { hasText: 'Juniper' })).toHaveCount(0);
  });

  await test.step('only the answer gets lost: the page looks again and says that it did go through', async () => {
    await loseAnswer();
    await got(phone, 'Juniper').tap();
    await expect(toast(phone, 'Juniper Lane London Dry did go through')).toBeVisible();
    await expect(row(phone, 'Juniper')).toHaveCount(0);
    await expect(phone.locator('.sl-bought__row', { hasText: 'Juniper' })).toHaveCount(1);
    expect(await stock(gin.id)).toEqual({ open: 1000, spares: 0 });
  });

  await test.step('a bottle the bar never had becomes a new full one that guests do not see yet', async () => {
    await got(phone, 'Suze').tap();
    await expect(phone.locator('.sl-bought__row', { hasText: 'Suze' })).toContainText('Fill in the brand and size');
    const suze = (await bottles(stack)).find(b => b.name === 'Suze liqueur') as Shown;
    expect(suze).toMatchObject({ kind: 'liqueur', level_ml: 750, spares: 0, listed: false });
    await expect(phone.getByRole('link', { name: 'Fill in the brand and size' })).toHaveAttribute('href', `/bottles/#${suze.id}`);
    const shelf = await stack.api<{ bottles: { name: string }[] }>('/shelf', { as: 'customer' });
    const names = shelf.body.bottles.map(b => b.name);
    expect(names).toEqual(expect.arrayContaining(['London Dry', 'Straight Rye']));
    expect(names.filter(n => /suze/i.test(n))).toEqual([]);
  });

  await test.step('not this week: a low bottle is left alone, also after a reload', async () => {
    await openLine(phone, 'Millstone Straight Rye');
    await phone.getByRole('button', { name: 'Not this week' }).tap();
    await expect(toast(phone, 'Millstone Straight Rye is off the list for a week')).toBeVisible();
    await expect(row(phone, 'Millstone')).toHaveCount(0);
    await phone.reload();
    await expect(phone.locator('main')).toContainText('Everything is at or above what you want to keep on hand');
    expect((await bottle(stack, rye.id)).target, 'it is still being watched').toBe(3);
  });
});

test('a suggestion from Best next bottle goes on the list, then on the shelf and in stock in Bar Assistant', async ({ stack, open }) => {
  stack.ba.setStock(['Sweet Vermouth', 'Green Chartreuse', 'Lillet Blanc', 'Peach Bitters', 'Coconut Cream', 'Italicus', 'Velvet Falernum'], false);
  const phone = await open('/next-bottle/', { as: 'owner', device: 'phone' });
  const best = phone.locator('.nb-row').first();
  const isListed = best.getByRole('link', { name: 'Green Chartreuse is on the shopping list' });

  await test.step('add the best bottle to the list', async () => {
    await expect(best.locator('.nb-row__title')).toHaveText('Green Chartreuse');
    await best.getByRole('button', { name: 'Add Green Chartreuse to the shopping list' }).tap();
    await expect(isListed).toBeFocused();
    await phone.reload();
    await expect(isListed, 'the page still knows after a reload').toBeVisible();
  });

  await test.step('a pair has its own button for each bottle', async () => {
    await phone.getByRole('tab', { name: 'Best pair' }).tap();
    await expect(best.locator('.nb-row__title')).toHaveText(/Green Chartreuse/);
    const other = (await best.locator('.nb-row__title').innerText()).split(' + ').find(n => n !== 'Green Chartreuse')!;
    const actions = best.locator('.nb-row__actions > *');
    await expect(actions).toHaveCount(4);
    await expect(actions.filter({ hasText: 'Green Chartreuse is on the shopping list' })).toHaveCount(1);
    await expect(actions.filter({ hasText: `Add ${other} to the shopping list` })).toHaveCount(1);
    await expect(actions.filter({ hasText: 'Stop suggesting' })).toHaveCount(2);
  });

  await test.step('the list says why it is there', async () => {
    await isListed.tap();
    await expect(phone).toHaveURL(/\/shopping\/$/);
    await expect(section(phone, 'Liqueurs and amari').locator('.sl-row')).toContainText(['Green Chartreuse']);
    // Final Ward and Woodward Avenue only miss the Chartreuse.
    await expect(row(phone, 'Green Chartreuse').locator('.sl-row__note')).toHaveText('+2 drinks');
  });

  const chartreuse = stack.ba.ingredient('Green Chartreuse');
  const bought = phone.locator('.sl-bought__row', { hasText: 'Green Chartreuse' });
  const made = async () => (await bottles(stack)).find(b => b.name === 'Green Chartreuse');

  await test.step('bought: Bar Assistant has it in stock, and Undo takes that back', async () => {
    await got(phone, 'Green Chartreuse').tap();
    await expect(bought).toContainText('New on the shelf.');
    await expect(bought).not.toContainText('Bar Assistant still has');
    expect((await made())!.ingredient).toMatchObject({ id: chartreuse.id, in_stock: true });
    expect(stack.ba.stockWrites).toMatchObject([{ action: 'store', ingredients: [chartreuse.id] }]);
    await phone.getByRole('button', { name: 'Undo Green Chartreuse' }).tap();
    await expect(row(phone, 'Green Chartreuse')).toBeVisible();
    expect(await made()).toBeUndefined();
    expect(stack.ba.stockWrites.at(-1)).toMatchObject({ action: 'delete', ingredients: [chartreuse.id] });
  });

  await test.step('Bar Assistant refuses: the bottle is there all the same, and the page says what is left to do', async () => {
    stack.ba.forbidStockWrites = true;
    await got(phone, 'Green Chartreuse').tap();
    await expect(bought, 'it asks twice, a few seconds apart').toContainText('Bar Assistant still has Green Chartreuse as out', { timeout: 15_000 });
    await expect(bought.getByRole('link', { name: 'Switch it in on the Stock page' })).toHaveAttribute('href', '/stock/');
    expect((await made())!.ingredient).toMatchObject({ id: chartreuse.id, in_stock: false });
  });
});

test('the list fits every screen and every finger, and only the owner gets to see it', async ({ stack, open }) => {
  await addBottle(stack, { ...RYE, target: 3 });
  await addBottle(stack, { ...GIN, level: 0, target: 1 });
  await addBottle(stack, { brand: 'The Extraordinarily Long Named Distillery Of Nowhere Special', name: 'Triple Cask Finished Small Batch Reserve Number Nine', kind: 'bourbon', target: 2 });
  await addLine(stack, { label: 'Averyveryverylongwordwithoutanyspacesinitatall', qty: 12, note: `https://example.invalid/${'x'.repeat(120)}` });
  const page = await open('/shopping/', { as: 'owner', context: { hasTouch: true } });

  await test.step('no sideways scroll, with everything open', async () => {
    await page.locator('[data-sl-keep] summary').click();
    await row(page, 'Juniper').getByRole('button', { name: 'Juniper Lane London Dry', exact: true }).click();
    await expect(page.locator('.sl-edit')).toBeVisible();
    // The widths in between, a tablet held upright, are in the next test.
    for (const width of [320, 390, 744, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expectNoSidewaysScroll(page, `the list on a ${width} px screen`);
    }
  });

  await test.step('everything to tap is at least 40 px high on a phone', async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    const heights = await page.locator('[data-sl] :is(button, summary, .btn):visible').evaluateAll(els => els.map(e => ({ what: e.textContent, high: e.getBoundingClientRect().height })));
    expect(heights.length).toBeGreaterThan(12);
    expect(heights.filter(x => x.high < 40)).toEqual([]);
  });

  await test.step('signing out clears the page', async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('main')).toContainText('Juniper');
    await page.locator('[data-account-toggle]').click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('main')).toContainText('Owner only');
    // Also not left behind out of sight.
    expect(await page.locator('main').evaluate(m => m.textContent)).not.toMatch(/Juniper|Millstone/);
  });

  await test.step('nobody else can read or change it', async () => {
    const guest = await open('/shopping/', { as: 'customer', device: 'phone' });
    await expect(guest.locator('main')).toContainText('Owner only');
    await expect(guest.locator('#sl-label')).toBeHidden();
    for (const as of ['staff', 'friend', 'customer', undefined] as (Role | undefined)[]) {
      const refused = as ? 403 : 401;
      for (const call of [{ method: 'GET' }, { method: 'POST', body: { label: 'Party hats' } }] as const) {
        const r = await stack.api('/shopping', { ...call, as });
        expect(r.status, `${call.method} as ${as ?? 'nobody'}`).toBe(refused);
        expect(r.text).not.toContain('Juniper');
      }
    }
    expect((await list(stack)).lines.map(l => l.label)).not.toContain('Party hats');
  });
});

// Not about the list itself: the site header once did not fit an iPad held upright when somebody was signed in.
test('a tablet held upright shows the whole page, account button included', async ({ open }) => {
  const tablet = await open('/shopping/', { as: 'owner', device: 'tablet-portrait' });
  await expect(tablet.locator('main')).toContainText('Nothing to buy yet');
  for (const width of [768, 820, 834]) {
    await tablet.setViewportSize({ width, height: 1100 });
    await expectNoSidewaysScroll(tablet, `the list on a ${width} px screen`);
    const edge = await tablet.locator('[data-account-toggle]').evaluate(e => e.getBoundingClientRect().right);
    expect.soft(edge, `right edge of the account button on a ${width} px screen`).toBeLessThanOrEqual(width);
  }
});
