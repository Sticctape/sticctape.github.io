// Seasonal menus: one stays on until the owner switches to another. A party goes on top of it, and it is back when the
// party ends, also when nobody remembers to switch the party off.
import { newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, test, type Page, type Stack } from './support/test.ts';

interface Menu { id: string; slug: string; kind: string; on: boolean; live: boolean }
const make = async (stack: Stack, body: Record<string, unknown>): Promise<Menu> => {
  const r = await stack.api<{ party: Menu }>('/parties', { method: 'POST', as: 'owner', body });
  expect(r.status, r.text).toBe(201);
  return r.body.party;
};
const WINTER = { kind: 'season', name: 'Winter', slug: 'winter', theme: 'winter', tagline: 'Slow drinks for short days.', sections: [{ name: 'By the fire', items: [{ slug: 'final-ward' }] }] };
const SPRING = { kind: 'season', name: 'Spring', slug: 'spring', theme: 'spring', sections: [{ name: 'In bloom', items: [{ slug: 'amelia' }] }] };
// Far away, because the page says other things once a party's date has passed.
const NYE = { name: "New Year's Eve", slug: 'nye-2026', theme: 'nye', starts_on: '2099-12-31', sections: [{ name: 'Bubbles', items: [{ slug: 'painkiller' }] }] };
const switchMenu = async (stack: Stack, menu: Menu, live: boolean) => {
  const r = await stack.api(`/parties/${menu.id}/live`, { method: 'POST', as: 'owner', body: { live } });
  expect(r.status, r.text).toBe(200);
};

const title = (page: Page) => page.locator('[data-menu-title]');
const drinks = (page: Page) => page.locator('[data-menu] .card__link');
const look = (page: Page) => page.evaluate(() => [...document.documentElement.classList].filter(c => c.startsWith('theme-')));
/** A phone asks for news when it is unlocked. Without this an open menu asks every 20 seconds. */
const unlockPhone = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const row = (page: Page, name: string) => page.locator('.pm-row', { has: page.getByRole('heading', { name, exact: true }) });
const badge = (page: Page, name: string) => row(page, name).locator('.badge');
const now = (page: Page) => page.locator('[data-pm-now]');
/** Taps the row's switch and says yes. Returns what the box asked. */
async function flip(page: Page, name: string, to: 'Switch on' | 'Switch off'): Promise<string> {
  await row(page, name).getByRole('button', { name: to }).click();
  const box = page.locator('#confirm-dialog');
  await expect(box).toBeVisible();
  const asked = await box.innerText();
  await box.getByRole('button', { name: to }).click();
  await expect(box).toBeHidden();
  return asked;
}

