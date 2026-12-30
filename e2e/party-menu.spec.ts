// Party menus: the owner builds one ahead of time and switches it on for the night. Until it is switched off it is
// tonight's menu for every guest, in the party's own look. Seasonal menus, and what happens to them during a party, are in
// seasonal-menu.spec.ts.
import { newGuest, openBar } from './support/bar.ts';
import { PASSWORDS, expect, expectNoSidewaysScroll, test, type Page, type Stack } from './support/test.ts';

interface Party { id: string; slug: string; live: boolean; listed: boolean }

/** The New Year's Eve party of the site's mock (mock/parties.mjs), made by the owner. Hidden from guests unless `listed`. */
async function createNye(stack: Stack, listed = false): Promise<Party> {
  const r = await stack.api<{ party: Party }>('/parties', {
    method: 'POST', as: 'owner', body: {
      name: "New Year's Eve", slug: 'nye-2026', tagline: 'Count it down with us. Bubbles at midnight.', theme: 'nye',
      starts_on: '2099-12-31', // a Thursday too, and never in the past: the page says other things once a party's date has passed
      listed,
      sections: [
        { name: 'Before midnight', items: [{ slug: 'final-ward', blurb: 'Rye, sharp and herbal. The warm-up act.' }, { slug: 'painkiller', blurb: null }] },
        { name: 'After midnight', items: [{ slug: 'corpse-reviver-2', blurb: 'For the first bad idea of the year.' }] },
      ],
    },
  });
  expect(r.status, r.text).toBe(201);
  return r.body.party;
}
async function switchParty(stack: Stack, party: Party, live: boolean): Promise<void> {
  const r = await stack.api(`/parties/${party.id}/live`, { method: 'POST', as: 'owner', body: { live } });
  expect(r.status, r.text).toBe(200);
}

const PARTY_DRINKS = ['Final Ward', 'Painkiller', 'Corpse Reviver #2'];
const title = (page: Page) => page.locator('[data-menu-title]');
const sections = (page: Page) => page.locator('.menu-section__title');
const drinks = (page: Page) => page.locator('[data-menu] .card__link');
/** What the regular menu shows: every drink Bar Assistant can make, in its order. */
const regularDrinks = (stack: Stack) => stack.ba.cocktails.filter(c => stack.ba.makeable().includes(c.slug)).map(c => c.name);
/** A phone asks for news when it is unlocked. Without this an open menu asks every 20 seconds. */
const unlockPhone = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
/** The colors of the page as the guest sees them. */
const look = (page: Page) => page.evaluate(() => ({
  theme: [...document.documentElement.classList].filter(c => c.startsWith('theme-')),
  background: getComputedStyle(document.body).backgroundColor,
  title: getComputedStyle(document.querySelector('[data-menu-title]')!).color,
}));

