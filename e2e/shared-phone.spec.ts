// One phone, more than one guest, and a connection that comes and goes: nothing of the last guest may show up for the
// next one, and no drink may be ordered twice.
import { newGuest, openBar } from './support/bar.ts';
import { expect, PASSWORDS, test, type OpenOptions, type Page, type Stack } from './support/test.ts';

/** Opens a tab on My tab, the way a guest does. */
async function startTab(phone: Page, name: string): Promise<void> {
  await phone.getByRole('button', { name: 'Start a tab', exact: true }).tap();
  await phone.locator('#tab-name').fill(name);
  await phone.locator('#tab-dialog button[type=submit]').first().tap();
  await expect(phone.locator('#tab-dialog')).toBeHidden();
  await expect(phone.locator('main')).toContainText(name);
}
async function forgetPhone(phone: Page): Promise<void> {
  await phone.getByRole('tab', { name: 'Tab Options', exact: true }).tap();
  await phone.getByRole('button', { name: 'Forget this phone' }).tap();
  await phone.getByRole('button', { name: /Tap again/ }).tap();
  await expect(phone.getByRole('button', { name: 'Start a tab', exact: true })).toBeVisible();
}
/** The next time the phone asks for its rounds, the bar's answer hangs until the returned function lets it go. */
async function holdNextAnswer(phone: Page): Promise<() => Promise<void>> {
  let letGo = () => {};
  const gate = new Promise<void>(done => { letGo = done; });
  let arrived = () => {};
  const answered = new Promise<void>(done => { arrived = done; });
  let delivered: Promise<void> = Promise.resolve();
  await phone.route('**/api/v2/rounds/mine', route => {
    delivered = (async () => {
      const response = await route.fetch();
      arrived();
      await gate;
      await route.fulfill({ response });
    })();
    return delivered;
  }, { times: 1 });
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // as when the phone is unlocked
  await answered;
  return async () => { letGo(); await delivered; await phone.waitForTimeout(300); };
}
const openCart = (phone: Page) => phone.locator('[data-open-cart]:visible').first().tap();
async function add(phone: Page, name: string): Promise<void> {
  await phone.locator('.card', { has: phone.getByRole('heading', { name, exact: true }) }).getByRole('button', { name: new RegExp(`^Add a ${name}`) }).tap();
  await openCart(phone);
}
const send = (phone: Page) => phone.locator('[data-cart-send]').tap();
const arrivedAfterAll = 'Your earlier round did reach the bar after all: Final Ward.';
const stored = (phone: Page, key: string) => phone.evaluate(k => localStorage.getItem(k), key);

test("the next guest does not find the last one's name or tab code", async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/orders/', { as: 'customer', device: 'phone' });
  await phone.getByRole('button', { name: 'Open an existing tab' }).tap();
  await phone.locator('#tab-code').fill('K7QD');
  await phone.locator('#tab-dialog').press('Escape');
  await startTab(phone, 'Mike');
  await forgetPhone(phone);

  await phone.getByRole('button', { name: 'Start a tab', exact: true }).tap();
  await expect(phone.locator('#tab-name')).toHaveValue('');
  await phone.locator('#tab-dialog').press('Escape');
  await phone.getByRole('button', { name: 'Open an existing tab' }).tap();
  await expect(phone.locator('#tab-code')).toHaveValue('');
  await phone.locator('#tab-dialog').press('Escape');

  await test.step('nor when the last one did not forget the phone', async () => {
    await startTab(phone, 'Mike');
    await phone.getByRole('tab', { name: 'Tab Options', exact: true }).tap();
    await phone.getByRole('button', { name: 'Switch to another tab' }).tap();
    await phone.locator('[data-show-create]').tap();
    await expect(phone.locator('#tab-name')).toHaveValue('');
    await expect(phone.locator('#tab-name')).toBeFocused();
    // The new tab's rounds don't load: the page must not go on showing Mike's.
    await phone.route('**/api/v2/rounds/mine', route => route.fulfill({ status: 500, json: { error: 'down' } }), { times: 1 });
    await phone.locator('#tab-name').fill('Nina');
    await phone.locator('#tab-dialog button[type=submit]').first().tap();
    await expect(phone.locator('main')).toContainText('Nina');
    await expect(phone.locator('main')).not.toContainText('Mike');
  });
});