test('the owner builds a seasonal menu and switches between two, and guests\' phones follow', async ({ stack, open }) => {
  await openBar(stack);
  await make(stack, WINTER);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  await expect(title(phone)).toHaveText("Tonight's menu");
  const owner = await open('/', { as: 'owner', device: 'phone' });

  await test.step('it is under "Menus" in the owner\'s account menu', async () => {
    await owner.locator('[data-account-toggle]').tap();
    await owner.locator('#account-menu').getByRole('link', { name: 'Menus', exact: true }).tap();
    await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Menus');
    await expect(now(owner)).toHaveText("Tonight's menu: Bar Assistant's regular menu.");
    await expect(owner.getByText('No parties yet.')).toBeVisible();
  });

  await test.step('a new one: no date to fill in, and the spring look', async () => {
    await owner.getByRole('button', { name: 'New seasonal menu' }).tap();
    await expect(owner.getByRole('radio', { name: /^A season/ })).toBeChecked();
    await expect(owner.locator('#pm-from')).toBeHidden();
    await owner.locator('#pm-name').fill('Spring');
    await owner.locator('.pm-theme', { hasText: 'Spring' }).tap();
    await owner.getByRole('button', { name: 'Add drinks' }).tap();
    await owner.locator('#picker-q').fill('Amelia');
    await owner.getByRole('button', { name: 'Add Amelia' }).tap();
    await owner.locator('#picker-dialog').getByRole('button', { name: 'Done' }).tap();
    await owner.getByRole('button', { name: 'Create menu' }).tap();
    await expect(owner.locator('.pm-edit__title')).toHaveText('Spring');
    await expectNoSidewaysScroll(owner, 'the editor on a phone');
    await owner.getByRole('link', { name: 'All menus' }).tap();
    await expect(badge(owner, 'Spring')).toHaveText('Hidden');
    await expectNoSidewaysScroll(owner, 'the list on a phone');
  });

  await test.step('Winter goes on', async () => {
    expect(await flip(owner, 'Winter', 'Switch on')).toContain('Guests see and order from Winter until you switch to another menu.');
    await expect(badge(owner, 'Winter')).toHaveText("Tonight's menu");
    await expect(now(owner)).toHaveText("Tonight's menu: Winter.");
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText('Winter');
    await expect(drinks(phone)).toHaveText(['Final Ward']);
    expect(await look(phone)).toEqual(['theme-winter']);
  });

  await test.step('Spring takes over, in one step', async () => {
    expect(await flip(owner, 'Spring', 'Switch on')).toContain('It replaces Winter.');
    await expect(badge(owner, 'Spring')).toHaveText("Tonight's menu");
    await expect(badge(owner, 'Winter')).toHaveText('Hidden');
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText('Spring');
    await expect(phone.locator('[data-menu-eyebrow]')).toHaveText('Tonight');
    await expect(drinks(phone)).toHaveText(['Amelia']);
    expect(await look(phone)).toEqual(['theme-spring']);
    await (await newGuest(stack, 'Sam')).order('amelia');
  });

  await test.step('switched off, the regular menu is back', async () => {
    expect(await flip(owner, 'Spring', 'Switch off')).toContain("Bar Assistant's regular menu takes over from Spring.");
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText("Tonight's menu");
    expect(await look(phone)).toEqual([]);
  });
});

test('a party goes on top of the seasonal menu, and the seasonal menu is back when it ends', async ({ stack, open }) => {
  await openBar(stack);
  const [winter] = [await make(stack, WINTER), await make(stack, SPRING), await make(stack, NYE)];
  await switchMenu(stack, winter, true);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const card = await open('/menu/?m=winter&signin', { as: 'customer', device: 'phone' }); // the seasonal menu's own QR code
  await expect(title(phone)).toHaveText('Winter');
  await expect(card.getByRole('button', { name: /^Add a Final Ward/ })).toBeVisible();
  const owner = await open('/parties/', { as: 'owner' });

  await test.step('the party goes on', async () => {
    expect(await flip(owner, "New Year's Eve", 'Switch on')).toContain('Winter is back after it.');
    await expect(badge(owner, "New Year's Eve")).toHaveText("Tonight's menu");
    await expect(badge(owner, 'Winter')).toHaveText('On after the party');
    await expect(now(owner)).toHaveText("Tonight's menu: New Year's Eve. Winter is back after it.");
    await expect(row(owner, "New Year's Eve")).toContainText('Switches itself off on Jan 1 after 6 AM, once the bar is closed.');
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText("New Year's Eve");
    expect(await look(phone)).toEqual(['theme-nye']);
  });

  await test.step('a card with the seasonal menu\'s code shows it to read, and leads to tonight\'s menu', async () => {
    await unlockPhone(card);
    await expect(card.locator('[data-menu-banner]')).toContainText('Not on tonight.');
    await expect(title(card)).toHaveText('Winter');
    await expect(card.getByRole('button', { name: /^Add a / })).toHaveCount(0);
    // With off-menu drinks on it could still be ordered from the library, but never from this card.
    expect((await stack.api('/bar/off-menu', { method: 'POST', as: 'staff', body: { on: false } })).status).toBe(200);
    const refused = await (await newGuest(stack, 'Sam')).send(['final-ward']);
    expect(refused.body.code).toBe('unavailable');
    await card.locator('[data-menu-banner]').getByRole('link', { name: "Tonight's menu" }).tap();
    await expect(title(card)).toHaveText("New Year's Eve");
  });

  await test.step('the season can change during the party without guests noticing', async () => {
    const asked = await flip(owner, 'Spring', 'Switch on');
    expect(asked).toContain("New Year's Eve is on, so guests see Spring once that's over.");
    expect(asked).toContain('It replaces Winter.');
    await expect(badge(owner, 'Spring')).toHaveText('On after the party');
    await expect(badge(owner, 'Winter')).toHaveText('Hidden');
    await phone.reload();
    await expect(title(phone)).toHaveText("New Year's Eve");
  });

  await test.step('the party goes off, and the season is there without another tap', async () => {
    expect(await flip(owner, "New Year's Eve", 'Switch off')).toContain("Spring takes over from New Year's Eve.");
    await expect(badge(owner, 'Spring')).toHaveText("Tonight's menu");
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText('Spring');
    expect(await look(phone)).toEqual(['theme-spring']);
    await (await newGuest(stack, 'Sam')).order('amelia');
  });
});

