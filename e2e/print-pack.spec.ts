// The print pack (/print/): menu cards and QR cards for the tables, and a prep sheet for the owner.
// Page counts are checked on the PDF Chromium makes. How Safari and a real printer lay the page out stays a check on a
// real iPad.
import qrcode from 'qrcode-generator';
import { scanAddress } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, signIn, test, type Page, type Stack } from './support/test.ts';

interface Party { id: string; slug: string; name: string }
interface PartyInput {
  name: string; slug: string; tagline?: string; kind?: 'party' | 'season'; theme?: 'house' | 'spring' | 'summer' | 'fall' | 'winter' | 'nye' | 'tiki' | 'spooky';
  starts_on?: string; ends_on?: string; listed?: boolean;
  sections?: { name: string; items: { slug: string; blurb: string | null }[] }[];
}

/** The owner builds a party menu ahead of time. */
async function createParty(stack: Stack, body: PartyInput): Promise<Party> {
  const r = await stack.api<{ party: Party }>('/parties', { method: 'POST', as: 'owner', body });
  expect(r.status, r.text).toBe(201);
  return r.body.party;
}

// The same New Year's Eve party as the site's mock (mock/parties.mjs).
const NYE: PartyInput = {
  name: "New Year's Eve", slug: 'nye-2026', tagline: 'Count it down with us. Bubbles at midnight.', theme: 'nye',
  starts_on: '2026-12-31', listed: true,
  sections: [
    { name: 'Before midnight', items: [{ slug: 'final-ward', blurb: 'Rye, sharp and herbal. The warm-up act.' }, { slug: 'painkiller', blurb: null }] },
    { name: 'After midnight', items: [{ slug: 'corpse-reviver-2', blurb: 'For the first bad idea of the year.' }] },
  ],
};

const sheet = (page: Page) => page.locator('.pk-sheet');
const drinkNames = (page: Page) => sheet(page).locator('.pk-drink h3');
const notes = (page: Page) => page.locator('[data-pk-notes]');
/** Pick what to print, the way a person does: the visible box, not the hidden radio button in it. */
const pickSheet = (page: Page, name: 'Menu card' | 'Table tent' | 'QR cards' | 'Prep sheet') =>
  page.locator('.pk-tab', { hasText: name }).click();

