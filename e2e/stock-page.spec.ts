// The stock page (/stock/): the owner and staff mark things in or out, the owner adds what is missing, and Bar Assistant
// and the shelf page follow. Bar Assistant is the one that knows: what changes there shows up here.
import sharp from 'sharp';
import { addBottle, bottles } from './support/bar.ts';
import { SHELF_TOKEN, expect, expectNoSidewaysScroll, test, type Page, type Role, type Stack } from './support/test.ts';

/** Nothing in stock but what a test puts there: gins under "Gin", a coffee liqueur, something without alcohol, lime juice. */
function stockBar(stack: Stack) {
  const { ba } = stack;
  for (const i of ba.ingredients) i.in_bar_shelf = false;
  ba.setStock(['Gin', 'Juniper Lane London Dry', 'Copper Kettle Gin', 'Casa Marea Coffee Liqueur', 'Halcyon Tequila Alternative', 'Lime Juice'], true);
  ba.setStock(['Tequila', 'Blanco Tequila', 'Juices', 'Grapefruit juice'], false);
  for (const gin of ['Juniper Lane London Dry', 'Copper Kettle Gin']) ba.under(gin, 'Gin');
  ba.setStock('Spirits', false);
  ba.under('Tequila', 'Spirits');
  ba.under('Blanco Tequila', 'Tequila');
  for (const juice of ['Lime Juice', 'Grapefruit juice']) ba.under(juice, 'Juices');
}
const row = (page: Page, name: string) => page.locator('.st-row').filter({ has: page.getByRole('switch', { name: `${name} in stock`, exact: true, includeHidden: true }) });
const inOut = (page: Page, name: string) => page.getByRole('switch', { name: `${name} in stock`, exact: true });
const only = (page: Page, which: 'All' | 'In' | 'Out') => page.getByRole('radio', { name: new RegExp(`^${which} `) });
const toast = (page: Page, text: string) => page.locator('.toast', { hasText: text });
const shownRows = (page: Page) => page.locator('.st-row:visible .st-row__name');
const inBa = (stack: Stack, name: string) => stack.ba.ingredients.find(i => i.name === name)?.in_bar_shelf;
const niches = async (page: Page) => (await page.locator('.niche__name').allInnerTexts()).sort();

