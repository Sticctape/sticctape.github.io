// The bottles behind the bar: the owner's list (/bottles/), and the shelf anyone signed in may look at (/shelf/).
import sharp from 'sharp';
import { addBottle, bottles, type Bottle, type NewBottle } from './support/bar.ts';
import { PASSWORDS, SHELF_TOKEN, expect, expectNoSidewaysScroll, signIn, test, type Page, type Role, type Stack } from './support/test.ts';

interface Owned extends Bottle {
  kind: string; listed: boolean; photo: string | null; price_cents: number | null; notes: string | null;
  ingredient: { id: number; name: string; in_stock: boolean | null } | null;
}
type Shelf = { bottles: { brand: string; name: string; photo: string | null }[] };

const BOURBON: NewBottle = { brand: 'Old Harbor', name: 'Small Batch Bourbon', kind: 'bourbon', ingredient: 'Bourbon' };
const BOURBON_2: NewBottle = { brand: 'Copper Fox', name: 'Single Barrel', kind: 'bourbon', ingredient: 'Bourbon' };
const RYE: NewBottle = { brand: 'Millstone', name: 'Straight Rye', kind: 'rye', ingredient: 'Rye Whiskey' };
const VODKA: NewBottle = { brand: 'Polar', name: 'Vodka', kind: 'vodka', ingredient: 'Vodka' };
const MEZCAL: NewBottle = { brand: 'Sombra Vieja', name: 'Espadin', kind: 'mezcal', ingredient: 'Mezcal' };
// These two are not linked to Bar Assistant. It has a Campari, so the page can guess the first.
const AMARO: NewBottle = { brand: 'Campari', name: 'Bitter', kind: 'amaro' };
const ODD: NewBottle = { brand: '<b>Odd</b>', name: 'Mystery "Quoted" & Co', kind: 'bitters', size_ml: 200 };
const SHELF: NewBottle[] = [
  BOURBON, BOURBON_2, RYE,
  { brand: 'Glen Orrin', name: '12 Year', kind: 'scotch', ingredient: 'Scotch Whisky' },
  { brand: 'Juniper Lane', name: 'London Dry', kind: 'gin', ingredient: 'London Dry Gin' },
  VODKA,
  { brand: 'Black Tide', name: 'Dark Rum', kind: 'rum', ingredient: 'Dark Rum' },
  { brand: 'Casa Clara', name: 'Blanco', kind: 'tequila', ingredient: 'Blanco Tequila' },
  MEZCAL,
  { brand: 'Marasca', name: 'Maraschino', kind: 'liqueur', ingredient: 'Maraschino Liqueur' },
  AMARO, ODD,
];

/**
 * Put bottles on the shelf, not counted yet unless they say so. Bar Assistant gets their ingredients first, and has nothing
 * else in stock: that would be on the shelf page too (stock-page.spec.ts).
 */
async function fill(stack: Stack, shelf: NewBottle[], alsoIn: string[] = []): Promise<Bottle[]> {
  for (const b of shelf) if (b.ingredient) stack.ba.ingredient(b.ingredient);
  stack.ba.ingredient('Campari');
  for (const i of stack.ba.ingredients) if (!shelf.some(b => b.ingredient === i.name)) i.in_bar_shelf = alsoIn.includes(i.name);
  const made: Bottle[] = [];
  for (const b of shelf) made.push(await addBottle(stack, { level: null, ...b }));
  return made;
}