/** The one QR code with this address under it, and the drawing itself says the same (not only its label). */
async function expectQrCode(page: Page, address: string, count: number): Promise<void> {
  const codes = sheet(page).getByRole('img', { name: `QR code for ${address}`, exact: true });
  await expect(codes).toHaveCount(count);
  const qr = qrcode(0, 'M');
  qr.addData(address);
  qr.make();
  const size = qr.getModuleCount();
  const dark = Array.from({ length: size * size }, (_, i) => (qr.isDark(Math.floor(i / size), i % size) ? '#' : '.')).join('');
  // Read back from the drawing: "M<x> <y>" for every dark square, with a white margin of 4 around it.
  const drawn = await codes.locator('path').evaluateAll((paths, n) => paths.map(p => {
    const on = new Set([...p.getAttribute('d')!.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(m => (Number(m[2]) - 4) * n + Number(m[1]) - 4));
    return Array.from({ length: n * n }, (_, i) => (on.has(i) ? '#' : '.')).join('');
  }), size);
  expect(drawn, `the squares drawn for ${address}`).toEqual(Array(count).fill(dark));
}

interface Printed { pages: number; sizes: string[]; cutOff: string[] }
/** "Print" to a PDF: how many pages, how big, and what did not fit on the paper. */
async function printed(page: Page): Promise<Printed> {
  // The logo has to be in before the page goes to the printer.
  await expect.poll(() => page.evaluate(() => [...document.images].every(i => i.complete))).toBe(true);

  // A sheet hides what sticks out of it, so a drink that does not fit is lost without adding a page. Look for those.
  await page.emulateMedia({ media: 'print' });
  const cutOff = await page.locator('.pk-unit, .pk-scan').evaluateAll(blocks => blocks.filter(b => {
    const room = b.closest('.pk-room, .pk-card, .pk-panel')!.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    return r.height === 0 || r.top < room.top - 1 || r.bottom > room.bottom + 1 || r.left < room.left - 1 || r.right > room.right + 1;
  }).map(b => b.textContent ?? ''));
  await page.emulateMedia({ media: null });

  // Chromium writes each page into the file as a readable /Type /Page object.
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const pages = pdf.match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
  // The file also says how many pages it has. If the two disagree, this way of counting has stopped working.
  const total = Math.max(0, ...[...pdf.matchAll(/\/Count\s+(\d+)/g)].map(m => Number(m[1])));
  expect(pages, 'pages counted in the PDF and the number the PDF gives itself').toBe(total);
  return { pages, sizes: [...new Set([...pdf.matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map(m => m[1]!.trim()))], cutOff };
}
/** What printed() should give: letter paper (8.5 x 11 inches, in points) with nothing cut off. */
const onLetter = (pages: number): Printed => ({ pages, sizes: ['0 0 612 792'], cutOff: [] });

test('only the people behind the bar get the print pack, and only the owner gets the prep sheet', async ({ stack, open }) => {
  await createParty(stack, NYE);

  await test.step('signed out: asked to sign in', async () => {
    const page = await open('/print/');
    await expect(page.locator('[data-pk]')).toContainText('Sign in with the owner or staff password.');
    await expect(sheet(page)).toHaveCount(0);
  });

  await test.step('friends and guests are turned away', async () => {
    for (const as of ['friend', 'customer'] as const) {
      const page = await open('/print/?m=nye-2026&sheet=prep', { as });
      await expect(page.locator('[data-pk]'), as).toContainText('For the people behind the bar');
      await expect(sheet(page), as).toHaveCount(0);
    }
  });

  await test.step('staff get the cards but no prep sheet, even from its link', async () => {
    const page = await open('/print/?sheet=prep', { as: 'staff' });
    await expect(page.locator('.pk-sheet.pk-menu')).toHaveCount(1);
    await expect(page.locator('.pk-tab strong')).toHaveText(['Menu card', 'Table tent', 'QR cards']);
    // The list of parties is owner only, so the page must not even ask for it as staff.
    const asked: string[] = [];
    page.on('request', r => asked.push(new URL(r.url()).pathname));
    await page.goto('/print/?m=nye-2026&sheet=prep');
    await expect(sheet(page).locator('.pk-title')).toHaveText("New Year's Eve");
    await expect(page.locator('.pk-sheet.pk-prep')).toHaveCount(0);
    expect(asked).toContain('/api/v2/parties/nye-2026/menu');
    expect(asked).not.toContain('/api/v2/parties');
  });
});

test('the guest password goes on the paper and nowhere else', async ({ stack, open }) => {
  await createParty(stack, NYE);
  const page = await open('/print/?m=nye-2026&sheet=qr', { as: 'owner' });
  const sent: string[] = [];
  page.on('request', r => sent.push(`${r.url()} ${r.postData() ?? ''} ${JSON.stringify(r.headers())}`));
  const box = page.getByLabel('Guest password');
  const onPaper = sheet(page).locator('.pk-scan__url');

  await test.step('scanning needs none, so all four cards only have it next to the address, once it is typed', async () => {
    await expect(sheet(page).locator('.pk-scan__pass')).toHaveText(Array(4).fill('No password needed'));
    await expect(onPaper).toHaveText(Array(4).fill('Or go to streeter.cc/menu and ask at the bar for the password'));
    await box.fill('Zanzibar7');
    await expect(onPaper).toHaveText(Array(4).fill('Or go to streeter.cc/menu, password Zanzibar7'));
  });

  await test.step('the table tent has it too, and one QR code that opens this party', async () => {
    await pickSheet(page, 'Table tent');
    await expect(onPaper).toHaveText('Or go to streeter.cc/menu, password Zanzibar7');
    await expectQrCode(page, await scanAddress(stack, 'nye-2026'), 1);
  });

  await test.step('it is not stored, sent or in the address, and a reload forgets it', async () => {
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href, document.title]));
    expect(kept).toContain('streeters.session.v1'); // the login is in there, so the storage really was read
    expect(kept).not.toContain('Zanzibar');
    await page.reload();
    await expect(box).toHaveValue('');
    await expect(onPaper).toHaveText('Or go to streeter.cc/menu and ask at the bar for the password');
    expect(sent.length, 'requests seen').toBeGreaterThan(0);
    expect(sent.filter(r => r.includes('Zanzibar'))).toEqual([]);
  });

  await test.step('signing out clears the sheet, and the next person does not find the password', async () => {
    await box.fill('Zanzibar7');
    await expect(onPaper).toContainText('Zanzibar7');
    await page.locator('[data-account-toggle]').click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('[data-pk]')).toContainText('For the people behind the bar');
    await expect(page.locator('body')).not.toContainText('Zanzibar7');
    await signIn(page, 'staff');
    await expect(onPaper).toHaveText('Or go to streeter.cc/menu and ask at the bar for the password');
    await expect(box).toHaveValue('');
  });
});