test('staff mark things in and out on a phone, and Bar Assistant and the shelf follow', async ({ stack, open }) => {
  stockBar(stack);
  const counted = await addBottle(stack, { brand: 'Juniper Lane', name: 'London Dry', kind: 'gin', level: 2, spares: 1, ingredient: 'Juniper Lane London Dry' });
  const phone = await open('/', { as: 'staff', device: 'phone' });
  const guest = await open('/shelf/', { as: 'customer', device: 'phone' });

  await test.step('guests see bottles, also without alcohol, and no juice or "Gin" in general', async () => {
    await expect(guest.locator('.niche')).toHaveCount(4);
    expect(await niches(guest)).toEqual(['Casa Marea Coffee Liqueur', 'Copper Kettle Gin', 'Halcyon Tequila Alternative', 'London Dry']);
    await expect(guest.locator('[data-shelf-chips] a')).toHaveText(['Gin', 'Liqueurs', 'Non-alcoholic']);
    await expect(guest.getByRole('link', { name: 'Mark things in or out' })).toBeHidden();
  });

  await test.step('the page is in the menu, and says what is in', async () => {
    await phone.locator('[data-account-toggle]').tap();
    await phone.locator('#account-menu').getByRole('link', { name: 'Stock' }).tap();
    await expect(inOut(phone, 'Copper Kettle Gin')).toBeChecked();
    await expect(inOut(phone, 'Tequila')).not.toBeChecked();
    await expect(row(phone, 'Juices'), 'a heading is no thing to have in stock').toBeHidden();
    await expect(phone.locator('[data-n="in"]')).toHaveText('6');
    await expect(phone.locator('[data-st-add]')).toBeHidden();
    await expect(row(phone, 'Juniper Lane London Dry').getByRole('button'), 'details are for the owner').toHaveCount(0);
    await expectNoSidewaysScroll(phone, 'the stock page on a phone');
    const small = await phone.locator('.st-switch input:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length);
    expect(small, 'switches too small for a finger').toBe(0);
  });

  await test.step('the coffee liqueur is gone', async () => {
    await phone.locator('#st-q').fill('marea cof');
    await expect(shownRows(phone)).toHaveText(['Casa Marea Coffee Liqueur']);
    await inOut(phone, 'Casa Marea Coffee Liqueur').tap();
    await expect(row(phone, 'Casa Marea Coffee Liqueur')).not.toHaveAttribute('aria-busy');
    expect(inBa(stack, 'Casa Marea Coffee Liqueur')).toBe(false);
    expect(stack.ba.stockWrites).toEqual([{ action: 'delete', ingredients: [stack.ba.ingredient('Casa Marea Coffee Liqueur').id], authorization: `Bearer ${SHELF_TOKEN}` }]);
    await guest.reload();
    await expect(guest.locator('.niche')).toHaveCount(3);
    await phone.locator('#st-q').fill('');
  });

  await test.step('both gins gone, tapped right after each other: "Gin" goes with the last one', async () => {
    await inOut(phone, 'Copper Kettle Gin').tap();
    await inOut(phone, 'Juniper Lane London Dry').tap();
    await expect(toast(phone, 'That was the last one, so Gin is out too.')).toBeVisible();
    await expect(inOut(phone, 'Gin')).not.toBeChecked();
    expect([inBa(stack, 'Gin'), inBa(stack, 'Copper Kettle Gin'), inBa(stack, 'Juniper Lane London Dry')]).toEqual([false, false, false]);
    expect((await bottles(stack)).find(b => b.id === counted.id), 'the bottle that was counted is empty').toMatchObject({ level_ml: 0, spares: 0 });
    await guest.reload();
    await expect(guest.locator('.niche')).toHaveCount(1);
  });

  await test.step('that was a mistake: flipping it back brings back "Gin" and the count', async () => {
    await inOut(phone, 'Juniper Lane London Dry').tap();
    await expect(toast(phone, 'Gin is back in too.')).toBeVisible();
    await expect(inOut(phone, 'Gin')).toBeChecked();
    expect([inBa(stack, 'Gin'), inBa(stack, 'Juniper Lane London Dry')]).toEqual([true, true]);
    expect((await bottles(stack)).find(b => b.id === counted.id)).toMatchObject({ level_ml: 375, spares: 1 });
  });

  await test.step('the filters, and a row stays where it is while it is marked', async () => {
    await only(phone, 'Out').tap();
    await expect(row(phone, 'Gin')).toBeHidden();
    await expect(inOut(phone, 'Grapefruit juice')).toBeVisible();
    await inOut(phone, 'Grapefruit juice').tap();
    await expect(row(phone, 'Grapefruit juice')).toHaveClass(/is-in/);
    await expect(row(phone, 'Grapefruit juice')).toBeVisible();
    await phone.locator('#st-group').selectOption('Gin');
    await expect(shownRows(phone)).toHaveText(['Aviation Gin', 'Citadelle Gin', 'Copper Kettle Gin', 'New Holland Gin']);
    await phone.locator('#st-q').fill('grapefruit');
    await expect(phone.locator('[data-st-end]')).toContainText('No "grapefruit" in this part of the list.');
    await phone.getByRole('button', { name: /Show 1 more/ }).tap();
    await expect(shownRows(phone)).toHaveText(['Grapefruit juice']);
    await phone.locator('#st-q').fill('nonsense');
    await expect(phone.locator('[data-st-end]')).toHaveText('Nothing called "nonsense" yet. The owner can add it.');
    await phone.locator('#st-q').fill('');
  });

  await test.step('a wrong tap taken back before it went out never gets to Bar Assistant', async () => {
    await only(phone, 'All').tap();
    const before = stack.ba.stockWrites.length;
    await phone.route(/\/api\/v2\/stock\/\d+$/, async route => { await new Promise(done => setTimeout(done, 1200)); await route.continue(); });
    await inOut(phone, 'Lime Juice').tap();
    await inOut(phone, 'Halcyon Tequila Alternative').tap();
    await expect(phone.locator('[data-st-saving]')).toHaveText('Saving 2 changes...');
    await inOut(phone, 'Halcyon Tequila Alternative').tap();
    await expect(phone.locator('[data-st-saving]')).toBeHidden();
    await expect(row(phone, 'Lime Juice')).not.toHaveAttribute('aria-busy');
    expect(stack.ba.stockWrites.slice(before)).toMatchObject([{ action: 'delete', ingredients: [stack.ba.ingredient('Lime Juice').id] }]);
  });

  await test.step('tapping a link while it is still saving: that is finished first', async () => {
    await inOut(phone, 'Lime Juice').tap();
    await inOut(phone, 'Grapefruit juice').tap();
    await phone.locator('.main-nav a[href="/shelf/"]').tap();
    await expect(phone.locator('[data-st-saving]')).toBeVisible();
    await expect(phone).toHaveURL(/\/shelf\/$/);
    expect([inBa(stack, 'Lime Juice'), inBa(stack, 'Grapefruit juice')]).toEqual([true, false]);
  });

  await test.step('back to the page that was left, with the phone closed in the middle of it: it goes on where it was', async () => {
    await phone.goto('/stock/');
    await inOut(phone, 'Copper Kettle Gin').tap();
    await inOut(phone, 'Grapefruit juice').tap();
    phone.once('dialog', d => void d.accept());
    await phone.goto('about:blank');
    await phone.goto('/stock/');
    await expect.poll(() => [inBa(stack, 'Copper Kettle Gin'), inBa(stack, 'Grapefruit juice')]).toEqual([true, true]);
    await expect(inOut(phone, 'Grapefruit juice')).toBeChecked();
    await phone.unroute(/\/api\/v2\/stock\/\d+$/);
  });

  await test.step('Bar Assistant refuses: the switch goes back and it says why', async () => {
    stack.ba.forbidStockWrites = true;
    await only(phone, 'All').tap();
    await inOut(phone, 'Lime Juice').tap();
    await expect(toast(phone, 'Lime Juice: Bar Assistant refused the change.')).toBeVisible();
    await expect(inOut(phone, 'Lime Juice')).toBeChecked();
    stack.ba.forbidStockWrites = false;
  });
});

test('the owner adds what is missing, and it is in Bar Assistant and on the shelf', async ({ stack, open }) => {
  stockBar(stack);
  const page = await open('/stock/', { as: 'owner', device: 'desktop' });
  const dialog = page.locator('#add-dialog');
  const photo = await sharp({ create: { width: 900, height: 1800, channels: 3, background: '#c09050' } }).jpeg().toBuffer();

  await test.step('a search that finds nothing offers to add it, with the obvious things filled in', async () => {
    await page.locator('#st-q').fill('north pier blanco tequila');
    await page.getByRole('button', { name: 'Add "north pier blanco tequila"' }).click();
    await expect(dialog.getByLabel('Name')).toHaveValue('North Pier Blanco Tequila');
    await expect(dialog.getByLabel('What is it?')).toHaveValue('tequila');
    await expect(dialog.getByLabel('Counts as')).toHaveValue('Blanco Tequila');
  });

  await test.step('"Next" on the keyboard goes to the next field, and what was filled in for something else is gone', async () => {
    await dialog.getByLabel('Name').press('Enter');
    await expect(dialog.getByLabel('What is it?')).toBeFocused();
    await dialog.getByLabel('Counts as').press('Enter');
    await expect(dialog.getByLabel('ABV %')).toBeFocused();
    await dialog.getByLabel('What is it?').selectOption('gin');
    await dialog.getByLabel('ABV %').fill('47');
    await dialog.getByRole('button', { name: 'Close' }).click();
    expect(stack.ba.added).toEqual([]);
    await page.locator('#st-q').fill('rosemary syrup');
    await page.getByRole('button', { name: 'Add "rosemary syrup"' }).click();
    await expect(dialog.getByLabel('What is it?')).toHaveValue('none');
    await expect(dialog.getByLabel('ABV %')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.locator('#st-q').fill('north pier blanco tequila');
    await page.getByRole('button', { name: 'Add "north pier blanco tequila"' }).click();
    await expect(dialog.getByLabel('What is it?')).toHaveValue('tequila');
  });

  await test.step('mistakes are explained', async () => {
    await dialog.getByLabel('ABV %').fill('400');
    await dialog.getByRole('button', { name: 'Add it' }).click();
    await expect(dialog.locator('.form-error')).toHaveText('ABV is a number from 0 to 100.');
    await dialog.getByLabel('Counts as').fill('nonsense');
    await dialog.getByRole('button', { name: 'Add it' }).click();
    await expect(dialog.locator('.form-error')).toHaveText('Pick what it counts as from the list, or leave that empty.');
    expect(stack.ba.added).toEqual([]);
  });

  await test.step('add it, with a photo', async () => {
    await dialog.getByLabel('Counts as').fill('blanco tequila');
    await dialog.getByLabel('ABV %').fill('40');
    await page.locator('#add-photo').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: photo });
    await expect(dialog.locator('[data-add-pic] img')).toHaveAttribute('src', /^data:image\/webp/);
    await dialog.getByRole('button', { name: 'Add it' }).dblclick();
    await expect(toast(page, 'North Pier Blanco Tequila is on the list and in Bar Assistant')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(inOut(page, 'North Pier Blanco Tequila')).toBeChecked();
    await expect(inOut(page, 'North Pier Blanco Tequila')).toBeInViewport();
    expect(stack.ba.added).toEqual([{
      name: 'North Pier Blanco Tequila', parent_ingredient_id: stack.ba.ingredient('Blanco Tequila').id, strength: 40, images: [9000], authorization: `Bearer ${SHELF_TOKEN}`,
    }]);
    expect(inBa(stack, 'North Pier Blanco Tequila')).toBe(true);
    const img = row(page, 'North Pier Blanco Tequila').locator('img');
    await expect(img).toHaveAttribute('src', /\/bottle-photos\/ba-9000-/);
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  });

  await test.step('guests see it on the shelf', async () => {
    const guest = await open('/shelf/#tequila', { as: 'customer', device: 'phone' });
    await expect(guest.locator('#tequila .niche')).toContainText('North Pier Blanco Tequila');
  });

  await test.step('the same thing twice: it shows the one that is there', async () => {
    await page.locator('[data-st-add]').click();
    await dialog.getByLabel('Name').fill('north pier  blanco tequila');
    await expect(dialog.locator('#add-twin')).toContainText('North Pier Blanco Tequila is on the list already.');
    await dialog.getByRole('button', { name: 'Show it' }).click();
    await expect(dialog).toBeHidden();
    await expect(shownRows(page)).toHaveText(['North Pier Blanco Tequila']);
    expect(stack.ba.added).toHaveLength(1);
  });

  await test.step('a syrup is no bottle: it stays off the shelf page', async () => {
    await page.locator('#st-q').fill('Lavender syrup');
    await page.getByRole('button', { name: 'Add "Lavender syrup"' }).click();
    await expect(dialog.getByLabel('What is it?')).toHaveValue('none');
    await dialog.getByRole('button', { name: 'Add it' }).click();
    await expect(inOut(page, 'Lavender syrup')).toBeChecked();
    const shelf = await stack.api<{ bottles: { name: string }[] }>('/shelf', { as: 'customer' });
    expect(shelf.body.bottles.map(b => b.name)).not.toContain('Lavender syrup');
  });

  await test.step('the details: keep something off the shelf page, and what it is', async () => {
    const onShelf = async () => (await stack.api<{ bottles: { name: string; kind: string }[] }>('/shelf', { as: 'customer' })).body.bottles;
    await page.locator('#st-q').fill('coffee');
    await row(page, 'Casa Marea Coffee Liqueur').getByRole('button').click();
    const more = page.locator('.st-more');
    await expect(more.getByRole('link', { name: /Bar Assistant/ })).toHaveAttribute('href', new RegExp(`/ingredients/${stack.ba.ingredient('Casa Marea Coffee Liqueur').id}$`));
    await more.getByLabel('What is it?').selectOption('amaro');
    await expect(page.locator('[data-group="Amari"] .st-row:visible')).toHaveCount(1);
    expect((await onShelf()).find(b => b.name === 'Casa Marea Coffee Liqueur')?.kind).toBe('amaro');
    await more.getByText('On the Shelf page').click();
    await expect(row(page, 'Casa Marea Coffee Liqueur')).toContainText('not on the Shelf page');
    expect((await onShelf()).map(b => b.name)).not.toContain('Casa Marea Coffee Liqueur');
  });
});

test('what changes in Bar Assistant shows up, and without it the last list stays', async ({ stack, open }) => {
  stockBar(stack);
  const page = await open('/stock/', { as: 'owner' });
  await expect(inOut(page, 'Copper Kettle Gin')).toBeChecked();
  stack.ba.setStock('Copper Kettle Gin', false);
  stack.ba.setStock('Port Askel Ten', true);
  await page.waitForTimeout(15_500); // how long the API works with what it has
  await page.reload();
  await expect(inOut(page, 'Copper Kettle Gin')).not.toBeChecked();
  await expect(inOut(page, 'Port Askel Ten')).toBeChecked();

  await page.waitForTimeout(15_500);
  stack.ba.down = true;
  await page.reload();
  await expect(page.locator('main')).toContainText('Bar Assistant can\'t be reached right now. This is what it said last.');
  await expect(inOut(page, 'Port Askel Ten')).toBeChecked();
  await inOut(page, 'Port Askel Ten').click();
  await expect(toast(page, 'Port Askel Ten:')).toBeVisible();
  await expect(inOut(page, 'Port Askel Ten')).toBeChecked();
});

test('the owner\'s menu fits on a phone, and the shelf is up to date when you come back to it', async ({ stack, open }) => {
  stockBar(stack);
  const phone = await open('/shelf/', { as: 'owner', device: 'phone' });
  await expect(phone.locator('.niche')).toHaveCount(4);
  await phone.locator('[data-account-toggle]').tap();
  const out = phone.locator('#account-menu').getByRole('button', { name: 'Sign out' });
  await out.scrollIntoViewIfNeeded();
  await expect(out).toBeInViewport({ ratio: 1 });
  await phone.keyboard.press('Escape');
  await phone.getByRole('link', { name: 'Mark things in or out' }).tap();
  await inOut(phone, 'Casa Marea Coffee Liqueur').tap();
  await expect(row(phone, 'Casa Marea Coffee Liqueur')).not.toHaveAttribute('aria-busy');
  await phone.goBack();
  await expect(phone.locator('.niche')).toHaveCount(3);
});

test('only the owner and staff get to it, and only the owner adds', async ({ stack, open }) => {
  stockBar(stack);
  const gin = stack.ba.ingredient('Copper Kettle Gin').id;
  for (const as of ['friend', 'customer', undefined] as (Role | undefined)[]) {
    const page = await open('/stock/', { as });
    await expect(page.locator('main'), as ?? 'nobody').toContainText('Owner and staff only');
    await expect(page.locator('.st-row')).toHaveCount(0);
    await expect(page.locator('#account-menu a[href="/stock/"]')).toBeHidden();
    const refused = as ? 403 : 401;
    expect((await stack.api('/stock', { as })).status, 'reading').toBe(refused);
    expect((await stack.api(`/stock/${gin}`, { method: 'POST', as, body: { in_stock: false } })).status, 'marking').toBe(refused);
  }
  for (const as of ['staff', 'friend', 'customer', undefined] as (Role | undefined)[]) {
    const refused = as ? 403 : 401;
    expect((await stack.api('/stock', { method: 'POST', as, body: { name: 'X', kind: null } })).status, 'adding').toBe(refused);
    expect((await stack.api(`/stock/${gin}/shelf`, { method: 'POST', as, body: { shown: false } })).status, 'the shelf switch').toBe(refused);
  }
  expect(stack.ba.stockWrites).toEqual([]);
  expect(stack.ba.added).toEqual([]);
  const staff = await stack.api('/stock', { as: 'staff' });
  expect(staff.status).toBe(200);
  expect(staff.text, 'the key never leaves the server').not.toContain(SHELF_TOKEN);
  expect(staff.text).not.toMatch(/price|notes|level_ml/);
});
