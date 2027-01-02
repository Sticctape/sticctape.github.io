// The QR code on a card signs the guest's phone in. A phone's camera opens the address, so that is what these tests do;
// that the drawing on the card holds this address is in print-pack.spec.ts.
import { createHash } from 'node:crypto';
import { openBar, scanAddress } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, PASSWORDS, signIn, test, type Page, type Role, type Stack } from './support/test.ts';

/** What the camera opens, on this test's own server. */
const scanned = async (stack: Stack, slug?: string) => (await scanAddress(stack, slug)).replace('https://streeter.cc', '');
const passwordBox = (page: Page) => page.locator('#signin-password');
const role = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('streeters.session.v1') ?? 'null') as { role: Role } | null)?.role ?? null);
const change = async (stack: Stack, body: object) => expect((await stack.api('/guest-link', { method: 'POST', as: 'owner', body })).status).toBe(200);
const says = (page: Page, text: string) => expect(page.locator('.toasts')).toContainText(text);
const OLD_CARD = "This card can't sign you in any more. Type the password, or ask at the bar.";

async function newYears(stack: Stack) {
  const { body } = await stack.api<{ party: { id: string } }>('/parties', {
    method: 'POST', as: 'owner', body: { name: "New Year's Eve", slug: 'nye', theme: 'nye', sections: [{ name: 'Tonight', items: [{ slug: 'final-ward', blurb: null }] }] },
  });
  expect((await stack.api(`/parties/${body.party.id}/live`, { method: 'POST', as: 'owner', body: { live: true } })).status).toBe(200);
}