test("a late answer about a forgotten tab changes nothing, not even the next guest's tab", async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/orders/', { as: 'customer', device: 'phone' });

  await test.step('it does not bring the forgotten tab back', async () => {
    await startTab(phone, 'Mike');
    const deliver = await holdNextAnswer(phone);
    await forgetPhone(phone);
    await deliver();
    await expect(phone.getByRole('button', { name: 'Start a tab', exact: true })).toBeVisible();
    await expect(phone.locator('main')).not.toContainText('Mike');
    expect(await stored(phone, 'streeters.tab.v1')).toBeNull();
  });

  await test.step('it does not replace the tab of the next guest', async () => {
    await startTab(phone, 'Mike');
    const deliver = await holdNextAnswer(phone);
    await forgetPhone(phone);
    await startTab(phone, 'Nina');
    const key = await stored(phone, 'streeters.tabKey.v1');
    await deliver();
    await expect(phone.locator('main')).toContainText('Nina');
    await expect(phone.locator('main')).not.toContainText('Mike');
    expect(await stored(phone, 'streeters.tabKey.v1')).toBe(key);
  });
});

test('a first round that got no answer is not ordered twice, even on a phone with a fast clock', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  await phone.addInitScript(() => { const now = Date.now.bind(Date); Date.now = () => now() + 5000; });
  await phone.reload();
  await add(phone, 'Final Ward');
  await phone.route('**/api/v2/rounds', async route => { await route.fetch(); await route.abort(); }, { times: 1 });
  await send(phone);
  await phone.locator('#tab-name').fill('Mike');
  await phone.locator('#tab-dialog button[type=submit]').first().tap();
  await expect(phone.locator('[data-cart-error]')).toContainText('We could not reach the bar');
  await phone.keyboard.press('Escape');
  await add(phone, 'Painkiller');
  await send(phone);
  await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
  await expect(phone.locator('.cart-item')).toHaveCount(1);
});