test('the menu card names drinks and ingredients, never amounts, method or glass', async ({ stack, open }) => {
  const party = await createParty(stack, NYE);
  // The page gets the owner's copy of the menu, with amounts in it. Without this the check below would prove nothing.
  const full = await stack.api('/parties/nye-2026/menu', { as: 'owner' });
  expect(full.text).toMatch(/"amount":0\.75/);
  expect(full.text).toContain('Coupe');

  const page = await open('/parties/', { as: 'owner' });
  const switches = (name: string) => page.locator('.pk-options').getByRole('switch', { name });

  await test.step('the party list has a Print link that opens this party', async () => {
    await page.locator('.pm-row', { hasText: "New Year's Eve" }).getByRole('link', { name: 'Print' }).click();
    await expect(page).toHaveURL(/\/print\/\?m=nye-2026$/);
    await expect(sheet(page)).toHaveCount(1);
  });

  await test.step('what is on the card', async () => {
    await expect(sheet(page).locator('.pk-title')).toHaveText("New Year's Eve");
    await expect(sheet(page).locator('.pk-date')).toHaveText('Thursday, December 31');
    await expect(sheet(page).locator('.pk-drink h2')).toHaveText(['Before midnight', 'After midnight']);
    await expect(drinkNames(page)).toHaveText(['Final Ward', 'Painkiller', 'Corpse Reviver #2']);
    await expect(sheet(page).locator('.pk-desc').first()).toHaveText('Rye, sharp and herbal. The warm-up act.');
    await expect(sheet(page).locator('.pk-ing').first()).toHaveText('Rittenhouse Rye Whiskey, Green Chartreuse, Maraschino Liqueur, Lemon Juice');
    expect(await sheet(page).innerText()).not.toMatch(/\boz\b|\bml\b|dash|0\.75|shake|coupe|highball|nutmeg/i);
  });

  await test.step('descriptions and ingredients can be left off', async () => {
    await switches('Descriptions').click();
    await expect(sheet(page).locator('.pk-desc')).toHaveCount(0);
    await expect(sheet(page).locator('.pk-ing')).toHaveCount(3);
    await switches('Ingredients').click();
    await expect(sheet(page).locator('.pk-ing')).toHaveCount(0);
    await expect(drinkNames(page)).toHaveCount(3);
  });

  await test.step('the Menu box switches to another party or to tonight\'s menu, and the QR code goes with it', async () => {
    await createParty(stack, { name: 'Tiki Night', slug: 'tiki', theme: 'tiki', starts_on: '2027-07-03', ends_on: '2027-07-04', sections: [{ name: 'Rum', items: [{ slug: 'painkiller', blurb: null }] }] });
    await page.goto('/print/?m=nye-2026&sheet=qr');
    const menu = page.getByRole('combobox', { name: 'Menu' });
    await expectQrCode(page, await scanAddress(stack, 'nye-2026'), 4);
    await expect(notes(page)).toBeEmpty();

    await menu.selectOption({ label: 'Tiki Night' });
    await expect(sheet(page).locator('.pk-title')).toHaveText(Array(4).fill('Tiki Night'));
    await expect(sheet(page).locator('.pk-date').first()).toHaveText('Jul 3 - Jul 4');
    await expectQrCode(page, await scanAddress(stack, 'tiki'), 4);
    await expect(notes(page), 'guests can\'t see this party yet').toContainText('This menu is hidden, so the code opens nothing until you switch it on');

    await menu.selectOption({ label: "Tonight's menu" });
    await expect(sheet(page).locator('.pk-title')).toHaveText(Array(4).fill("Tonight's menu"));
    await expectQrCode(page, await scanAddress(stack), 4);
    await expect(notes(page)).toBeEmpty();
    expect(new URL(page.url()).search, 'the address follows the choice').toBe('?sheet=qr');
  });

  await test.step('a deleted party says so and offers tonight\'s menu', async () => {
    expect((await stack.api(`/parties/${party.id}`, { method: 'DELETE', as: 'owner' })).status).toBe(200);
    await page.goto('/print/?m=nye-2026');
    await expect(page.locator('[data-pk]')).toContainText('That menu is gone');
    await page.getByRole('button', { name: "Use tonight's menu" }).click();
    await expect(sheet(page).locator('.pk-title').first()).toHaveText("Tonight's menu");
    expect(new URL(page.url()).search).toBe('');
  });
});