test('a guest scans a card and orders without typing a password', async ({ stack, open }) => {
  await openBar(stack);
  await newYears(stack);
  const address = await scanned(stack, 'nye');
  const phone = await open(address, { device: 'phone' });
  const everything: string[] = [];
  phone.on('request', r => everything.push(r.url()));

  await test.step('signed in as a guest, on the menu of the card, and nothing asks for a password', async () => {
    await says(phone, 'Signed in as guest.');
    await expect(phone.locator('[data-menu-title]')).toHaveText("New Year's Eve");
    await expect(passwordBox(phone)).toBeHidden();
    expect(await role(phone)).toBe('customer');
  });

  await test.step('the code is gone from the address bar, and Back does not bring it back', async () => {
    expect(new URL(phone.url()).hash).toBe('');
    await phone.goto('/orders/');
    await phone.goBack();
    expect(phone.url()).toBe(`${stack.url}/menu/?m=nye&signin`);
    const code = address.split('#g=')[1]!;
    expect(everything.filter(u => u.includes(code)), 'addresses with the code in them').toEqual([]);
    expect(await phone.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toContain(code);
  });

  await test.step('order a drink', async () => {
    await phone.getByRole('button', { name: /^Add a Final Ward/ }).tap();
    await phone.locator('[data-open-cart]:visible').first().tap();
    await phone.locator('[data-cart-send]').tap();
    await phone.locator('#tab-name').fill('Mike');
    await phone.locator('#tab-dialog button[type=submit]').first().tap();
    await expect(phone.locator('[data-cart-sent]')).toContainText('Final Ward');
  });
});

test('scanning never changes who is signed in already', async ({ stack, open }) => {
  const address = await scanned(stack);
  for (const as of ['owner', 'staff', 'friend', 'customer'] as const) {
    const phone = await open('/', { as, device: 'phone' });
    const before = await phone.evaluate(() => localStorage.getItem('streeters.session.v1'));
    await phone.goto(address);
    await expect(phone.locator('[data-menu] .card').first()).toBeVisible();
    expect(new URL(phone.url()).hash, as).toBe('');
    expect(await phone.evaluate(() => localStorage.getItem('streeters.session.v1')), as).toBe(before);
    await expect(passwordBox(phone)).toBeHidden();
  }
});

test('scanning again: after signing out, and with the menu still open', async ({ stack, open }) => {
  const address = await scanned(stack);
  const phone = await open(address, { device: 'phone' });
  await says(phone, 'Signed in as guest.');
  await phone.locator('[data-account-toggle]').tap();
  await phone.getByRole('button', { name: 'Sign out' }).tap();
  await expect.poll(() => role(phone)).toBeNull();
  await phone.reload();
  await expect(passwordBox(phone), 'a reload does not sign the next person in').toBeVisible();
  await phone.keyboard.press('Escape');
  // Only the part behind the # changes, so the page is not loaded again.
  await phone.evaluate(a => { (window as { same?: boolean }).same = true; location.href = a; }, address);
  await expect.poll(() => role(phone)).toBe('customer');
  expect(await phone.evaluate(() => (window as { same?: boolean }).same)).toBe(true);
  expect(new URL(phone.url()).hash).toBe('');
});

test('a card that was taken back asks for the password and says why', async ({ stack, open }) => {
  const old = await scanned(stack);

  await test.step('a new code was made', async () => {
    await change(stack, { renew: true });
    const phone = await open(old, { device: 'phone' });
    await expect(passwordBox(phone)).toBeFocused();
    await expect(phone.locator('#signin-error')).toHaveText(OLD_CARD);
    await expectNoSidewaysScroll(phone, 'the password box');
    expect(await role(phone)).toBeNull();
    await passwordBox(phone).fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await says(phone, 'Signed in as guest.');
    await expect(passwordBox(phone)).toBeHidden();
  });

  await test.step('the new cards work, until scanning is switched off', async () => {
    const card = await scanned(stack);
    const phone = await open(card, { device: 'phone' });
    await says(phone, 'Signed in as guest.');
    await change(stack, { on: false });
    const late = await open(card, { device: 'phone' });
    await expect(late.locator('#signin-error')).toHaveText(OLD_CARD);
    await phone.goto('/orders/');
    expect(await role(phone), 'whoever is in stays in').toBe('customer');
  });

  await test.step('a code that was cut off, or none behind the #', async () => {
    await change(stack, { on: true });
    const phone = await open(old.slice(0, -3), { device: 'phone' });
    await expect(phone.locator('#signin-error')).toHaveText(OLD_CARD);
    const bare = await open('/menu/?signin#g=', { device: 'phone' });
    await expect(passwordBox(bare)).toBeFocused();
    await expect(bare.locator('#signin-error')).toBeEmpty();
    expect(new URL(bare.url()).hash).toBe('');
  });
});

test('trouble on the way: it tries again, says what to do, and a password typed meanwhile wins', async ({ stack, open }) => {
  const address = await scanned(stack);
  const phone = await open('/', { device: 'phone' });
  const error = phone.locator('#signin-error');
  const signOut = async () => {
    await phone.evaluate(() => localStorage.removeItem('streeters.session.v1'));
    await phone.goto('/');
  };

  await test.step('the connection drops for a moment: nobody notices', async () => {
    await phone.route('**/api/v2/login/link', r => r.abort(), { times: 1 });
    await phone.goto(address);
    await says(phone, 'Signing you in...');
    await says(phone, 'Signed in as guest.');
    await expect(passwordBox(phone)).toBeHidden();
    await signOut();
  });

  await test.step('no connection: a reload is enough, no second scan needed', async () => {
    await phone.route('**/api/v2/login/link', r => r.abort(), { times: 2 });
    await phone.goto(address);
    await expect(error).toHaveText('We could not reach the bar. Check your connection and try again. Reload this page or scan the card again.');
    expect(new URL(phone.url()).hash).toBe('');
    await phone.reload();
    await says(phone, 'Signed in as guest.');
    await signOut();
  });

  await test.step('too many people at once: any other page tries again too, without asking for a password', async () => {
    let tries = 0;
    await phone.route('**/api/v2/login/link', r => { tries++; return r.fulfill({ status: 429, json: { error: 'Too many attempts, try again in a minute', code: 'rate_limited' } }); }, { times: 2 });
    await phone.goto(address);
    await expect(error).toHaveText('Too many attempts, try again in a minute. Reload this page or scan the card again.');
    await phone.goto('/cocktails/');
    await expect.poll(() => tries).toBe(2);
    await phone.waitForTimeout(300);
    await expect(passwordBox(phone)).toBeHidden();
    await phone.goto('/');
    await says(phone, 'Signed in as guest.');
    await signOut();
  });

  await test.step('signed in with the password after a scan that failed: the code is not there for the next person', async () => {
    await phone.route('**/api/v2/login/link', r => r.fulfill({ status: 500, json: { error: 'Server error' } }), { times: 1 });
    await phone.goto(address);
    await expect(error).toContainText('scan the card again');
    await passwordBox(phone).fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await says(phone, 'Signed in as guest.');
    await signOut();
    await phone.goto('/menu/');
    await expect(phone.locator('[data-menu] .card').first()).toBeVisible();
    await phone.waitForTimeout(300);
    expect(await role(phone)).toBeNull();
  });

  await test.step('staff type their password while the card is still being checked', async () => {
    let letGo = () => {};
    const gate = new Promise<void>(done => { letGo = done; });
    await phone.route('**/api/v2/login/link', async r => { const response = await r.fetch(); await gate; await r.fulfill({ response }); }, { times: 1 });
    await phone.goto('/');
    await phone.goto(address);
    await signIn(phone, 'staff');
    letGo();
    await phone.waitForTimeout(300);
    expect(await role(phone)).toBe('staff');
  });
});

test('a box that asks for the password closes when the camera opens the card in another tab', async ({ stack, open }) => {
  const address = await scanned(stack);
  const phone = await open('/menu/', { device: 'phone' });
  await phone.locator('[data-signin]').first().tap();
  await expect(passwordBox(phone)).toBeVisible();
  const camera = await phone.context().newPage();
  await camera.goto(address);
  await says(camera, 'Signed in as guest.');
  await expect(passwordBox(phone)).toBeHidden();
});

test('the menu stays on the screen when the load from before the sign-in fails late, or the one after it does', async ({ stack, open }) => {
  const address = await scanned(stack);
  const phone = await open('/', { device: 'phone' });
  const cards = phone.locator('[data-menu] .card:not(.card--skeleton)'); // not the grey placeholders: the menu itself
  const broken = { status: 502, json: { error: 'Bar Assistant did not answer' } };
  let letGo = () => {};
  const gate = new Promise<void>(done => { letGo = done; });

  let n = 0;
  await phone.route('**/api/v2/menu', async r => (++n === 1 ? (await gate, r.fulfill(broken)) : r.fallback()));
  await phone.goto(address);
  await says(phone, 'Signed in as guest.');
  await expect(cards.first()).toBeVisible();
  letGo();
  await phone.waitForTimeout(300);
  expect(n).toBe(2);
  await expect(cards.first()).toBeVisible();
  await expect(phone.locator('[data-menu]')).toHaveAttribute('aria-busy', 'false');
  await phone.unroute('**/api/v2/menu');

  await phone.evaluate(() => localStorage.removeItem('streeters.session.v1'));
  await phone.goto('/');
  n = 0;
  await phone.route('**/api/v2/menu', r => (++n === 1 ? r.fallback() : r.fulfill(broken)));
  await phone.route('**/api/v2/login/link', async r => { await expect(cards.first()).toBeVisible(); await r.fallback(); });
  await phone.goto(address);
  await says(phone, 'Signed in as guest.');
  await phone.waitForTimeout(300);
  expect(n).toBe(2);
  await expect(cards.first()).toBeVisible();
});

test('a kiosk tablet stays a kiosk when somebody scans a card with it', async ({ stack, open }) => {
  const address = await scanned(stack);
  const { body } = await stack.api<{ kiosk_key: string }>('/kiosks', { method: 'POST', as: 'staff' });
  const tablet = await open('/kiosk/', { device: 'tablet' });
  await tablet.evaluate(k => localStorage.setItem('streeters.kiosk.v1', k), body.kiosk_key);
  await tablet.goto(address);
  await expect(tablet).toHaveURL(/\/kiosk\/$/);
  expect(await role(tablet)).toBeNull();
});

test('the owner switches scanning off and on, and makes a new code, from the print page', async ({ stack, open }) => {
  const page = await open('/print/?sheet=qr', { as: 'owner' });
  const box = page.locator('[data-pk-code]');
  const card = page.locator('.pk-card').first();
  const drawn = () => card.getByRole('img', { name: /^QR code for / }).getAttribute('aria-label');
  const confirm = (name: string) => page.locator('dialog[open]').getByRole('button', { name, exact: true }).click();
  const first = `QR code for ${await scanAddress(stack)}`;
  await expect(box).toContainText('Scanning signs guests in');
  expect(await drawn()).toBe(first);

  await test.step('changing your mind changes nothing', async () => {
    await box.getByRole('button', { name: 'Switch off' }).click();
    await page.keyboard.press('Escape');
    await expect(box).toContainText('Scanning signs guests in');
    expect(`QR code for ${await scanAddress(stack)}`).toBe(first);
  });

  await test.step('off: the cards ask for the password again', async () => {
    await box.getByRole('button', { name: 'Switch off' }).click();
    await confirm('Switch off');
    await expect(box).toContainText('Scanning asks for the password');
    expect(await drawn()).toBe('QR code for https://streeter.cc/menu/?signin');
    await expect(card.locator('.pk-scan__pass')).toHaveText('Ask at the bar for the password');
    await page.getByLabel('Guest password').fill('Zanzibar7');
    await expect(card.locator('.pk-scan__pass')).toHaveText('Password Zanzibar7');
    await expect(card.locator('.pk-scan__url')).toHaveText('streeter.cc/menu');
  });

  await test.step('on again: the same cards, and the password that was typed is still there', async () => {
    await box.getByRole('button', { name: 'Switch on' }).click();
    await expect(box).toContainText('Scanning signs guests in');
    expect(await drawn()).toBe(first);
    await expect(card.locator('.pk-scan__url')).toHaveText('Or go to streeter.cc/menu, password Zanzibar7');
  });

  await test.step('a new code', async () => {
    await box.getByRole('button', { name: 'Make a new code' }).click();
    await confirm('Make a new code');
    await says(page, 'New code made. Print new cards.');
    expect(await drawn()).not.toBe(first);
    expect(await drawn()).toBe(`QR code for ${await scanAddress(stack)}`);
  });

  await test.step('staff print with the code but can not change it', async () => {
    const staff = await open('/print/?sheet=qr', { as: 'staff' });
    await expect(staff.locator('[data-pk-code]')).toContainText('Scanning signs guests in');
    await expect(staff.locator('[data-pk-code] button')).toHaveCount(0);
    await expect(staff.locator('.pk-card').first().getByRole('img', { name: `QR code for ${await scanAddress(stack)}`, exact: true })).toBeVisible();
  });
});

test('without the code the cards still print, and the page warns first', async ({ open }) => {
  const page = await open('/', { as: 'owner' });
  await page.route('**/api/v2/guest-link', r => r.fulfill({ status: 500, json: { error: 'Server error' } }));
  await page.goto('/print/?sheet=qr');
  await expect(page.locator('[data-pk-notes]')).toContainText('Could not get the sign-in code, so this QR code asks for the guest password.');
  await expect(page.locator('.pk-card')).toHaveCount(4);
  await expect(page.locator('.pk-card').first().getByRole('img', { name: 'QR code for https://streeter.cc/menu/?signin', exact: true })).toBeVisible();
  await expect(page.locator('[data-pk-code]')).toHaveCount(0);
  await page.locator('.pk-tab', { hasText: 'Menu card' }).click(); // no code on this one
  await expect(page.locator('[data-pk-notes]')).toBeEmpty();
});

test('the QR code on the Menus page signs guests in too', async ({ stack, open }) => {
  await newYears(stack);
  const page = await open('/parties/', { as: 'owner' });
  const dialog = page.locator('#qr-dialog');
  await page.locator('.pm-row').getByRole('button', { name: 'QR code' }).click();
  await expect(dialog.locator('[data-qr-note]')).toContainText('It signs whoever scans it in as a guest, no password needed.');
  await expect(dialog.locator('[data-qr-url]')).toHaveText(await scanAddress(stack, 'nye'));
  await dialog.getByRole('button', { name: 'Close' }).click();
  await change(stack, { on: false });
  await page.locator('.pm-row').getByRole('button', { name: 'QR code' }).click();
  await expect(dialog.locator('[data-qr-note]')).toContainText('Guests still type the guest password');
  await expect(dialog.locator('[data-qr-url]')).toHaveText('https://streeter.cc/menu/?m=nye&signin');
});

test('the code on the handmade wooden menu signs guests in on whatever is on tonight, long after its own party', async ({ stack, open }) => {
  await openBar(stack);
  interface Menu { id: string }
  const make = async (body: object) => (await stack.api<{ party: Menu }>('/parties', { method: 'POST', as: 'owner', body })).body.party;
  const flip = async (menu: Menu, live: boolean) =>
    expect((await stack.api(`/parties/${menu.id}/live`, { method: 'POST', as: 'owner', body: { live } })).status).toBe(200);
  const party = await make({ name: 'New Years Party', slug: 'new-years-party', theme: 'nye', sections: [{ name: 'Tonight', items: [{ slug: 'final-ward' }] }] });
  const winter = await make({ kind: 'season', name: 'Winter', slug: 'winter', theme: 'winter', sections: [{ name: 'By the fire', items: [{ slug: 'amelia' }] }] });
  const tiki = await make({ name: 'Tiki Night', slug: 'tiki', theme: 'tiki', sections: [{ name: 'Rum', items: [{ slug: 'painkiller' }] }] });
  const sign = await scanned(stack, 'new-years-party'); // cut into wood, so this stays the same for the whole test
  const title = (page: Page) => page.locator('[data-menu-title]');
  const theme = (page: Page) => page.evaluate(() => [...document.documentElement.classList].filter(c => c.startsWith('theme-')));

  await flip(party, true);
  const early = await open(sign, { device: 'phone' });
  await says(early, 'Signed in as guest.');
  await expect(title(early)).toHaveText('New Years Party');

  await test.step('the party ends: that phone follows, and a new scan opens the regular menu', async () => {
    await flip(party, false);
    await early.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); // unlocked again
    await expect(early.getByRole('button', { name: /^Add an? Amelia/ })).toBeVisible(); // only on the regular menu
    await expect(title(early)).toHaveText("Tonight's menu");
    const phone = await open(sign, { device: 'phone' });
    await says(phone, 'Signed in as guest.');
    await expect(title(phone)).toHaveText("Tonight's menu");
    await expect(phone.getByRole('button', { name: /^Add a Final Ward/ })).toBeVisible();
    await expect(phone.locator('[data-menu-banner]')).toBeHidden();
    expect(await theme(phone)).toEqual([]);
  });

  await test.step('a seasonal menu, and another party on top of it', async () => {
    for (const [menu, name, drink, look] of [[winter, 'Winter', 'Amelia', 'theme-winter'], [tiki, 'Tiki Night', 'Painkiller', 'theme-tiki']] as const) {
      await flip(menu, true);
      const phone = await open(sign, { device: 'phone' });
      await says(phone, 'Signed in as guest.');
      await expect(title(phone)).toHaveText(name);
      await expect(phone.getByRole('button', { name: new RegExp(`^Add an? ${drink}`) })).toBeVisible();
      expect(await theme(phone)).toEqual([look]);
    }
  });

  await test.step('the owner gets tonight\'s menu from it too, and can still preview the old party', async () => {
    const owner = await open(sign, { as: 'owner' });
    await expect(title(owner)).toHaveText('Tiki Night');
    await owner.goto('/parties/');
    await owner.locator('.pm-row', { hasText: 'New Years Party' }).getByRole('link', { name: 'Preview' }).click();
    await expect(title(owner)).toHaveText('New Years Party');
  });

  await test.step('the Menus page and the print page know what this code does', async () => {
    const owner = await open('/parties/', { as: 'owner' });
    await owner.locator('.pm-row', { hasText: 'New Years Party' }).getByRole('button', { name: 'QR code' }).click();
    const note = owner.locator('#qr-dialog [data-qr-note]');
    await expect(note).toContainText('Opens whatever is on tonight, not only this menu, because this code is on the wooden menu');
    await expect(note).not.toContainText('see nothing');
    await owner.goto('/print/?m=new-years-party&sheet=qr');
    await expect(owner.locator('.pk-card').first().getByRole('img', { name: `QR code for https://streeter.cc${sign}`, exact: true })).toBeVisible();
    await expect(owner.locator('[data-pk-notes]')).toBeEmpty();
  });

  await test.step('its party is deleted for good', async () => {
    const owner = await open(`/parties/#${party.id}`, { as: 'owner' });
    await expect(owner.getByText('You can change this: the code on the wooden menu keeps opening tonight\'s menu.')).toBeVisible();
    await owner.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(owner.locator('#confirm-dialog')).toContainText('the one on the wooden menu, keeps opening tonight\'s menu.');
    await owner.locator('#confirm-dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await says(owner, 'New Years Party deleted');
    const phone = await open(sign, { device: 'phone' });
    await says(phone, 'Signed in as guest.');
    await expect(title(phone)).toHaveText('Tiki Night');
  });
});

test('the wooden menu keeps signing guests in after a new code, until the owner switches just that one off', async ({ stack, open }) => {
  const sign = await scanned(stack, 'new-years-party');
  // What is done once by hand, see "One code is kept" in InventoryAPI's README.
  await stack.sql("INSERT INTO settings (key, value, updated_at) VALUES ('guest_link_keepsake', ?, '2027-01-02')",
    createHash('sha256').update(sign.split('#g=')[1]!).digest('hex'));
  await change(stack, { renew: true });
  const { body: { code } } = await stack.api<{ code: string }>('/guest-link', { as: 'staff' });
  const newCard = `/menu/?signin#g=${code}`;
  const worksWith = async (address: string) => says(await open(address, { device: 'phone' }), 'Signed in as guest.');
  const refuses = async (address: string) => expect((await open(address, { device: 'phone' })).locator('#signin-error')).toHaveText(OLD_CARD);
  await worksWith(sign);
  await worksWith(newCard);

  const page = await open('/print/?sheet=qr', { as: 'owner' });
  const box = page.locator('[data-pk-code]');
  const dialog = page.locator('#confirm-dialog');

  await test.step('another new code: the box says that the wooden menu keeps working, and it does', async () => {
    await expect(box).toContainText('The wooden menu signs guests in too');
    await box.getByRole('button', { name: 'Make a new code' }).click();
    await expect(dialog).toContainText('The wooden menu and the cards and links from New Year\'s Eve 2026 have another code. They keep working until you switch off the wooden menu.');
    await dialog.getByRole('button', { name: 'Make a new code' }).click();
    await says(page, 'New code made. Print new cards.');
    await refuses(newCard);
    await worksWith(sign);
  });

  await test.step('its own switch leaves the other cards alone', async () => {
    const drawn = await page.locator('.pk-card').first().getByRole('img', { name: /^QR code for / }).getAttribute('aria-label');
    await box.getByRole('button', { name: 'Switch off the wooden menu' }).click();
    await expectNoSidewaysScroll(page, 'the question');
    await dialog.getByRole('button', { name: 'Switch off', exact: true }).click();
    await expect(box).toContainText('The wooden menu asks for the password');
    await expect(box).toContainText('Scanning signs guests in');
    await refuses(sign);
    await worksWith(drawn!.replace('QR code for https://streeter.cc', ''));
    await box.getByRole('button', { name: 'Switch on the wooden menu' }).click();
    await expect(box).toContainText('The wooden menu signs guests in too');
    await worksWith(sign);
  });

  await test.step('everything off is off for the wooden menu too', async () => {
    await box.getByRole('button', { name: 'Switch off', exact: true }).click();
    await expect(dialog).toContainText('The wooden menu asks for it too.');
    await dialog.getByRole('button', { name: 'Switch off', exact: true }).click();
    await expect(box).toContainText('Scanning asks for the password');
    await expect(box).not.toContainText('wooden menu');
    await refuses(sign);
  });

  await test.step('staff do not see the switch', async () => {
    await change(stack, { on: true });
    const staff = await open('/print/?sheet=qr', { as: 'staff' });
    await expect(staff.locator('[data-pk-code]')).toContainText('Scanning signs guests in');
    await expect(staff.locator('[data-pk-code]')).not.toContainText('wooden menu');
  });
});
