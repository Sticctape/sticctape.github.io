// Drinks that are not on tonight's menu: a guest can order any drink the bar can make, unless staff switch that off.
//
// Tonight's menu here is Final Ward and Painkiller. What the bar can make comes from the fake Bar Assistant's shelf. The API
// remembers it for five minutes, so each test empties its bottles before anyone opens a page. Our own bottle count is read
// every time.
import { addBottle, newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, PASSWORDS, test, type Page, type Stack } from './support/test.ts';
import type { Locator } from '@playwright/test';

const TAB_KEY = 'streeters.tabKey.v1'; // where the site keeps the guest's tab on their phone (src/lib/pos-api.ts)
const SEE_ALL = 'See everything we can make';

test.beforeEach(({ stack }) => {
  stack.ba.menu = [{ name: 'Tonight', slugs: ['final-ward', 'painkiller'] }];
  stack.ba.setStock('Citadelle Gin', false); // London Fog
});

const card = (page: Page, name: string) => page.locator('.card', { has: page.getByRole('heading', { name, exact: true }) });
const addTo = (page: Page, name: string) => card(page, name).getByRole('button', { name: `Add a ${name} to your round` });
const notice = (page: Page) => page.locator('[data-library-note]');
const staff = async (stack: Stack, path: string, body: unknown) => {
  const r = await stack.api(path, { method: 'POST', as: 'staff', body });
  expect(r.status, r.text).toBe(200);
};
const queued = async (stack: Stack) => (await stack.api<{ open: { items: { cocktail_name: string }[] }[] }>('/queue?v=2', { as: 'staff' }))
  .body.open.flatMap(r => r.items.map(i => i.cocktail_name));