test('the prep sheet adds up the shopping for the whole night', async ({ stack, open }) => {
  await createParty(stack, NYE);
  const page = await open('/print/?m=nye-2026&sheet=prep', { as: 'owner' });
  const line = (name: string) => sheet(page).locator('.pk-line', { has: page.locator('.pk-line__name', { hasText: name }) }).first();
  const amount = (name: string) => line(name).locator('.pk-line__amt');
  const buy = (name: string) => line(name).locator('.pk-line__buy');
  const stats = sheet(page).locator('.pk-stats > div');
  const guests = page.getByRole('spinbutton', { name: 'Guests' });
  const each = page.getByRole('spinbutton', { name: 'Drinks each' });
  const share = (name: string) => page.getByLabel(`How many ${name}`);
  const split = async () => Promise.all(['Final Ward', 'Painkiller', 'Corpse Reviver #2'].map(n => share(n).inputValue()));

  // 12 guests x 3 drinks = 36, so 12 of each of the three drinks. From mock/cocktails.json:
  //   Green Chartreuse  Final Ward 0.75 oz                        12 x 0.75 = 9 oz, 1 bottle
  //   overproof rum     Painkiller 1.5 oz                         12 x 1.5 = 18 oz, 1 bottle
  //   pineapple juice   Painkiller 4 oz                           12 x 4 = 48 oz = 1440 ml (30 ml to the ounce)
  //   lemon juice       Final Ward 0.75, Corpse Reviver 0.75 oz   24 x 0.75 = 18 oz, at 1.25 oz a lemon 14.4: 15 lemons
  //   orange juice      Painkiller 0.75 oz                        12 x 0.75 = 9 oz, at 2.5 oz an orange 3.6: 4 oranges
  //   lime juice        Painkiller 0.25 oz                        12 x 0.25 = 3 oz, at 0.75 oz a lime: 4 limes
  //   bottles           rye, Chartreuse, maraschino, 2 rums, gin, Lillet, Cointreau, absinthe: 9, one of each
  await test.step('12 of each drink for 12 guests having 3', async () => {
    await expect(stats).toHaveText(['36drinks (12 guests x 3)', '9bottles', '15lemons', '4oranges', '4limes']);
    await expect(amount('Green Chartreuse')).toHaveText('9 oz');
    await expect(buy('Green Chartreuse')).toHaveText('1 bottle');
    await expect(amount('Overproof Rum')).toHaveText('18 oz');
    await expect(amount('Lemon Juice')).toHaveText('18 oz');
    await expect(amount('Pineapple Juice')).toHaveText('48 oz');
    await expect(buy('Pineapple Juice')).toHaveText('1440 ml');
  });

  await test.step('setting one drink by hand: the others share what is left', async () => {
    await page.getByText('Set how many of each drink').click();
    expect(await split()).toEqual(['12', '12', '12']);
    await share('Final Ward').fill('20');
    await expect.poll(split).toEqual(['20', '8', '8']);
    await expect(amount('Green Chartreuse')).toHaveText('15 oz'); // 20 x 0.75
    await expect(stats.nth(2)).toHaveText('17lemons'); // 28 x 0.75 / 1.25 = 16.8
    await share('Final Ward').fill('');
    await share('Final Ward').blur();
    await expect.poll(split).toEqual(['12', '12', '12']);
    await expect(amount('Green Chartreuse')).toHaveText('9 oz');
  });

  await test.step('a very big party still adds up', async () => {
    await guests.fill('200');
    await each.fill('20');
    // 4000 drinks over three: 1334, 1333, 1333. 1334 x 0.75 = 1000.5 oz = 30015 ml, just over 40 bottles.
    await expect.poll(split).toEqual(['1334', '1333', '1333']);
    await expect(amount('Green Chartreuse')).toHaveText('1000.5 oz');
    await expect(buy('Green Chartreuse')).toHaveText('41 bottles');
  });

  await test.step('0 guests is refused and put back in range', async () => {
    await guests.fill('0');
    await expect(guests).toHaveAttribute('aria-invalid', 'true');
    await expect(stats.first(), 'the sheet keeps the last good number').toHaveText('4000drinks (200 guests x 20)');
    await guests.blur();
    await expect(guests).toHaveValue('1');
    await expect(stats.first()).toHaveText('20drinks (1 guest x 20)');
  });
});