test('nobody switched the party off: the morning after, once the bar is closed, the seasonal menu is back', async ({ stack, open }) => {
  await openBar(stack);
  const [winter, nye] = [await make(stack, WINTER), await make(stack, NYE)];
  await switchMenu(stack, winter, true);
  await switchMenu(stack, nye, true);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  const pocket = await open('/parties/', { as: 'owner', device: 'phone' }); // the owner's, with the list still open
  await expect(title(phone)).toHaveText("New Year's Eve");

  // The party was last week: switched on in the afternoon, and never off.
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();
  await stack.sql('UPDATE parties SET starts_on = ?, live_since = ? WHERE id = ?', day(7).slice(0, 10), `${day(8).slice(0, 10)}T20:00:00.000Z`, nye.id);

  await test.step('not while people are still at the bar', async () => {
    await stack.cron();
    const owner = await open('/parties/', { as: 'owner' });
    await expect(row(owner, "New Year's Eve")).toContainText('The date has passed. It switches itself off once the bar is closed.');
    await expect(badge(owner, "New Year's Eve")).toHaveText("Tonight's menu");
  });

  await test.step('the bar closes, and within five minutes Winter is on', async () => {
    expect((await stack.api('/bar/close', { method: 'POST', as: 'staff', body: {} })).status).toBe(200);
    await stack.cron();
    await unlockPhone(phone);
    await expect(title(phone)).toHaveText('Winter');
    expect(await look(phone)).toEqual(['theme-winter']);
    await expect(ipad.locator('body')).toContainText('Open the bar');
    const list = await stack.api<{ parties: Menu[] }>('/parties', { as: 'owner' });
    expect(list.body.parties.map(m => [m.slug, m.on, m.live])).toEqual([['winter', true, true], ['nye-2026', false, false]]);
  });

  await test.step('the list on the owner\'s phone says so too, without a reload', async () => {
    await expect(badge(pocket, "New Year's Eve")).toHaveText("Tonight's menu");
    await unlockPhone(pocket);
    await expect(now(pocket)).toHaveText("Tonight's menu: Winter.");
    await expect(badge(pocket, "New Year's Eve")).toHaveText('Hidden');
  });
});

test('two devices: a switch that was already flipped is not flipped again, and says so', async ({ stack, open }) => {
  const [winter, spring] = [await make(stack, WINTER), await make(stack, SPRING)];
  await switchMenu(stack, winter, true);
  const owner = await open('/parties/', { as: 'owner' });
  await expect(badge(owner, 'Winter')).toHaveText("Tonight's menu");
  await switchMenu(stack, spring, true); // on the phone, and that switches Winter off
  await row(owner, 'Winter').getByRole('button', { name: 'Switch off' }).click();
  await expect(owner.getByText('Winter is already off.')).toBeVisible();
  await expect(owner.locator('#confirm-dialog')).toBeHidden();
  await expect(now(owner)).toHaveText("Tonight's menu: Spring.");
  await expect(row(owner, 'Winter').getByRole('button', { name: 'Switch on' })).toBeFocused(); // still there for the keyboard
});