test('a guest orders a drink that is not on the menu, and the bar can switch that off', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });

  await test.step('tonight\'s menu comes first, and below it is the way to everything else', async () => {
    await expect(phone.locator('.menu-section .card__title')).toHaveText(['Final Ward', 'Painkiller', 'Something custom', 'Everything we can make']);
    await expectNoSidewaysScroll(phone, 'the menu on a phone');
    await phone.getByRole('link', { name: SEE_ALL }).tap();
    await expect(notice(phone)).toContainText('Tonight\'s menu is the place to start');
    await expect(card(phone, 'Banana Stand')).toBeVisible();
    await expect(card(phone, 'London Fog'), 'a bottle for it is missing').toHaveCount(0);
    await expectNoSidewaysScroll(phone, 'everything we can make on a phone');
  });

  await test.step('two drinks go in the round, one from the list and one from its own page', async () => {
    await addTo(phone, 'Banana Stand').tap();
    await expect(card(phone, 'Banana Stand')).toContainText('1 in your round');
    await card(phone, 'Pink Pony Club').getByRole('link', { name: 'Pink Pony Club' }).tap();
    await expect(phone.locator('.detail__order')).toContainText('Off the menu');
    await expect(phone.getByRole('button', { name: 'Make it yours' }), 'changes are for the menu').toHaveCount(0);
    await phone.locator('.detail__order').getByRole('button', { name: 'Add to round' }).tap();
    await phone.locator('[data-open-cart]:visible').first().tap();
    await expect(phone.locator('.cart-item')).toHaveCount(2);
    await phone.locator('[data-cart-send]').tap();
    await phone.locator('#tab-name').fill('Mike');
    await phone.locator('#tab-dialog button[type=submit]').first().tap();
    await expect(phone.getByText('Your round of 2 is in the queue')).toBeVisible();
    expect(await queued(stack)).toEqual(['Banana Stand', 'Pink Pony Club']);
  });

  await (await newGuest(stack, 'Ann')).order('final-ward');
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  await ipad.locator('[data-start]').click();
  const item = (name: string) => ipad.locator('.q-item', { hasText: name });

  await test.step('the ticket says so, and has the recipe one tap away', async () => {
    await expect(item('Banana Stand')).toContainText('Off menu');
    await expect(item('Pink Pony Club')).toContainText('Off menu');
    await expect(item('Final Ward')).not.toContainText('Off menu');
    await expectNoSidewaysScroll(ipad, 'the queue on an iPad');
    await ipad.getByRole('button', { name: 'More for Banana Stand' }).click();
    await ipad.locator('#item-dialog').getByRole('button', { name: 'Recipe' }).click();
    const recipe = ipad.locator('#recipe-dialog');
    await expect(recipe.getByRole('heading', { name: 'Banana Stand' })).toBeVisible();
    await expect(recipe.locator('.q-recipe__list')).toContainText(/oz\s*Rittenhouse Rye Whiskey/);
    await expect(recipe.locator('.q-recipe__steps')).not.toBeEmpty();
    await expectNoSidewaysScroll(ipad, 'the recipe');
    await recipe.getByRole('button', { name: 'Done' }).click();
    await expect(ipad.locator('.q-round')).toHaveCount(2);
  });

  await test.step('the next guest\'s note is in sight, and a drink that is cancelled meanwhile says so', async () => {
    await ipad.setViewportSize({ width: 834, height: 500 }); // so that the recipe doesn't fit
    const panel = ipad.locator('#recipe-dialog .modal__panel');
    const recipe = async (row: Locator) => {
      await row.getByRole('button', { name: /^More for/ }).click();
      await ipad.locator('#item-dialog').getByRole('button', { name: 'Recipe' }).click();
      await expect(ipad.locator('.q-recipe__list')).not.toBeEmpty();
    };
    await recipe(item('Banana Stand'));
    await panel.evaluate(e => e.scrollTo(0, e.scrollHeight));
    expect(await panel.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    await ipad.locator('#recipe-dialog').getByRole('button', { name: 'Done' }).click();

    const zoe = await newGuest(stack, 'Zoe');
    const [hers] = await zoe.order({ type: 'menu', cocktail: 'banana-stand', notes: 'ALLERGIC to nuts' });
    await recipe(item('Banana Stand').filter({ hasText: 'ALLERGIC' }));
    expect(await panel.evaluate(e => e.scrollTop)).toBe(0);
    await expect(panel.getByText('ALLERGIC to nuts')).toBeInViewport();
    await expect(panel.locator('[data-recipe-gone]')).toBeHidden();
    const gone = await stack.api(`/items/${hers!.id}`, { method: 'DELETE', as: 'customer', tab: zoe.key });
    expect(gone.status, gone.text).toBe(200);
    await expect(panel.locator('[data-recipe-gone]')).toHaveText('This drink was cancelled. No need to make it.');
    await ipad.locator('#recipe-dialog').getByRole('button', { name: 'Done' }).click();
    await ipad.setViewportSize({ width: 1194, height: 834 });
  });

  await test.step('the bartender switches it off, with a round still on the guest\'s phone', async () => {
    await phone.goto('/cocktails/?in_stock=1');
    await addTo(phone, 'Banana Stand').tap();
    await ipad.locator('[data-controls]').click();
    const controls = ipad.locator('#controls-dialog');
    await expect(controls.locator('[data-ctl-off-menu-state]')).toHaveText('On: guests can order anything the bar can make');
    await expectNoSidewaysScroll(ipad, 'Bar controls');
    await controls.getByRole('button', { name: 'Switch off off-menu drinks' }).click();
    await expect(controls.locator('[data-ctl-off-menu-state]')).toHaveText('Off: tonight\'s menu only');
    await controls.getByRole('button', { name: 'Close' }).first().click();

    await phone.locator('[data-open-cart]:visible').first().tap();
    await phone.locator('[data-cart-send]').tap();
    await expect(phone.locator('[data-cart-error]')).toContainText('Banana Stand');
    expect(await queued(stack), 'the open drinks stay, nothing was added').toEqual(['Banana Stand', 'Pink Pony Club', 'Final Ward']);
  });

  await test.step('after that the library is only for reading, and the menu has no link', async () => {
    await phone.goto('/cocktails/?in_stock=1');
    await expect(card(phone, 'Banana Stand')).toBeVisible();
    await phone.goto('/cocktail/?s=banana-stand');
    await expect(phone.getByRole('heading', { name: 'Banana Stand' })).toBeVisible();
    await expect(phone.locator('.detail__order')).toHaveCount(0);
    await phone.goto('/menu/');
    await expect(card(phone, 'Something custom')).toBeVisible();
    await expect(phone.getByRole('link', { name: SEE_ALL })).toHaveCount(0);
    await addTo(phone, 'Painkiller').tap(); // the menu itself works as always
  });

  await test.step('and on again, once, also when a wet finger taps twice', async () => {
    await ipad.locator('[data-controls]').click();
    const sent: boolean[] = [];
    ipad.on('request', r => { if (r.url().endsWith('/bar/off-menu')) sent.push(r.postDataJSON().on); });
    await ipad.locator('[data-ctl-off-menu]').evaluate((b: HTMLButtonElement) => new Promise<void>(done => {
      new MutationObserver((_, o) => { o.disconnect(); setTimeout(() => { b.click(); done(); }, 300); }).observe(b, { childList: true });
      b.click();
    }));
    await expect(ipad.locator('[data-ctl-off-menu-state]')).toHaveText('On: guests can order anything the bar can make');
    expect(sent).toEqual([true]);
    await phone.goto('/cocktails/?in_stock=1');
    await expect(addTo(phone, 'Banana Stand')).toBeVisible();
  });
});