/** A made-up bottle, every other one on a white background like a shop photo. */
const drawing = (n: number) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="600" viewBox="0 0 200 400">${n % 2 ? '<rect width="200" height="400" fill="#fff"/>' : ''}
<path d="M86 20h28v90c0 30 26 30 26 60v215H60V170c0-30 26-30 26-60z" fill="hsl(${n * 23} 60% 35%)"/><rect x="60" y="220" width="80" height="100" fill="#f4ead0"/></svg>`)).webp().toBuffer();
async function addPhoto(stack: Stack, id: string, image: Buffer): Promise<string> {
  const r = await stack.api<{ bottle: Owned }>(`/bottles/${id}/photo`, { method: 'POST', as: 'owner', body: image, headers: { 'Content-Type': 'image/webp' } });
  expect(r.status, r.text).toBe(200);
  return r.body.bottle.photo!;
}

const find = async (stack: Stack, name: string) => (await bottles(stack)).find(b => b.name === name) as Owned | undefined;
const guestNames = async (stack: Stack) => (await stack.api<Shelf>('/shelf', { as: 'customer' })).body.bottles.map(b => b.name);
const row = (page: Page, text: string) => page.locator('.bt-row', { hasText: text });
/** How full: "empty", "a quarter full", "half full", "three quarters full" or "full". */
const level = (page: Page, text: string, how: string) => row(page, text).getByRole('button', { name: how, exact: true });
const button = (page: Page, text: string, name: string) => row(page, text).getByRole('button', { name, exact: true });
/** What the page tells a screen reader once a change is saved. */
const said = (page: Page) => page.locator('[data-bt-live]');
const toast = (page: Page, text: string) => page.locator('.toast', { hasText: text });
const formError = (page: Page) => page.locator('.pm-edit .form-error');
/** Open a bottle's form and wait until its ingredient can be picked, which is the last thing to load. */
async function edit(page: Page, text: string): Promise<void> {
  await row(page, text).locator('.bt-row__name a').tap();
  await expect(page.getByLabel('Pours as')).toBeEnabled();
}
const save = (page: Page) => page.getByRole('button', { name: 'Save' }).tap();

test('the owner counts the shelf: one tap says how full a bottle is, and the filter shows what is left to do', async ({ stack, open }) => {
  await fill(stack, SHELF);
  const phone = await open('/bottles/', { device: 'phone' });
  const main = phone.locator('main');

  await test.step('signed out it only asks for the owner password', async () => {
    await expect(main).toContainText('Owner only');
    await main.getByRole('button', { name: 'Sign in' }).tap();
    await phone.locator('#signin-password').fill(PASSWORDS.owner);
    await phone.keyboard.press('Enter');
    await expect(phone.locator('.bt-row')).toHaveCount(12);
  });

  await test.step('every bottle is there, none counted, by kind', async () => {
    await expect(phone.locator('[data-count]')).toHaveText('12 bottles, 0 counted');
    await expect(main.getByText('Not counted yet')).toHaveCount(12);
    await expect(phone.locator('.bt-kind h2')).toHaveText(['Bourbon', 'Rye', 'Scotch', 'Gin', 'Vodka', 'Rum', 'Tequila', 'Mezcal', 'Liqueurs', 'Amari', 'Bitters']);
    await expectNoSidewaysScroll(phone, 'the bottles page on a phone');
    const low = await phone.locator('.bt-level__b').evaluateAll(els => els.map(e => e.getBoundingClientRect().height).filter(px => px < 40));
    expect(low, 'level buttons too low for a finger').toEqual([]);
  });

  await test.step('a name with markup in it is shown as text', async () => {
    await expect(row(phone, 'Mystery').locator('.bt-row__name')).toHaveText('<b>Odd</b> Mystery "Quoted" & Co');
    await expect(phone.locator('.bt-row b')).toHaveCount(0);
  });

  await test.step('three quarters of a rye', async () => {
    await level(phone, 'Straight Rye', 'three quarters full').tap();
    await expect(phone.locator('[data-count]')).toHaveText('12 bottles, 1 counted');
    await expect(level(phone, 'Straight Rye', 'three quarters full')).toHaveAttribute('aria-pressed', 'true');
    await expect(level(phone, 'Straight Rye', 'three quarters full'), 'the redraw keeps the focus on the button').toBeFocused();
    await expect(row(phone, 'Straight Rye')).not.toContainText('Not counted yet');
    expect((await find(stack, 'Straight Rye'))!.level_ml).toBe(563); // three quarters of 750, rounded
  });

  await test.step('search, and show only what needs a look', async () => {
    await phone.locator('#bt-q').fill('vodka');
    await expect(phone.locator('.bt-row')).toHaveCount(1);
    await expect(row(phone, 'Polar Vodka')).toBeVisible();
    await phone.locator('#bt-q').fill('');
    await expect(phone.locator('.bt-row')).toHaveCount(12);
    await phone.getByText('Needs a look').tap();
    // The rye is counted and linked, so it is done.
    await expect(phone.locator('.bt-row')).toHaveCount(11);
    await expect(row(phone, 'Straight Rye')).toHaveCount(0);
    await phone.locator('#bt-q').fill('rye');
    await expect(main).toContainText('No bottles match');
  });

  expect(stack.ba.stockWrites, 'nothing ran out or came back, so nothing to tell Bar Assistant').toEqual([]);
});

test('Bar Assistant follows the count: out with the last bottle, and back in with a new one', async ({ stack, open }) => {
  stack.ba.ingredient('Mezcal', false);
  await fill(stack, [BOURBON, BOURBON_2, RYE, MEZCAL, AMARO, ODD]);
  const id = (name: string) => stack.ba.ingredient(name).id;
  const phone = await open('/bottles/', { as: 'owner', device: 'phone' });

  await test.step('the last rye is empty: Bar Assistant has it out at once', async () => {
    await level(phone, 'Straight Rye', 'empty').tap();
    await expect(row(phone, 'Straight Rye')).toContainText('pours as Rye Whiskey (out in Bar Assistant)');
    await expect(row(phone, 'Straight Rye').locator('.bt-ask')).toHaveCount(0);
    expect(stack.ba.stockWrites).toEqual([{ action: 'delete', ingredients: [id('Rye Whiskey')], authorization: `Bearer ${SHELF_TOKEN}` }]);
    expect(await guestNames(stack), 'guests no longer see the finished bottle').not.toContain('Straight Rye');
  });

  await test.step('two bourbons: only when both are empty', async () => {
    await level(phone, 'Copper Fox', 'empty').tap();
    await expect(said(phone)).toHaveText('Copper Fox Single Barrel is empty');
    expect(stack.ba.ingredient('Bourbon').in_bar_shelf).toBe(true);
    expect(stack.ba.stockWrites).toHaveLength(1);
  });

  await test.step('Bar Assistant refuses: the count is saved, and the page asks to try again', async () => {
    stack.ba.forbidStockWrites = true;
    await level(phone, 'Small Batch', 'empty').tap();
    for (const bottle of ['Small Batch', 'Copper Fox']) await expect(button(phone, bottle, 'Mark it out')).toBeVisible();
    await expect(row(phone, 'Small Batch').locator('.bt-ask')).toContainText('That was the last of the Bourbon. Mark it out in Bar Assistant?');
    expect((await find(stack, 'Small Batch Bourbon'))!.level_ml).toBe(0);
    await button(phone, 'Copper Fox', 'Not now').tap();
    await expect(row(phone, 'Copper Fox').locator('.bt-ask')).toHaveCount(0);
    await button(phone, 'Small Batch', 'Mark it out').tap();
    await expect(toast(phone, 'Bar Assistant refused the change. Change it there.')).toBeVisible();
    expect(stack.ba.ingredient('Bourbon').in_bar_shelf).toBe(true);
    stack.ba.forbidStockWrites = false;
    await button(phone, 'Small Batch', 'Mark it out').tap();
    await expect(row(phone, 'Small Batch')).toContainText('(out in Bar Assistant)');
    await expect(row(phone, 'Copper Fox')).toContainText('(out in Bar Assistant)');
    expect(stack.ba.ingredient('Bourbon').in_bar_shelf).toBe(false);
  });

  await test.step('half a mezcal while Bar Assistant says there is none: it is back', async () => {
    await expect(row(phone, 'Espadin'), 'a bottle nobody has counted says nothing').toContainText('(out in Bar Assistant)');
    await level(phone, 'Espadin', 'half full').tap();
    await expect(said(phone)).toHaveText('Sombra Vieja Espadin is half full');
    await expect(row(phone, 'Espadin')).not.toContainText('(out in Bar Assistant)');
    expect(stack.ba.stockWrites.at(-1)).toEqual({ action: 'store', ingredients: [id('Mezcal')], authorization: `Bearer ${SHELF_TOKEN}` });
  });

  await test.step('a bottle that is not linked yet: it guesses, and links on yes', async () => {
    await expect(row(phone, 'Campari')).toContainText('Not linked yet. Does it pour as Campari?');
    await expect(row(phone, 'Mystery'), 'no guess for this one').toContainText('Not linked to an ingredient in Bar Assistant.');
    await button(phone, 'Campari', 'Yes, link it').tap();
    await expect(row(phone, 'Campari')).toContainText('pours as Campari');
    expect((await find(stack, 'Bitter'))!.ingredient).toMatchObject({ id: id('Campari'), name: 'Campari' });
  });
});

test('editing a bottle: mistakes are explained, a spare can be opened, and nobody\'s changes get lost', async ({ stack, open }) => {
  await fill(stack, [VODKA, ODD], ['Angostura Bitters']);
  const phone = await open('/bottles/', { as: 'owner', device: 'phone' });
  const style = phone.getByLabel('Style (optional)');

  await test.step('only an ingredient Bar Assistant knows can be linked', async () => {
    await edit(phone, 'Mystery');
    await phone.getByLabel('Pours as').fill('nonsense');
    await save(phone);
    await expect(formError(phone)).toHaveText('Pick an ingredient from the list, or leave that field empty.');
  });

  await test.step('link it, one spare, a price with a comma, a private note', async () => {
    await phone.getByLabel('Pours as').fill('angostura bitters');
    await phone.getByLabel('Unopened spares').fill('1');
    await phone.getByLabel('Price paid ($)').fill('22,99');
    await phone.getByLabel('Notes').fill('from the back shelf');
    await expectNoSidewaysScroll(phone, 'the bottle form on a phone');
    await save(phone);
    await expect(row(phone, 'Mystery')).toContainText('200 ml · 1 spare · pours as Angostura Bitters');
    expect(await find(stack, ODD.name)).toMatchObject({ brand: ODD.brand, spares: 1, price_cents: 2299, notes: 'from the back shelf', ingredient: { name: 'Angostura Bitters' } });
  });

  await test.step('empty with a spare: open the spare, and do not ask about Bar Assistant', async () => {
    await level(phone, 'Mystery', 'empty').tap();
    await expect(row(phone, 'Mystery').locator('.bt-ask')).toContainText('Finished. There is a spare.');
    await expect(button(phone, 'Mystery', 'Mark it out')).toHaveCount(0);
    await button(phone, 'Mystery', 'Open a spare').tap();
    await expect(level(phone, 'Mystery', 'full')).toHaveAttribute('aria-pressed', 'true');
    await expect(row(phone, 'Mystery')).not.toContainText('spare');
    expect(await find(stack, ODD.name)).toMatchObject({ level_ml: 200, spares: 0 });
    expect(stack.ba.stockWrites).toEqual([]);
  });

  await test.step('changed on another screen meanwhile: it says so instead of overwriting', async () => {
    await edit(phone, 'Vodka');
    const vodka = (await find(stack, 'Vodka'))!;
    const other = await stack.api(`/bottles/${vodka.id}`, { method: 'PATCH', as: 'owner', body: { version: vodka.version, notes: 'elsewhere' } });
    expect(other.status, other.text).toBe(200);
    await style.fill('mine');
    await save(phone);
    await expect(formError(phone)).toContainText('This bottle was changed somewhere else.');
    expect(await find(stack, 'Vodka')).toMatchObject({ notes: 'elsewhere', style: null });
    await phone.getByRole('button', { name: 'Reload (drops your changes)' }).tap();
    await expect(phone.getByLabel('Notes')).toHaveValue('elsewhere');
    await expect(style).toHaveValue('');
  });

  await test.step('leaving with unsaved changes asks first', async () => {
    await style.fill('x');
    await phone.getByRole('link', { name: 'All bottles' }).tap();
    await expect(phone.locator('dialog[open]')).toContainText('Leave without saving?');
    await phone.getByRole('button', { name: 'Keep editing' }).tap();
    await expect(style).toHaveValue('x');
    await phone.getByRole('link', { name: 'All bottles' }).tap();
    await phone.getByRole('button', { name: 'Leave' }).tap();
    await expect(phone.locator('.bt-row')).toHaveCount(2);
    expect((await find(stack, 'Vodka'))!.style, 'and left means not saved').toBeNull();
  });
});

test('a new bottle with a big phone photo goes on the shelf, can be hidden, and can be deleted', async ({ stack, open }) => {
  await fill(stack, [VODKA]);
  const phone = await open('/bottles/', { as: 'owner', device: 'phone' });
  // Noise, so it is heavy like a phone photo, with a made-up place inside. The API takes no more than 5 MB.
  const big = await sharp({ create: { width: 1800, height: 2400, channels: 3, background: '#c09050', noise: { type: 'gaussian', mean: 128, sigma: 60 } } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1' } }).jpeg({ quality: 100 }).toBuffer();
  expect(big.length, 'too heavy to be sent as it is').toBeGreaterThan(5 * 1024 * 1024);
  expect((await sharp(big).metadata()).exif, 'the test photo has location data to lose').toBeTruthy();

  await test.step('an empty form and a file that is no photo are explained', async () => {
    await phone.getByRole('button', { name: 'Add a bottle' }).tap();
    await expect(phone.getByLabel('Pours as')).toBeEnabled();
    await phone.getByRole('button', { name: 'Add bottle' }).tap();
    await expect(formError(phone)).toHaveText('Who makes it? Fill in the brand.');
    await phone.locator('#bt-photo').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('nope') });
    await expect(toast(phone, 'Could not read that photo. Try a JPEG or PNG.')).toBeVisible();
  });

  await test.step('fill it in and add it', async () => {
    await phone.locator('#bt-photo').setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: big });
    await expect(phone.locator('.bt-photo__pic img')).toHaveAttribute('src', /^blob:/);
    const form = phone.locator('.pm-edit');
    await form.getByLabel('Brand').fill('Test Co');
    await form.getByLabel('Name').fill('New Amaro');
    await form.getByLabel('Kind').selectOption({ label: 'Amari' });
    await form.getByLabel('How full is it?').selectOption({ label: 'A quarter full' });
    await phone.getByRole('button', { name: 'Add bottle' }).tap();
    await expect(toast(phone, 'Test Co New Amaro is on the shelf')).toBeVisible();
    await expect(level(phone, 'New Amaro', 'a quarter full')).toHaveAttribute('aria-pressed', 'true');
    expect(await find(stack, 'New Amaro')).toMatchObject({ kind: 'amaro', level_ml: 188, listed: true });
  });

  await test.step('the photo was made small and says nothing about where it was taken', async () => {
    const { photo } = (await find(stack, 'New Amaro'))!;
    const answer = await fetch(stack.url + photo!);
    expect(answer.status).toBe(200);
    const meta = await sharp(Buffer.from(await answer.arrayBuffer())).metadata();
    expect({ width: meta.width, height: meta.height, exif: meta.exif }).toEqual({ width: 750, height: 1000, exif: undefined });
  });

  const guest = await open('/shelf/', { as: 'customer', device: 'phone' });
  const onShelf = guest.locator('.niche', { hasText: 'New Amaro' });
  await test.step('guests see it, until the owner takes it off the page', async () => {
    await expect(onShelf).toBeVisible();
    await edit(phone, 'New Amaro');
    await phone.getByText('Show it on the shelf page').tap();
    await save(phone);
    await expect(row(phone, 'New Amaro')).toContainText('not on the shelf page');
    await guest.reload();
    await expect(guest.locator('.niche', { hasText: 'Vodka' })).toBeVisible();
    await expect(onShelf).toHaveCount(0);
  });

  await test.step('delete it, after a question', async () => {
    await edit(phone, 'New Amaro');
    await phone.getByRole('button', { name: 'Delete' }).tap();
    const dialog = phone.locator('dialog[open]');
    await expect(dialog).toContainText('Delete Test Co New Amaro?');
    expect(await find(stack, 'New Amaro'), 'not before yes').toBeTruthy();
    await dialog.getByRole('button', { name: 'Delete' }).tap();
    await expect(toast(phone, 'Test Co New Amaro deleted')).toBeVisible();
    await expect(phone.locator('.bt-row')).toHaveCount(1);
    expect(await find(stack, 'New Amaro')).toBeUndefined();
  });

  await test.step('a deleted bottle takes its photo along', async () => {
    // Through the API, with a photo nobody has opened: one that was looked at may stay in the cache for a day.
    const add = async (name: string) => { const b = await addBottle(stack, { brand: 'Test Co', name, kind: 'gin' }); return { id: b.id, photo: await addPhoto(stack, b.id, await drawing(1)) }; };
    const gone = await add('Gone');
    const kept = await add('Kept');
    expect((await stack.api(`/bottles/${gone.id}`, { method: 'DELETE', as: 'owner' })).status).toBe(200);
    expect((await bottles(stack)).map(b => b.name)).not.toContain('Gone');
    const status = async (photo: string) => (await fetch(stack.url + photo)).status;
    expect(await status(kept.photo)).toBe(200);
    expect(await status(gone.photo)).toBe(404);
  });
});

test('a guest can look at the shelf, and it gives nothing private away', async ({ stack, open }) => {
  const secret = { price_cents: 1234567, bought_on: '2025-12-30', upc: '012345678901', notes: 'SECRETNOTE', style: 'House pick', abv: 47.5 };
  const made = await fill(stack, [
    ...SHELF.map(b => ({ ...b, ...secret })),
    { brand: 'Finished', name: 'Empty One', kind: 'gin', level: 0 },
    { brand: 'Private', name: 'Hidden One', kind: 'gin', listed: false },
  ]);
  // All but the last of the ones on the page get a photo.
  for (const [n, b] of made.slice(0, 11).entries()) await addPhoto(stack, b.id, await drawing(n));
  const guest = await open('/shelf/#gin', { as: 'customer', device: 'phone' });
  const niches = guest.locator('.niche');

  await test.step('a guest sees every bottle that is there, by kind', async () => {
    await expect(niches).toHaveCount(12);
    await expect(guest.locator('.shelf')).not.toContainText(/Empty One|Hidden One/);
    await expect(niches.filter({ hasText: 'Juniper Lane' })).toContainText('House pick · 47.5%');
    await expect(guest.locator('[data-shelf-chips] a')).toHaveText(['Bourbon', 'Rye', 'Scotch', 'Gin', 'Vodka', 'Rum', 'Tequila', 'Mezcal', 'Liqueurs', 'Amari', 'Bitters']);
    await expect(guest.getByRole('heading', { name: 'Gin', exact: true }), 'a link to #gin opens at the gin').toBeInViewport();
    expect(await guest.evaluate(() => scrollY)).toBeGreaterThan(100);
    await expectNoSidewaysScroll(guest, 'the shelf on a phone');
  });

  await test.step('a name with markup in it is shown as text', async () => {
    await expect(niches.filter({ hasText: 'Mystery' }).locator('.niche__brand')).toHaveText('<b>Odd</b>');
    await expect(guest.locator('.shelf b')).toHaveCount(0);
  });

  await test.step('the photos load, and a bottle without one gets a drawing', async () => {
    for (const niche of await niches.all()) {
      const img = niche.locator('img');
      await img.scrollIntoViewIfNeeded(); // they load when they come into view
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      const odd = (await niche.innerText()).includes('Mystery');
      await expect(img).toHaveAttribute('src', odd ? '/img/bottle-placeholder.svg' : /\/bottle-photos\//);
    }
  });

  await test.step('no price, level, note, barcode or Bar Assistant link in what guests get', async () => {
    const shelf = await stack.api<Shelf>('/shelf', { as: 'customer' });
    expect(shelf.body.bottles).toHaveLength(12);
    for (const b of shelf.body.bottles) expect(Object.keys(b).sort()).toEqual(['abv', 'brand', 'kind', 'name', 'photo', 'style']);
    expect(Object.keys(shelf.body)).toEqual(['bottles']);
    expect(shelf.text).not.toMatch(/SECRET|1234567|012345678901|2025-12-30/);
  });

  await test.step('the full list stays with the owner', async () => {
    const page = await open('/bottles/', { as: 'staff' });
    await expect(page.locator('main')).toContainText('Owner only');
    await expect(page.locator('.bt-row')).toHaveCount(0);
    const { id } = made[0]!;
    for (const as of ['staff', 'friend', 'customer', undefined] as (Role | undefined)[]) {
      const refused = as ? 403 : 401;
      const who = as ?? 'nobody';
      expect((await stack.api('/bottles', { as })).status, `reading as ${who}`).toBe(refused);
      expect((await stack.api(`/bottles/${id}/level`, { method: 'POST', as, body: { level: 0 } })).status, `changing a level as ${who}`).toBe(refused);
      expect((await stack.api(`/bottles/${id}`, { method: 'DELETE', as })).status, `deleting as ${who}`).toBe(refused);
    }
    expect((await bottles(stack)).find(b => b.id === id)).toMatchObject({ level_ml: null });
  });

  await test.step('when the shelf can not be loaded it says so, and Try again works', async () => {
    await guest.route('**/api/v2/shelf', r => r.abort());
    await guest.reload();
    await expect(guest.locator('.shelf')).toContainText('Could not load the shelf');
    await guest.unroute('**/api/v2/shelf');
    await guest.getByRole('button', { name: 'Try again' }).tap();
    await expect(niches).toHaveCount(12);
  });
});

test('signed out there is no shelf: no link to it, no bottles, and no photos', async ({ stack, open }) => {
  const [vodka] = await fill(stack, [VODKA, RYE]);
  const photo = await addPhoto(stack, vodka!.id, await drawing(1));
  const links = (page: Page) => page.locator('a[href="/shelf/"]');
  const niches = (page: Page) => page.locator('.niche');
  const signOut = async (page: Page) => {
    await page.locator('[data-account-toggle]').tap();
    await page.getByRole('button', { name: 'Sign out' }).tap();
  };
  const visitor = await open('/', { device: 'phone' });
  const asked: string[] = [];
  visitor.on('request', r => { if (/\/api\/v2\/(shelf|bottle)/.test(r.url())) asked.push(r.url()); });

  await test.step('the link is in the menu and the footer, but nobody signed out sees it', async () => {
    await expect(links(visitor)).toHaveCount(2);
    for (const link of await links(visitor).all()) await expect(link).toBeHidden();
    await expect(visitor.locator('.main-nav a:visible')).toHaveText(['Tonight', 'Cocktails', 'Find', 'Create', 'About']);
  });

  await test.step('the address itself only asks to sign in, and search engines are told to skip it', async () => {
    await visitor.goto('/shelf/', { waitUntil: 'networkidle' });
    await expect(visitor.locator('main')).toContainText('Sign in to see the shelf');
    await expect(niches(visitor)).toHaveCount(0);
    expect(asked, 'it does not even ask for the bottles').toEqual([]);
    await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(await (await fetch(`${stack.url}/sitemap-0.xml`)).text()).not.toMatch(/\/(shelf|stock)/);
  });

  await test.step('the API tells nothing either', async () => {
    const r = await stack.api('/shelf');
    expect([r.status, r.body.code]).toEqual([401, 'login_required']);
    expect(r.text).not.toMatch(/Polar|Vodka/);
    const status = async (path: string) => (await fetch(stack.url + path)).status;
    expect(photo, 'it carries a pass').toMatch(/\/bottle-photos\/[^/]+\/[0-9a-f]{40}$/);
    expect(await status(photo), 'the address a signed-in person gets').toBe(200);
    expect(await status(photo.slice(0, photo.lastIndexOf('/'))), 'the address from when the shelf was public').toBe(404);
  });

  await test.step('the guest password brings the bottles and the links, without a reload', async () => {
    await visitor.locator('main').getByRole('button', { name: 'Sign in' }).tap();
    await visitor.locator('#signin-password').fill(PASSWORDS.customer);
    await visitor.keyboard.press('Enter');
    await expect(niches(visitor)).toHaveCount(2);
    for (const link of await links(visitor).all()) await expect(link).toBeVisible();
    await expect(visitor.locator('.main-nav a[aria-current="page"]')).toHaveText('Shelf');
    await expectNoSidewaysScroll(visitor, 'the shelf with its link on a phone');
  });

  await test.step('signing out takes them away at once', async () => {
    await signOut(visitor);
    await expect(visitor.locator('main')).toContainText('Sign in to see the shelf');
    await expect(niches(visitor)).toHaveCount(0);
    await expect(visitor.locator('[data-shelf-chips]')).toBeHidden();
    for (const link of await links(visitor).all()) await expect(link).toBeHidden();
  });

  await test.step('bottles that arrive after signing out are not shown', async () => {
    let answer = () => {};
    const held = new Promise<void>(go => { answer = go; });
    await visitor.route('**/api/v2/shelf', async r => { await held; await r.continue(); });
    const waiting = visitor.waitForRequest('**/api/v2/shelf');
    await signIn(visitor, 'customer');
    await waiting;
    await signOut(visitor);
    const arrived = visitor.waitForResponse('**/api/v2/shelf');
    answer();
    expect((await arrived).status()).toBe(200);
    await visitor.waitForTimeout(300);
    await expect(visitor.locator('main')).toContainText('Sign in to see the shelf');
    await expect(niches(visitor)).toHaveCount(0);
  });

  await test.step('everybody with a password sees it', async () => {
    for (const as of ['customer', 'friend', 'staff', 'owner'] as Role[]) {
      const page = await open('/', { as });
      await page.locator('.main-nav').getByRole('link', { name: 'Shelf' }).click();
      await expect(niches(page), as).toHaveCount(2);
    }
  });

  await test.step('a login the bar no longer takes: it asks to sign in again', async () => {
    const page = await open('/', { as: 'customer' });
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.includes('session'))!;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), token: 'old.old.old' }));
    });
    await page.goto('/shelf/');
    await expect(page.locator('#signin-dialog')).toBeVisible();
    await page.locator('#signin-password').fill(PASSWORDS.customer);
    await page.keyboard.press('Enter');
    await expect(niches(page)).toHaveCount(2);
  });
});

test('with Bar Assistant down the shelf still works and levels can still be saved', async ({ stack, open }) => {
  stack.ba.down = true;
  await addBottle(stack, { brand: 'Juniper Lane', name: 'London Dry', kind: 'gin', level: null });
  await addBottle(stack, { brand: 'Polar', name: 'Vodka', kind: 'vodka', level: null });

  const guest = await open('/shelf/', { as: 'customer', device: 'phone' });
  await expect(guest.locator('.niche')).toHaveCount(2);

  const phone = await open('/bottles/', { as: 'owner', device: 'phone' });
  await expect(phone.locator('main')).toContainText('Bar Assistant can\'t be reached. Levels still save, but stock isn\'t checked.');
  await level(phone, 'Juniper Lane', 'half full').tap();
  await expect(phone.locator('[data-count]')).toHaveText('2 bottles, 1 counted');
  expect((await find(stack, 'London Dry'))!.level_ml).toBe(375);

  await row(phone, 'Juniper Lane').locator('.bt-row__name a').tap();
  await expect(phone.locator('#bt-link-hint')).toHaveText('Bar Assistant can\'t be reached, so this can\'t be changed right now.');
  await expect(phone.getByLabel('Pours as')).toBeDisabled();
  await phone.getByLabel('Unopened spares').fill('2');
  await save(phone);
  await expect(row(phone, 'Juniper Lane')).toContainText('2 spares');
});