test('a slow answer to a switch never takes the page away from what the owner went on to do', async ({ stack, open }) => {
  const winter = await make(stack, WINTER);
  const owner = await open('/parties/', { as: 'owner' });
  let answer = () => {};
  await owner.route('**/parties/*/live', async r => {
    await new Promise<void>(go => { answer = go; });
    await r.continue();
  });
  const done = () => owner.waitForResponse(r => r.url().endsWith('/live'));

  await test.step('called off: the keyboard is still where it was', async () => {
    const button = row(owner, 'Winter').getByRole('button', { name: 'Switch on' });
    await button.press('Enter');
    await expect(owner.locator('#confirm-dialog')).toBeVisible();
    await owner.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });

  await test.step('from the list on to a new party', async () => {
    const asked = owner.waitForRequest('**/parties/*/live');
    await flip(owner, 'Winter', 'Switch on');
    await asked;
    await owner.getByRole('button', { name: 'New party' }).click();
    await owner.locator('#pm-name').fill('Birthday');
    const answered = done();
    answer();
    await answered;
    await expect(owner.getByText('Winter is tonight\'s menu.')).toBeVisible();
    await expect(owner.locator('#pm-name')).toHaveValue('Birthday');
  });

  await test.step('from the editor back to the list', async () => {
    await owner.goto('/parties/');
    await owner.goto(`/parties/#${winter.id}`);
    const asked = owner.waitForRequest('**/parties/*/live');
    await owner.locator('[data-live-btn]').click();
    await owner.locator('#confirm-dialog').getByRole('button', { name: 'Switch off' }).click();
    await asked;
    await owner.getByRole('link', { name: 'All menus' }).click();
    await expect(badge(owner, 'Winter')).toHaveText("Tonight's menu");
    answer();
    await expect(badge(owner, 'Winter')).toHaveText('Hidden');
    await expect(owner.locator('.pm-edit')).toHaveCount(0);
  });
});

test('a new menu can still change its mind about what it is for, and a party that is over says so', async ({ stack, open }) => {
  const owner = await open('/parties/#new', { as: 'owner' });
  const heading = owner.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('New party');
  await owner.locator('.pm-kind', { hasText: 'A season' }).click();
  await expect(heading).toHaveText('New seasonal menu');
  await expect(owner).toHaveURL(/#new-season$/);
  await owner.locator('.pm-kind', { hasText: 'A party' }).click();
  await expect(heading).toHaveText('New party');
  await expect(owner.locator('#pm-from')).toBeVisible();

  await make(stack, { ...NYE, slug: 'last-year', starts_on: '2025-12-31', listed: true });
  const card = await open('/menu/?m=last-year&signin', { as: 'customer', device: 'phone' });
  await expect(card.locator('[data-menu-banner]')).toContainText('This party is over.');
});

test('a menu built as a party can become a seasonal one, but not while it is on', async ({ stack, open }) => {
  const nye = await make(stack, { ...NYE, name: 'Winter drinks', slug: 'winter-drinks' });
  const owner = await open(`/parties/#${nye.id}`, { as: 'owner' });
  const [season, party] = [owner.getByRole('radio', { name: /^A season/ }), owner.getByRole('radio', { name: /^A party/ })];
  await expect(party).toBeChecked();
  await expect(owner.locator('#pm-from')).toHaveValue('2099-12-31');

  await switchMenu(stack, nye, true);
  await owner.reload();
  await expect(season).toBeDisabled();
  await expect(owner.getByText('Switch it off to change this.')).toBeVisible();
  await switchMenu(stack, nye, false);
  await owner.reload();

  await owner.locator('.pm-kind', { hasText: 'A season' }).click();
  await expect(owner.locator('#pm-from')).toBeHidden();
  await owner.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(owner.locator('[data-save-state]')).toHaveText('Saved');
  const saved = await stack.api<{ party: Menu & { starts_on: string | null } }>(`/parties/${nye.id}`, { as: 'owner' });
  expect(saved.body.party).toMatchObject({ kind: 'season', slug: 'winter-drinks', starts_on: null }); // same link, no date
});