test('86, a finished bottle and a pause count for these drinks too', async ({ stack, open }) => {
  await openBar(stack);
  const rum = await addBottle(stack, { brand: 'Appleton', name: 'Estate', kind: 'rum', ingredient: 'Appleton Estate Jamaican Rum' });
  const phone = await open('/cocktails/?in_stock=1', { as: 'customer', device: 'phone' });
  await expect(addTo(phone, 'Banana Stand')).toBeVisible();
  await expect(addTo(phone, 'Midnight Banana Flip')).toBeVisible();

  await test.step('the bartender finds a drink that is not on the menu on the 86 list', async () => {
    const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
    await ipad.locator('[data-start]').click();
    await ipad.getByRole('button', { name: /^86 list/ }).click();
    const sheet = ipad.locator('#e86-dialog');
    await expect(sheet.locator('.q-86-menu__row')).toHaveCount(2);
    await sheet.getByRole('searchbox').fill('banana st');
    await expect(sheet.locator('.q-86-menu__row')).toHaveText(/Banana Stand/);
    await expect(sheet.locator('.q-86-menu__row')).toContainText('Off menu');
    await sheet.getByRole('searchbox').fill('captain\u2019s'); // the way an iPad types it
    await expect(sheet.locator('.q-86-menu__row')).toHaveText(/Captain's Ideal Daiquiri/);
    await sheet.getByRole('searchbox').fill('stand banana');
    await sheet.getByText('Banana Stand').click();
    await expect(sheet.locator('.q-86-menu__row.is-out')).toHaveCount(1);
    await sheet.getByRole('searchbox').fill('');
    await expect(sheet.locator('.q-86-menu__row'), 'it stays on the list while it is out').toHaveCount(3);
    await sheet.getByRole('searchbox').fill('no such drink');
    await expect(sheet.locator('.q-86-menu')).toHaveText('No drink found.');
    await ipad.route('**/api/v2/cocktails?*', r => r.abort());
    await sheet.getByRole('searchbox').fill('painkiller');
    await expect(sheet.locator('.q-86-menu'), 'tonight\'s menu is searched all the same').toHaveText(/Painkiller.*Could not look beyond tonight's menu/);
  });

  await test.step('a finished bottle takes its drink away at once', async () => {
    const r = await stack.api(`/bottles/${rum.id}/level`, { method: 'POST', as: 'owner', body: { level: 0 } });
    expect(r.status, r.text).toBe(200);
    const refused = await (await newGuest(stack)).send(['midnight-banana-flip']);
    expect([refused.status, refused.body.code]).toEqual([409, 'unavailable']);
  });

  await test.step('the guest sees both', async () => {
    await phone.goto('/cocktails/');
    await expect(card(phone, 'Banana Stand')).toContainText('Out tonight');
    await expect(addTo(phone, 'Banana Stand')).toHaveCount(0);
    for (const name of ['Midnight Banana Flip', 'London Fog']) {
      await expect(card(phone, name)).toContainText('Not on the shelf');
      await expect(addTo(phone, name)).toHaveCount(0);
    }
    await phone.goto('/cocktail/?s=midnight-banana-flip');
    await expect(phone.locator('.detail__order')).toContainText('We\'re missing something for this one.');
    await phone.goto('/cocktail/?s=banana-stand');
    await expect(phone.locator('.detail__order')).toContainText('Out tonight');
    await expect(phone.locator('.detail__order').getByRole('button')).toHaveCount(0);
  });

  await test.step('paused: the library says so, and nothing goes through', async () => {
    await staff(stack, '/bar/pause', { paused: true, message: 'Ice run, back in ten' });
    await phone.goto('/cocktails/?in_stock=1');
    await expect(notice(phone)).toContainText('Orders are paused. Ice run, back in ten');
    const refused = await (await newGuest(stack)).send(['pink-pony-club']);
    expect([refused.status, refused.body.code]).toEqual([409, 'paused']);
  });
});

test('a visitor signs in from the library and orders, and the kiosk stays on tonight\'s menu', async ({ stack, open }) => {
  const phone = await open('/menu/', { device: 'phone' });
  const locked = phone.locator('[data-locked]');
  await test.step('while the bar is closed the menu doesn\'t send anyone there', async () => {
    await expect(card(phone, 'Final Ward')).toBeVisible();
    await expect(phone.getByRole('link', { name: SEE_ALL })).toHaveCount(0);
  });

  await openBar(stack);
  await test.step('open: anyone sees the way there, and signing in is all it takes', async () => {
    await phone.goto('/menu/');
    await phone.getByRole('link', { name: SEE_ALL }).tap();
    await expect(phone.locator('[data-results] .card')).toHaveCount(4);
    await expect(phone.getByRole('button', { name: /to your round$/ })).toHaveCount(0);
    await expect(notice(phone)).toBeHidden();
    await locked.getByRole('button', { name: 'Sign in' }).tap();
    await phone.locator('#signin-password').fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await addTo(phone, 'Banana Stand').tap();
    await expect(card(phone, 'Banana Stand')).toContainText('1 in your round');
    await expect(card(phone, 'London Fog'), 'still only what we can make').toHaveCount(0);
    await expect(notice(phone)).toContainText('Tonight\'s menu is the place to start');
    await expect(locked).toBeHidden();
  });

  await test.step('the kiosk', async () => {
    const tablet = await open('/kiosk/', { as: 'staff', device: 'tablet' });
    await tablet.getByRole('button', { name: 'Start the kiosk' }).tap();
    await expect(tablet.locator('.k-card h2, .k-card h3')).toHaveText(['Final Ward', 'Painkiller']);
    await expect(tablet.getByText(SEE_ALL)).toHaveCount(0);
  });
});

test('"Order again" works for a drink that is not on the menu', async ({ stack, open }) => {
  await openBar(stack);
  const whiskey = await addBottle(stack, { brand: 'Rittenhouse', name: 'Rye', kind: 'rye', ingredient: 'Rittenhouse Rye Whiskey' });
  const mike = await newGuest(stack);
  const drinks = await mike.order('banana-stand', { type: 'menu', cocktail: 'pink-pony-club', notes: 'No egg white, allergic' });
  for (const d of drinks) {
    await staff(stack, `/items/${d.id}/status`, { status: 'ready', version: d.version });
    await staff(stack, `/items/${d.id}/status`, { status: 'completed', version: d.version + 1 });
  }

  const phone = await open('/about/', { as: 'customer', device: 'phone' });
  await phone.evaluate(([k, v]) => localStorage.setItem(k!, v!), [TAB_KEY, mike.key]);
  const drink = (name: string) => phone.locator('.hist-item', { hasText: name });
  const again = (name: string) => drink(name).getByRole('button', { name: 'Order again' });
  const history = async () => {
    await phone.goto('/orders/');
    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(drink('Pink Pony Club')).toBeVisible();
  };

  await history();
  await again('Pink Pony Club').tap();
  await phone.locator('[data-open-cart]:visible').first().tap();
  await expect(phone.locator('.cart-item')).toHaveCount(1);
  await expect(phone.locator('.cart-item')).toContainText('Pink Pony Club');
  await expect(phone.locator('.cart-item textarea'), 'the note comes with it').toHaveValue('No egg white, allergic');
  await phone.keyboard.press('Escape');

  await test.step('not when a bottle for it is finished', async () => {
    const r = await stack.api(`/bottles/${whiskey.id}/level`, { method: 'POST', as: 'owner', body: { level: 0 } });
    expect(r.status, r.text).toBe(200);
    await again('Banana Stand').tap();
    await expect(phone.getByText('We can\'t make a Banana Stand right now')).toBeVisible();
  });

  await test.step('and not at all with the switch off', async () => {
    await staff(stack, '/bar/off-menu', { on: false });
    await history();
    await expect(again('Pink Pony Club')).toHaveCount(0);
  });
});

test('a wish with something to avoid or without alcohol is asked for again as a wish, so that is not lost', async ({ stack, open }) => {
  await openBar(stack);
  const mike = await newGuest(stack);
  const wish = (extra: object) => ({ type: 'custom', custom: { base: 'whiskey', vibes: [], strength: 'normal', description: 'Something with banana', ...extra } });
  for (const [slug, extra] of [
    ['banana-stand', { avoid: 'egg white allergy' }], // off the menu
    ['final-ward', { avoid: 'egg white allergy' }], // on it
    ['painkiller', { no_alcohol: true }],
  ] as const) {
    const [drink] = await mike.order(wish(extra));
    await staff(stack, `/items/${drink!.id}/made`, { name: slug, slug });
    for (const status of ['ready', 'completed']) {
      const { version } = (await stack.api('/rounds/mine', { as: 'customer', tab: mike.key })).body.open[0].items[0];
      await staff(stack, `/items/${drink!.id}/status`, { status, version });
    }
  }
  const phone = await open('/about/', { as: 'customer', device: 'phone' });
  await phone.evaluate(([k, v]) => localStorage.setItem(k!, v!), [TAB_KEY, mike.key]);
  await phone.goto('/orders/');
  await phone.getByRole('tab', { name: 'History' }).tap();
  await expect(phone.locator('.hist-item')).toHaveCount(3);
  await expect(phone.getByRole('button', { name: 'Request again' })).toHaveCount(3);
  await expect(phone.getByRole('button', { name: 'Order again' })).toHaveCount(0);
  await phone.locator('.hist-item', { hasText: 'final-ward' }).getByRole('button', { name: 'Request again' }).tap();
  await expect(phone.locator('dialog[open] [name=avoid], dialog[open] #custom-avoid').first()).toHaveValue('egg white allergy');
});

test('a drink that joins the menu while the queue is open is not called "Off menu"', async ({ stack, open }) => {
  await openBar(stack);
  const mike = await newGuest(stack, 'Mike');
  await mike.order('painkiller', 'banana-stand');
  const ipad = await open('/about/', { as: 'staff', device: 'tablet' });
  const short = (page: Page) => page.route('**/api/v2/menu', async r => { // the menu from before Painkiller was on it
    const res = await r.fetch();
    const menu = await res.json();
    for (const c of menu.categories) c.items = c.items.filter((i: { name: string }) => i.name !== 'Painkiller');
    await r.fulfill({ response: res, json: menu });
  });
  const item = (name: string) => ipad.locator('.q-item', { hasText: name });
  const load = async () => {
    await short(ipad);
    await ipad.goto('/queue/');
    await ipad.locator('[data-start]').click();
    await expect(item('Painkiller')).toContainText('Off menu');
    await ipad.unroute('**/api/v2/menu');
  };

  await test.step('the 86 list looks again when it opens', async () => {
    await load();
    await ipad.getByRole('button', { name: /^86 list/ }).click();
    await expect(ipad.locator('#e86-dialog .q-86-menu__row')).toHaveCount(2);
    await ipad.keyboard.press('Escape');
    await expect(item('Painkiller')).not.toContainText('Off menu');
    await expect(item('Banana Stand')).toContainText('Off menu');
  });

  await test.step('and by itself, when something happens a while later', async () => {
    await load();
    await ipad.evaluate(() => { const now = Date.now; Date.now = () => now() + 3 * 60_000; });
    await (await newGuest(stack, 'Ann')).order('final-ward');
    await expect(item('Final Ward')).toBeVisible();
    await expect(item('Painkiller')).not.toContainText('Off menu');
    await expect(item('Banana Stand')).toContainText('Off menu');
  });
});

test('with nothing on tonight\'s menu there is still a way to order, and to 86', async ({ stack, open }) => {
  stack.ba.menu = [];
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  await expect(phone.getByText('Nothing on the menu yet')).toBeVisible();
  await phone.getByRole('link', { name: SEE_ALL }).tap();
  await expect(addTo(phone, 'Banana Stand')).toBeVisible();

  await (await newGuest(stack)).order('banana-stand');
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  await ipad.locator('[data-start]').click();
  await expect(ipad.locator('.q-item')).toContainText('Off menu');
  await ipad.getByRole('button', { name: /^86 list/ }).click();
  const sheet = ipad.locator('#e86-dialog');
  await expect(sheet.locator('.q-86-menu')).toHaveText('Nothing is on tonight\'s menu.');
  await sheet.getByRole('searchbox').fill('banana st');
  await expect(sheet.locator('.q-86-menu__row')).toContainText('Banana Stand');
});

test('the Recipe box shows the recipe however slow the lookups are, and says when the drink is gone', async ({ stack, open }) => {
  await openBar(stack);
  await (await newGuest(stack, 'Mike')).order('banana-stand');
  await (await newGuest(stack, 'Zoe')).order('banana-stand');
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  await ipad.locator('[data-start]').click();
  const box = ipad.locator('#recipe-dialog');
  const recipe = async (guest: string) => {
    await ipad.locator('.q-round').filter({ hasText: guest }).getByRole('button', { name: 'More for Banana Stand' }).click();
    await ipad.locator('#item-dialog').getByRole('button', { name: 'Recipe' }).click();
  };

  // Every lookup waits here until the test lets it go.
  const lookups: { answer: () => void; fail: () => void }[] = [];
  await ipad.route(/\/cocktails\/banana-stand/, async route => {
    const ok = await new Promise<boolean>(go => lookups.push({ answer: () => go(true), fail: () => go(false) }));
    await (ok ? route.continue() : route.fulfill({ status: 502, json: { error: 'Bar Assistant is not answering' } }));
  });

  await test.step('two tickets for the same drink: the first answer comes when the second box is already open', async () => {
    await recipe('Mike');
    await expect.poll(() => lookups.length).toBe(1);
    await box.getByRole('button', { name: 'Done' }).click();
    await recipe('Zoe');
    await expect.poll(() => lookups.length).toBe(2);
    await expect(box.getByText('Looking it up...')).toBeVisible();
    const first = ipad.waitForResponse(/\/cocktails\/banana-stand/);
    lookups[0]!.answer();
    await (await first).finished();
    lookups[1]!.fail();
    await expect(box.locator('.q-recipe__list')).toContainText('Rittenhouse Rye Whiskey');
  });

  await test.step('the bar is closed on another device while the box is open', async () => {
    await expect(box.locator('[data-recipe-gone]')).toBeHidden();
    const closed = await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'cancel' } });
    expect(closed.status, closed.text).toBe(200);
    await expect(box.locator('[data-recipe-gone]')).toHaveText(/^This drink (was cancelled\. No need to make it|is not in the queue anymore)\.$/);
    await ipad.waitForTimeout(500);
    await expect(box.locator('[data-recipe-gone]')).toBeVisible();
  });
});