test('switching a party on takes over the menu on a guest\'s phone, and switching it off brings the normal menu back', async ({ stack, open }) => {
  await openBar(stack);
  await createNye(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  await expect(drinks(phone)).toHaveText(regularDrinks(stack));
  await expect(title(phone)).toHaveText("Tonight's menu");
  const normal = await look(phone);
  expect(normal.theme).toEqual([]);

  const owner = await open('/parties/', { as: 'owner' });
  const row = owner.locator('.pm-row', { hasText: "New Year's Eve" });
  const confirm = owner.locator('#confirm-dialog');

  await test.step('the owner switches the party on', async () => {
    await expect(row).toContainText('Hidden');
    await row.getByRole('button', { name: 'Switch on' }).click();
    await expect(confirm).toContainText("Guests see and order from New Year's Eve until you switch it off.");
    await expect(confirm).toContainText('If you forget, it switches itself off on Jan 1 after 6 AM, once the bar is closed.');
    await confirm.getByRole('button', { name: 'Switch on' }).click();
    await expect(row.locator('.badge')).toHaveText("Tonight's menu");
    await expect(owner.locator('[data-pm-now]')).toHaveText("Tonight's menu: New Year's Eve. Bar Assistant's regular menu is back after it.");
  });

  await test.step('the menu that was already open on the phone becomes the party menu, without a reload', async () => {
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText("New Year's Eve");
    await expect(phone.locator('[data-menu-eyebrow]')).toHaveText('Thursday, December 31');
    await expect(phone.locator('[data-menu-lede]')).toHaveText('Count it down with us. Bubbles at midnight.');
    await expect(sections(phone)).toHaveText(['Before midnight', 'After midnight']);
    await expect(drinks(phone)).toHaveText(PARTY_DRINKS);
    await expect(phone.locator('.card', { hasText: 'Final Ward' })).toContainText('Rye, sharp and herbal. The warm-up act.');
  });

  await test.step('in the party\'s own look: midnight blue and champagne gold', async () => {
    expect(await look(phone)).toEqual({ theme: ['theme-nye'], background: 'rgb(7, 10, 20)', title: 'rgb(243, 223, 171)' });
    await expectNoSidewaysScroll(phone, 'the party menu on a phone');
  });

  await test.step('guests get names and ingredients, never amounts or method', async () => {
    await expect(phone.locator('.card', { hasText: 'Final Ward' })).toContainText('Rittenhouse Rye Whiskey');
    expect(await phone.locator('[data-menu]').innerText()).not.toMatch(/\boz\b|\bml\b|0\.75|dash/i);
    for (const path of ['/menu', '/parties/nye-2026/menu']) {
      const menu = await stack.api(path, { as: 'customer' });
      expect(menu.text, path).toContain('Final Ward');
      expect(menu.text, path).not.toMatch(/"amount"|"units"|instructions|"glass"|"garnish"|"method"/);
    }
  });

  await test.step('the owner switches it off: the normal menu and look are back', async () => {
    await row.getByRole('button', { name: 'Switch off' }).click();
    await expect(confirm).toContainText('Drinks already ordered stay in the queue.');
    await confirm.getByRole('button', { name: 'Switch off' }).click();
    await expect(row.locator('.badge')).toHaveText('Hidden');
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText("Tonight's menu");
    await expect(drinks(phone)).toHaveText(regularDrinks(stack));
    expect(await look(phone)).toEqual(normal);
  });
});

test('a menu card says what is in the drink, and the story is on the drink\'s own page', async ({ stack, open }) => {
  const STORY = 'Navy-strength tiki comfort under a snowdrift of nutmeg. Named for what it does to a long day at sea.';
  stack.ba.cocktail('painkiller').description = `${STORY} Contains tree nuts.\n\n**Foam**\n\nMakes one load. Don't whip it.`;
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const card = (name: string) => phone.locator('[data-menu] .card', { hasText: name });

  await test.step('on the regular menu', async () => {
    await expect(card('Painkiller').locator('.card__ingredients')).toContainText('Pineapple Juice');
    await expect(card('Painkiller').locator('.card__allergy')).toHaveText('Contains tree nuts.');
    await expect(phone.locator('[data-menu] .card:has(.card__media) .card__desc')).toHaveCount(0);
  });

  await switchParty(stack, await createNye(stack), true);
  await unlockPhone(phone);
  await expect(title(phone)).toHaveText("New Year's Eve");

  await test.step('on a party menu, where the owner can add a line', async () => {
    await expect(card('Painkiller').locator('.card__ingredients')).toContainText('Pineapple Juice');
    await expect(card('Painkiller').locator('.card__allergy')).toHaveText('Contains tree nuts.');
    await expect(card('Painkiller').locator('.card__desc')).toHaveCount(0);
    await expect(card('Final Ward').locator('.card__desc')).toHaveText('Rye, sharp and herbal. The warm-up act.');
    await expect(card('Final Ward').locator('.card__allergy')).toHaveCount(0);
    await expect(phone.locator('[data-menu]')).not.toContainText('snowdrift');
  });

  await test.step('the allergy note is on the other cards a guest can order from', async () => {
    for (const [where, path] of [['[data-menu-preview]', '/'], ['[data-results]', '/cocktails/?q=painkiller']] as const) {
      await phone.goto(path);
      const other = phone.locator(`${where} .card`, { hasText: 'Painkiller' });
      await expect(other.getByRole('button', { name: /to your round$/ }), path).toBeVisible();
      await expect(other.locator('.card__allergy'), path).toBeVisible();
      await expect(other.locator('.card__allergy'), path).toHaveText('Contains tree nuts.');
      await expect(phone.locator(`${where} .card__desc`), path).toHaveCount(0);
      await expectNoSidewaysScroll(phone, path);
    }
    await phone.goto('/menu/');
  });

  await test.step('the whole story is one tap away', async () => {
    await phone.getByRole('link', { name: 'Painkiller', exact: true }).tap();
    await expect(phone.locator('.detail__desc')).toContainText(`${STORY} Contains tree nuts.`);
  });
});

test('a guest scans an older card, types the password and orders, and the drink lands on the bar\'s queue', async ({ stack, open }) => {
  await openBar(stack);
  const party = await createNye(stack);
  await switchParty(stack, party, true);
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  await ipad.locator('[data-start]').tap(); // turns on the chime for new rounds; browsers want a touch first

  // The address in QR codes from before 2026-12-30. The ones with a sign-in code are in guest-link.spec.ts.
  const phone = await open('/menu/?m=nye-2026&signin', { device: 'phone' });
  await test.step('the code opens the party menu with the password box up', async () => {
    await expect(title(phone)).toHaveText("New Year's Eve");
    await expect(phone.locator('#signin-password')).toBeFocused();
    await phone.locator('#signin-password').fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await expect(phone.locator('#signin-password')).toBeHidden();
  });

  await test.step('order a Final Ward from it', async () => {
    await phone.getByRole('button', { name: /^Add a Final Ward/ }).tap();
    await phone.locator('[data-open-cart]:visible').first().tap();
    await phone.locator('[data-cart-send]').tap();
    await phone.locator('#tab-name').fill('Mike');
    await phone.locator('#tab-dialog button[type=submit]').first().tap();
    await expect(phone.locator('[data-cart-sent]')).toContainText('Final Ward');
  });

  const ticket = ipad.locator('.q-round');
  await test.step('it is on the bartender\'s iPad', async () => {
    await expect(ticket).toHaveCount(1);
    await expect(ticket).toContainText('Mike');
    await expect(ticket).toContainText('Final Ward');
  });

  await test.step('with off-menu drinks switched off, a drink that is only on the regular menu can\'t be ordered tonight', async () => {
    expect((await stack.api('/bar/off-menu', { method: 'POST', as: 'staff', body: { on: false } })).status).toBe(200);
    const refused = await (await newGuest(stack, 'Sam')).send(['amelia']);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('unavailable');
  });

  await test.step('after the party the code leads to tonight\'s menu, and the ordered drink is still on the queue', async () => {
    await switchParty(stack, party, false);
    await phone.goto('/menu/?m=nye-2026&signin');
    await expect(phone.locator('[data-menu]')).toContainText("This menu isn't up");
    await phone.getByRole('button', { name: "See tonight's menu" }).tap();
    await expect(title(phone)).toHaveText("Tonight's menu");
    await expect(drinks(phone)).toHaveText(regularDrinks(stack));
    await (await newGuest(stack, 'Sam')).order('amelia'); // refused a moment ago
    await ipad.reload();
    await expect(ticket).toHaveCount(2);
    await expect(ticket.filter({ hasText: 'Mike' })).toContainText('Final Ward');
    await expect(ticket.filter({ hasText: 'Sam' })).toContainText('Amelia');
  });
});

test('before the night: a hidden party stays a secret, a listed one is a preview nobody can order from', async ({ stack, open }) => {
  await openBar(stack);
  const party = await createNye(stack);

  await test.step('hidden: its link shows nothing about it', async () => {
    const phone = await open('/menu/?m=nye-2026', { as: 'customer', device: 'phone' });
    await expect(phone.locator('[data-menu]')).toContainText("This menu isn't up");
    await expect(phone.locator('main')).not.toContainText("New Year's Eve");
    expect((await stack.api('/parties/nye-2026/menu', { as: 'customer' })).status).toBe(404);
  });

  await test.step('listed: guests can read it but not order, and tonight\'s menu is still the normal one', async () => {
    const saved = await stack.api(`/parties/${party.id}`, { method: 'PATCH', as: 'owner', body: { version: 1, listed: true } });
    expect(saved.status, saved.text).toBe(200);
    const phone = await open('/menu/?m=nye-2026', { as: 'customer', device: 'phone' });
    await expect(drinks(phone)).toHaveText(PARTY_DRINKS);
    await expect(phone.locator('[data-menu-banner]')).toContainText('Just a preview for now.');
    await expect(phone.getByRole('button', { name: /^Add a / })).toHaveCount(0);
    await phone.locator('[data-menu-banner]').getByRole('link', { name: "Tonight's menu" }).tap();
    await expect(title(phone)).toHaveText("Tonight's menu");
    await expect(phone.getByRole('button', { name: /^Add a / })).toHaveCount(regularDrinks(stack).length);
  });
});

test('a guest can\'t reach the owner\'s party page or change a party', async ({ stack, open }) => {
  const party = await createNye(stack);

  await test.step('the page asks for the owner password and shows no parties', async () => {
    const phone = await open('/parties/', { as: 'customer', device: 'phone' });
    await expect(phone.locator('[data-pm]')).toContainText('Owner only');
    await expect(phone.locator('.pm-row')).toHaveCount(0);
    await expect(phone.locator('main')).not.toContainText("New Year's Eve");
    await phone.locator('[data-account-toggle]').tap();
    await expect(phone.locator('#account-menu').getByRole('link', { name: 'My tab' })).toBeVisible();
    await expect(phone.locator('#account-menu').getByRole('link', { name: 'Menus', exact: true })).toBeHidden();
  });

  await test.step('the API refuses everyone but the owner', async () => {
    const calls = [
      { path: '/parties', method: 'GET' }, { path: '/parties', method: 'POST', body: { name: 'Mine now' } },
      { path: `/parties/${party.id}`, method: 'GET' }, { path: `/parties/${party.id}`, method: 'PATCH', body: { version: 1, name: 'Mine now' } },
      { path: `/parties/${party.id}/live`, method: 'POST', body: { live: true } }, { path: `/parties/${party.id}`, method: 'DELETE' },
    ] as const;
    for (const { path, ...call } of calls) {
      for (const as of ['customer', 'friend', 'staff'] as const) expect((await stack.api(path, { ...call, as })).status, `${as}: ${call.method} ${path}`).toBe(403);
      expect((await stack.api(path, call)).status, `signed out: ${call.method} ${path}`).toBe(401);
    }
    const left = await stack.api<{ parties: { name: string; live: boolean }[] }>('/parties', { as: 'owner' });
    expect(left.body.parties.map(p => [p.name, p.live])).toEqual([["New Year's Eve", false]]);
  });
});