test('no menu to print: the page says why and does not offer to print a blank sheet', async ({ stack, open }) => {
  stack.ba.menu = [];
  stack.ba.down = true;
  const page = await open('/print/', { as: 'owner' });

  await test.step('Bar Assistant is off: a message and a way to try again', async () => {
    await expect(page.locator('.state--error')).toContainText('Could not load the menu');
    await expect(sheet(page)).toHaveCount(0);
  });

  await test.step('it is back, but tonight\'s menu has no drinks', async () => {
    stack.ba.down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(notes(page)).toHaveText('There are no drinks on this menu yet.');
    await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeDisabled();
    await expect(sheet(page)).toHaveCount(0);
  });
});

test('code in a drink or party name is printed as plain text', async ({ stack, open }) => {
  const evil = '"><img src=x onerror=window.pwned=1>';
  const drink = stack.ba.cocktail('final-ward');
  drink.name = drink.garnish = evil;
  drink.glass = { id: 9, name: evil };
  drink.ingredients[0] = { ...drink.ingredients[0]!, ingredient: { id: stack.ba.ingredient(evil).id, name: evil }, amount: 1, units: evil };
  await createParty(stack, { name: evil, slug: 'evil', tagline: evil, theme: 'nye', sections: [{ name: evil, items: [{ slug: 'final-ward', blurb: evil }] }] });

  const page = await open('/print/?m=evil', { as: 'owner' });
  const stayedText = async (what: string) => {
    expect(await page.locator('img[src="x"]').count(), `${what}: the name became a picture`).toBe(0);
    expect(await page.evaluate(() => 'pwned' in window), `${what}: the name ran as code`).toBe(false);
  };

  await expect(sheet(page).locator('.pk-title')).toHaveText(evil);
  await expect(sheet(page).locator('.pk-tagline')).toHaveText(evil);
  await expect(sheet(page).locator('.pk-drink h2')).toHaveText(evil);
  await expect(drinkNames(page)).toHaveText(evil);
  await expect(sheet(page).locator('.pk-desc')).toHaveText(evil);
  await expect(sheet(page).locator('.pk-ing')).toHaveText(`${evil}, Green Chartreuse, Maraschino Liqueur, Lemon Juice`);
  await stayedText('menu card');

  await pickSheet(page, 'Table tent');
  await expect(sheet(page).locator('.pk-title')).toHaveText([evil, evil]);
  await stayedText('table tent');

  await pickSheet(page, 'QR cards');
  await expect(sheet(page).locator('.pk-title')).toHaveText([evil, evil, evil, evil]);
  await stayedText('QR cards');

  await pickSheet(page, 'Prep sheet');
  await expect(sheet(page).locator('h1')).toHaveText(`${evil}: prep sheet`);
  // The unit is not one the page knows, so the amount is shown as it was written: 36 of them.
  await expect(sheet(page).locator('.pk-line', { hasText: '36 ' }).locator('.pk-line__amt')).toHaveText(`36 ${evil}`);
  await expect(sheet(page).locator('.pk-line').last()).toHaveText(`36${evil} - ${evil} - garnish: ${evil}`);
  await stayedText('prep sheet');
});