test.describe('a page that dies while the round is on its way', () => {
  /** Mike sends one Final Ward. It reaches the bar, but his page dies before the answer is there, and he opens it again. */
  async function dieWhileSending(stack: Stack, open: (path: string, options?: OpenOptions) => Promise<Page>) {
    await openBar(stack);
    const guest = await newGuest(stack, 'Mike');
    const first = await open('/menu/', { as: 'customer', device: 'phone' });
    await first.evaluate(key => localStorage.setItem('streeters.tabKey.v1', key), guest.key);
    await first.reload();
    const ordered = async () => {
      const { body } = await stack.api('/rounds/mine', { as: guest.as, tab: guest.key });
      return body.open.flatMap((r: { items: { cocktail_name: string }[] }) => r.items.map(i => i.cocktail_name)).sort();
    };
    await add(first, 'Final Ward');
    await first.route('**/api/v2/rounds', async route => { await route.fetch(); }, { times: 1 });
    await send(first);
    await expect.poll(ordered).toEqual(['Final Ward']);
    // Dead at once, as when the phone needs the memory or the battery is empty. On a reload the page still gets to clean up.
    const crashed = first.waitForEvent('crash');
    const devtools = await first.context().newCDPSession(first);
    void devtools.send('Page.crash').catch(() => {});
    await crashed;
    return { phone: await open('/menu/', { sameVisitorAs: first }), ordered, guest };
  }
  /** Takes the only drink out of the round and closes it again. */
  async function emptyCart(phone: Page): Promise<void> {
    await openCart(phone);
    await phone.locator('.cart-item').getByRole('button', { name: /^Remove/ }).tap();
    await expect(phone.locator('.cart-item')).toHaveCount(0);
    await phone.keyboard.press('Escape');
  }
  test('adding a drink does not order the first one twice', async ({ stack, open }) => {
    const { phone, ordered } = await dieWhileSending(stack, open);
    await add(phone, 'Painkiller');
    await expect(phone.locator('.cart-item')).toHaveCount(2);
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
    await expect(phone.locator('.cart-item')).toHaveCount(1);
    await expect(phone.locator('.cart-item')).toContainText('Painkiller');
    await send(phone);
    await expect(phone.getByText('Your drink is in the queue')).toBeVisible();
    expect(await ordered()).toEqual(['Final Ward', 'Painkiller']);
  });

  test('swapping it for another drink tells the guest that the first one is coming', async ({ stack, open }) => {
    const { phone, ordered } = await dieWhileSending(stack, open);
    await emptyCart(phone);
    await add(phone, 'Painkiller');
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
    expect(await ordered()).toEqual(['Final Ward']);
    await expect(phone.locator('.cart-item')).toContainText('Painkiller');
    await send(phone);
    await expect(phone.getByText('Your drink is in the queue')).toBeVisible();
    expect(await ordered()).toEqual(['Final Ward', 'Painkiller']);
  });

  test('putting the same drink in again asks before ordering a second one', async ({ stack, open }) => {
    const { phone, ordered } = await dieWhileSending(stack, open);
    await emptyCart(phone);
    await add(phone, 'Final Ward');
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
    expect(await ordered()).toEqual(['Final Ward']);
    await send(phone); // told, and they do want another one
    await expect.poll(ordered).toEqual(['Final Ward', 'Final Ward']);
  });

  test('a lost round that was cancelled does not count', async ({ stack, open }) => {
    const { phone, ordered, guest } = await dieWhileSending(stack, open);
    const { body } = await stack.api('/rounds/mine', { as: guest.as, tab: guest.key });
    expect((await stack.api(`/items/${body.open[0].items[0].id}`, { method: 'DELETE', as: guest.as, tab: guest.key })).status).toBe(200);
    await emptyCart(phone);
    await add(phone, 'Painkiller');
    await send(phone);
    await expect(phone.getByText('Your drink is in the queue')).toBeVisible();
    expect(await ordered()).toContain('Painkiller');
  });

  test('when only the check fails, the guest can still order', async ({ stack, open }) => {
    const { phone, ordered } = await dieWhileSending(stack, open);
    await emptyCart(phone);
    await add(phone, 'Painkiller');
    const sendAnyway = phone.getByRole('button', { name: 'Send anyway' });
    await phone.route('**/api/v2/rounds/mine', route => route.abort());
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText('We still could not reach the bar');
    await expect(sendAnyway).toBeHidden();
    await phone.route('**/api/v2/rounds/mine', route => route.fulfill({ status: 500, json: { error: 'down' } }));
    await phone.getByRole('button', { name: 'Try again' }).tap();
    await expect(phone.locator('[data-cart-error]')).toContainText('could come twice');
    expect(await ordered()).toEqual(['Final Ward']);
    await sendAnyway.tap();
    await expect(phone.getByText('Your drink is in the queue')).toBeVisible();
    expect(await ordered()).toEqual(['Final Ward', 'Painkiller']);
  });

  test('forgetting the phone leaves nothing of that round for the next guest', async ({ stack, open }) => {
    const { phone } = await dieWhileSending(stack, open);
    const cart = async () => JSON.parse(await stored(phone, 'streeters.cart.v1') ?? '{}');
    await add(phone, 'Painkiller');
    await phone.goto('/orders/');
    await openCart(phone);
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);

    // The Painkiller is still on its way, and gets no answer, when the phone is forgotten.
    let fail = () => {};
    const gate = new Promise<void>(done => { fail = done; });
    await phone.route('**/api/v2/rounds', async route => { await gate; await route.abort(); }, { times: 1 });
    await send(phone);
    await phone.keyboard.press('Escape');
    await forgetPhone(phone);
    await expect(phone.getByText('This phone has forgotten your tab and the round you had not sent.')).toBeVisible();
    const failed = phone.waitForEvent('requestfailed');
    fail();
    await failed;
    await phone.waitForTimeout(300);
    expect(await cart()).toMatchObject({ items: [], unsure: null });
  });

  test("nor does the next guest read the last one's message", async ({ stack, open }) => {
    const { phone } = await dieWhileSending(stack, open);
    await add(phone, 'Painkiller');
    await phone.goto('/orders/');
    await openCart(phone);
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
    await phone.keyboard.press('Escape');
    await forgetPhone(phone);
    await expect(phone.locator('[data-cart-error]')).toBeEmpty();
  });

  test('a drink the bar declined is not among those on their way', async ({ stack, open }) => {
    await openBar(stack);
    const guest = await newGuest(stack, 'Mike');
    const phone = await open('/menu/', { as: 'customer', device: 'phone' });
    await phone.evaluate(key => localStorage.setItem('streeters.tabKey.v1', key), guest.key);
    await phone.reload();
    await add(phone, 'Final Ward');
    await phone.keyboard.press('Escape');
    await add(phone, 'Painkiller');
    await phone.route('**/api/v2/rounds', async route => { await route.fetch(); await route.abort(); }, { times: 1 });
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText('We could not reach the bar');
    const { body } = await stack.api('/rounds/mine', { as: guest.as, tab: guest.key });
    const painkiller = body.open[0].items.find((i: { cocktail_name: string }) => i.cocktail_name === 'Painkiller');
    expect((await stack.api(`/items/${painkiller.id}/status`, { method: 'POST', as: 'staff', body: { status: 'declined', version: painkiller.version } })).status).toBe(200);
    await phone.keyboard.press('Escape');
    await add(phone, 'Amelia');
    await send(phone);
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll); // "...after all: Final Ward."
  });

  test('nor is it ordered twice when the sign-in has ended too', async ({ stack, open }) => {
    const { phone, ordered } = await dieWhileSending(stack, open);
    await add(phone, 'Painkiller');
    // The phone still thinks it is signed in, the bar does not.
    await phone.route('**/api/v2/rounds/mine', route => route.fulfill({ status: 401, json: { error: 'Sign in again', code: 'unauthorized' } }), { times: 1 });
    await send(phone);
    await phone.locator('#signin-password').fill(PASSWORDS.customer);
    await phone.keyboard.press('Enter');
    await expect(phone.locator('[data-cart-error]')).toContainText(arrivedAfterAll);
    expect(await ordered()).toEqual(['Final Ward']);
  });
});