test('every sheet fits its letter paper, with no blank or extra pages', async ({ stack, open }) => {
  await createParty(stack, NYE);
  // The hardest menu there is: every drink the bar knows, each with a blurb close to the longest allowed.
  const long = 'A bright and slightly dangerous mix of smoke, citrus and honey that tastes like the last hour of a very good party with old friends.';
  const slugs = stack.ba.cocktails.map(c => c.slug);
  const items = (from: number, to?: number) => slugs.slice(from, to).map(slug => ({ slug, blurb: long }));
  await createParty(stack, {
    name: 'Everything', slug: 'big', theme: 'nye', listed: true, tagline: long,
    sections: [{ name: 'First half', items: items(0, 11) }, { name: 'Second half', items: items(11) }],
  });
  const page = await open('/print/?m=nye-2026', { as: 'owner' });

  await test.step('the New Year\'s Eve party', async () => {
    await expect(drinkNames(page)).toHaveCount(3);
    expect.soft(await printed(page), 'menu card').toEqual(onLetter(1));

    await pickSheet(page, 'Table tent');
    await page.getByLabel('Guest password').fill('YourPassword');
    await expect(drinkNames(page)).toHaveCount(3);
    expect.soft(await printed(page), 'table tent').toEqual(onLetter(1));

    await pickSheet(page, 'QR cards');
    await expect(sheet(page).locator('.pk-card')).toHaveCount(4);
    expect.soft(await printed(page), 'four QR cards').toEqual(onLetter(1));
    await page.getByRole('radio', { name: 'One big sign', exact: true }).check();
    await expect(sheet(page).locator('.pk-card')).toHaveCount(1);
    expect.soft(await printed(page), 'one big QR sign').toEqual(onLetter(1));

    await pickSheet(page, 'Prep sheet');
    await expect(sheet(page).locator('.pk-line').first()).toBeVisible();
    expect.soft(await printed(page), 'prep sheet').toEqual(onLetter(1));
  });

  await test.step('the Print button prints, and only the sheet goes on the paper', async () => {
    // The real print window can't be driven from a test, so note the call instead.
    await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printed = 'yes'; }; });
    await page.getByRole('button', { name: 'Print', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
    await page.emulateMedia({ media: 'print' });
    await expect(sheet(page)).toBeVisible();
    for (const part of ['.site-header', '.site-footer', '[data-pk-head]', '.pk-side']) await expect(page.locator(part)).toBeHidden();
    await page.emulateMedia({ media: null });
  });

  await test.step('a party with every drink and long blurbs: a second page instead of tiny type, and the page says so', async () => {
    await page.goto('/print/?m=big');
    await expect(notes(page)).toHaveText('This menu needs 2 pages at a readable size. Turn off descriptions to get it onto one.');
    await expect(drinkNames(page)).toHaveText(stack.ba.cocktails.map(c => c.name)); // each drink once, in order, over both pages
    expect.soft(await printed(page), 'menu card with blurbs').toEqual(onLetter(2));
    await page.getByRole('switch', { name: 'Descriptions' }).click();
    await expect(notes(page)).toBeEmpty();
    await expect(drinkNames(page)).toHaveCount(slugs.length);
    expect.soft(await printed(page), 'menu card without blurbs').toEqual(onLetter(1));
    await page.getByRole('switch', { name: 'Descriptions' }).click();

    await pickSheet(page, 'Table tent');
    // Half a page can't hold the blurbs, so they are dropped rather than printed too small, and the page says so.
    await expect(notes(page)).toContainText(/Half a page is too small for everything on this menu, so the descriptions( and ingredients)? are left off/);
    await expect(sheet(page).locator('.pk-desc')).toHaveCount(0);
    await expect(drinkNames(page)).toHaveCount(slugs.length);
    expect.soft(await printed(page), 'table tent').toEqual(onLetter(1));

    await pickSheet(page, 'QR cards');
    await expect(sheet(page).locator('.pk-card')).toHaveCount(4);
    expect.soft(await printed(page), 'QR cards').toEqual(onLetter(1));

    await pickSheet(page, 'Prep sheet');
    await expect(notes(page)).toHaveText('This one needs 2 pages.');
    expect.soft(await printed(page), 'prep sheet').toEqual(onLetter(2));
  });

  await test.step('printed from a phone', async () => {
    const phone = await open('/print/?m=nye-2026', { as: 'owner', device: 'phone' });
    await expect(drinkNames(phone)).toHaveCount(3);
    await expectNoSidewaysScroll(phone, 'the print pack on a phone');
    expect.soft(await printed(phone), 'menu card from a phone').toEqual(onLetter(1));
  });
});

test('the other looks fit their paper too: tonight\'s menu, tiki, spooky and the four seasons', async ({ stack, open }) => {
  const slugs = stack.ba.cocktails.map(c => c.slug);
  const drinks = (from: number, to: number, blurb: string | null) => slugs.slice(from, to).map(slug => ({ slug, blurb }));
  await createParty(stack, {
    name: 'Tiki Night on the Back Porch with Everyone', slug: 'tiki', theme: 'tiki', tagline: 'Shoes optional.',
    starts_on: '2027-07-03', ends_on: '2027-07-04', sections: [{ name: 'Rum', items: drinks(0, 10, null) }],
  });
  for (const theme of ['spring', 'summer', 'fall', 'winter'] as const) {
    await createParty(stack, { kind: 'season', name: `Drinks for ${theme}`, slug: theme, theme, listed: true, sections: [{ name: 'Warm', items: drinks(0, 8, 'Warm hands.') }] });
  }
  await createParty(stack, { name: 'Fright Night', slug: 'spooky', theme: 'spooky', listed: true, sections: [{ name: 'Boo', items: drinks(3, 9, null) }] });

  const page = await open('/print/', { as: 'owner' });
  for (const [look, query, count] of [['house', '', null], ['tiki', 'm=tiki&', 10], ['spooky', 'm=spooky&', 6],
    ['spring', 'm=spring&', 8], ['summer', 'm=summer&', 8], ['fall', 'm=fall&', 8], ['winter', 'm=winter&', 8]] as const) {
    await test.step(look === 'house' ? 'tonight\'s menu' : look, async () => {
      for (const [name, key] of [['menu card', 'menu'], ['table tent', 'fold'], ['QR cards', 'qr']] as const) {
        await page.goto(`/print/?${query}sheet=${key}`);
        await expect(sheet(page)).toHaveCount(1);
        await expect(sheet(page)).toHaveClass(new RegExp(`\\bpk-${look}\\b`));
        if (key === 'qr') await expect(sheet(page).locator('.pk-card')).toHaveCount(4);
        else if (count) await expect(drinkNames(page)).toHaveCount(count);
        else await expect(drinkNames(page).first()).toBeVisible();
        expect.soft(await printed(page), `${look}: ${name}`).toEqual(onLetter(1));
      }
    });
  }
});

test('QR cards for "Tonight\'s menu" can stay on the bar all year: they never carry the season\'s name', async ({ stack, open }) => {
  const winter = await createParty(stack, { kind: 'season', name: 'Winter', slug: 'winter', theme: 'winter', sections: [{ name: 'Warm', items: [{ slug: 'final-ward', blurb: null }] }] });
  expect((await stack.api(`/parties/${winter.id}/live`, { method: 'POST', as: 'owner', body: { live: true } })).status).toBe(200);
  const titles = (page: Page) => sheet(page).locator('.pk-title');

  const page = await open('/print/?sheet=qr', { as: 'owner' });
  await expect(titles(page)).toHaveText(Array(4).fill("Tonight's menu"));
  await expect(sheet(page)).toHaveClass(/\bpk-house\b/);
  await expectQrCode(page, await scanAddress(stack), 4);
  await pickSheet(page, 'Menu card'); // this one lists the drinks, so it is Winter's
  await expect(titles(page)).toHaveText('Winter');
  await expect(sheet(page)).toHaveClass(/\bpk-winter\b/);

  await page.goto('/print/?m=winter&sheet=qr'); // and so are the cards for Winter's own code
  await expect(titles(page)).toHaveText(Array(4).fill('Winter'));
  await expectQrCode(page, await scanAddress(stack, 'winter'), 4);
});
