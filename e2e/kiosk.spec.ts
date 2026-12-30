// The kiosk: one tablet by the bar, guests ordering one after the other without a phone. Staff switch it on. Nothing of
// one guest may be left for the next, no order may arrive twice, and the tablet can do nothing but order.
import { newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, PASSWORDS, signIn, test, type OpenOptions, type Page, type Stack } from './support/test.ts';

type Open = (path: string, options?: OpenOptions) => Promise<Page>;
interface KioskRound { id: string; tab: { id: string; name: string; kiosk: boolean }; items: { cocktail_name: string; notes: string; options: { sweet: string | null } | null }[] }

const rounds = async (stack: Stack) => (await stack.api<{ open: KioskRound[] }>('/queue?v=2', { as: 'staff' })).body.open;
const names = async (stack: Stack) => (await rounds(stack)).map(r => r.tab.name).sort();
const heading = (tablet: Page, name: string | RegExp) => tablet.getByRole('heading', { name });
const card = (tablet: Page, name: string) => tablet.locator('.k-card', { has: tablet.getByRole('heading', { name, exact: true }) });
const addDrink = (tablet: Page, name: string) => card(tablet, name).getByRole('button', { name: `Add ${name}` }).tap();
const send = (tablet: Page) => tablet.locator('[data-send]').tap();
async function order(tablet: Page, guest: string, ...drinks: string[]): Promise<void> {
  for (const d of drinks) await addDrink(tablet, d);
  await tablet.getByRole('button', { name: 'Review and send' }).tap();
  await tablet.locator('#kiosk-who').fill(guest);
  await send(tablet);
}
async function thanked(tablet: Page, guest: string): Promise<void> {
  await expect(heading(tablet, `Thanks, ${guest}`)).toBeVisible();
  await tablet.getByRole('button', { name: 'Done' }).tap();
}
/** The order box is closed, empty and unlocked, and no name is left anywhere on the page or in the browser. */
async function expectNothingLeftOf(tablet: Page, ...words: string[]): Promise<void> {
  await expect(tablet.locator('[data-bar]')).toBeHidden();
  await expect(tablet.locator('dialog[open]')).toHaveCount(0);
  const all = await tablet.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll('input')].map(i => i.value).join('|')
    + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  for (const w of words) expect(all).not.toContain(w);
}

/** A tablet whose clock the test can move, with the kiosk started by staff. */
async function startKiosk(open: Open): Promise<Page> {
  const tablet = await open('about:blank', { device: 'tablet' });
  await tablet.clock.install();
  await tablet.goto('/kiosk/');
  await tablet.getByRole('button', { name: 'Staff sign in' }).tap();
  await tablet.locator('#signin-password').fill(PASSWORDS.staff);
  await tablet.keyboard.press('Enter');
  await tablet.getByRole('button', { name: 'Start the kiosk' }).tap();
  await expect(tablet.locator('.k-card').first()).toBeVisible();
  return tablet;
}
/** Let the quiet retries of one send run out. */
async function waitOutRetries(tablet: Page): Promise<void> {
  await expect(async () => {
    await tablet.clock.runFor(4100);
    await expect(tablet.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 200 });
  }).toPass();
}

test('two guests order one after the other, on two tabs', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);

  await test.step('the first changes a drink and leaves a note', async () => {
    await card(tablet, 'Final Ward').getByRole('button', { name: /Make it yours/ }).tap();
    await tablet.locator('#options-dialog .chip-input', { hasText: /^Less sweet$/ }).tap();
    await tablet.getByRole('button', { name: 'Add to my order' }).tap();
    await addDrink(tablet, 'London Fog');
    await expect(tablet.locator('[data-bar-what]')).toHaveText('2 drinks: Final Ward, London Fog');
    await tablet.getByRole('button', { name: 'Review and send' }).tap();
    await send(tablet);
    await expect(tablet.locator('[data-order-error]')).toContainText('Tell us your name');
    await tablet.locator('#kiosk-who').fill('Mike');
    await tablet.locator('#kiosk-notes').fill('No nuts');
    await tablet.keyboard.press('Enter');
    await thanked(tablet, 'Mike');
    await expectNothingLeftOf(tablet, 'Mike', 'No nuts');
  });

  await test.step('the second waits for the thank-you to go by itself', async () => {
    await order(tablet, 'Ann', 'London Fog');
    await expect(heading(tablet, 'Thanks, Ann')).toBeVisible();
    await tablet.clock.runFor(8500);
    await expect(heading(tablet, 'What are you drinking?')).toBeVisible();
    await expectNothingLeftOf(tablet, 'Ann');
  });

  const [mike, ann] = await rounds(stack);
  expect([mike!.tab.name, ann!.tab.name]).toEqual(['Mike', 'Ann']);
  expect(mike!.tab.id).not.toBe(ann!.tab.id);
  expect([mike!.tab.kiosk, ann!.tab.kiosk]).toEqual([true, true]);
  expect(mike!.items.map(i => [i.cocktail_name, i.options?.sweet ?? null, i.notes])).toEqual([['Final Ward', 'less', 'No nuts'], ['London Fog', null, 'No nuts']]);
  await expect.poll(() => stack.ntfy.text()).toMatch(/Ann #\w{4} \(kiosk\): London Fog/);

  await test.step('the queue tells the bar to call the name', async () => {
    await newGuest(stack, 'Phone').then(g => g.order('final-ward'));
    const queue = await open('/queue/', { as: 'staff', device: 'tablet' });
    await expect(queue.locator('.q-round')).toHaveCount(3);
    await expect(queue.getByText('Kiosk: call the name')).toHaveCount(2);
  });
});

test('starting a kiosk leaves nothing of whoever used the tablet before', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await open('/menu/', { as: 'staff', device: 'tablet' });
  const add = () => tablet.locator('.card', { has: heading(tablet, 'Final Ward') }).getByRole('button', { name: 'Add a Final Ward' }).tap();
  const cart = () => tablet.evaluate(() => JSON.parse(localStorage.getItem('streeters.cart.v1') ?? '{}') as { items?: unknown[]; unsure?: unknown });
  await add();
  await tablet.locator('[data-open-cart]:visible').first().tap();
  await tablet.locator('[data-cart-send]').tap();
  await tablet.locator('#tab-name').fill('Old Guest');
  await tablet.locator('#tab-dialog button[type=submit]').first().tap();
  await expect(tablet.getByText('is in the queue').first()).toBeVisible();

  await tablet.goto('/menu/');
  await add();
  expect((await cart()).items, 'a drink they never sent').toHaveLength(1);

  const asked: { authorization?: string; tab?: string }[] = [];
  await tablet.goto('/kiosk/');
  await tablet.getByRole('button', { name: 'Start the kiosk' }).tap();
  await expect(tablet.locator('.k-card').first()).toBeVisible();
  tablet.on('request', r => { if (r.url().includes('/api/v2/')) asked.push({ authorization: r.headers()['authorization'], tab: r.headers()['x-tab-key'] }); });
  expect(await tablet.evaluate(() => Object.keys(localStorage).filter(k => /session|tabKey|guestName/i.test(k)))).toEqual([]);
  expect(await cart()).toMatchObject({ items: [], unsure: null });
  await expectNothingLeftOf(tablet, 'Old Guest');

  await order(tablet, 'Ann', 'Final Ward');
  await thanked(tablet, 'Ann');
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter(a => a.authorization || a.tab), 'requests with a login or a tab').toEqual([]);

  await test.step('it fits the screen, and every page leads back to it', async () => {
    await expectNoSidewaysScroll(tablet, 'the kiosk');
    await tablet.setViewportSize({ width: 834, height: 1194 });
    await expectNoSidewaysScroll(tablet, 'the kiosk held upright');
    for (const path of ['/menu/?signin', '/orders/', '/bottles/', '/kiosk/?signin', '/kiosk/?cart']) {
      await tablet.goto(path);
      await tablet.waitForURL(/\/kiosk\//);
      await expect(tablet.locator('.k-card').first(), path).toBeVisible();
      await expect(tablet.locator('dialog[open]'), path).toHaveCount(0);
    }
  });
});

test('an order that is left alone clears itself', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);
  await addDrink(tablet, 'Final Ward');
  await tablet.getByRole('button', { name: 'Review and send' }).tap();
  await tablet.locator('#kiosk-who').fill('Ghost');
  await tablet.clock.runFor(46_000);
  await expect(heading(tablet, 'Still there?')).toBeVisible();
  await tablet.getByRole('button', { name: "I'm still here" }).tap();
  await tablet.clock.runFor(20_000);
  await expect(tablet.locator('#kiosk-who')).toHaveValue('Ghost');
  await tablet.clock.runFor(61_000);
  await expectNothingLeftOf(tablet, 'Ghost');
  expect(await rounds(stack)).toEqual([]);
});

test('an order whose answer gets lost arrives once', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);
  const keys: string[] = [];
  let lose = 0;
  let reach = true;
  await tablet.route('**/api/v2/kiosk/rounds', async route => {
    keys.push(route.request().headers()['idempotency-key']!);
    if (lose-- <= 0) return route.continue();
    if (reach) await route.fetch();
    return route.abort();
  });

  await test.step('once: the tablet asks again by itself', async () => {
    lose = 1;
    await order(tablet, 'Lost', 'Final Ward');
    await expect.poll(() => keys.length).toBe(1);
    await expect(async () => {
      await tablet.clock.runFor(1600);
      await expect(heading(tablet, 'Thanks, Lost')).toBeVisible({ timeout: 200 });
    }).toPass();
    await tablet.getByRole('button', { name: 'Done' }).tap();
    expect(new Set(keys).size).toBe(1);
    expect(await names(stack)).toEqual(['Lost']);
  });

  await test.step('every time: the order is locked until the guest tries again', async () => {
    keys.length = 0;
    lose = 3;
    await order(tablet, 'Unsure', 'Final Ward');
    await waitOutRetries(tablet);
    await expect(tablet.locator('#kiosk-who')).toBeDisabled();
    await expect(tablet.getByRole('button', { name: /^Take the/ })).toBeDisabled();
    await tablet.getByRole('button', { name: 'Try again' }).tap();
    await thanked(tablet, 'Unsure');
    expect(new Set(keys).size).toBe(1);
    expect(await names(stack)).toEqual(['Lost', 'Unsure']);
  });

  await test.step('and the guest gives up: the screen says to check with the bartender', async () => {
    lose = Infinity;
    reach = false;
    await order(tablet, 'Maybe', 'Final Ward');
    await waitOutRetries(tablet);
    await tablet.locator('#kiosk-order').getByRole('button', { name: 'Start over' }).tap();
    await expect(heading(tablet, 'Check with the bartender')).toBeVisible();
    await expectNothingLeftOf(tablet, 'Maybe');
    await tablet.clock.runFor(16_000);
    await expect(heading(tablet, 'What are you drinking?')).toBeVisible();
    expect(await names(stack)).toEqual(['Lost', 'Unsure']);
  });
});

test('a card on the tablet says what is in the drink, without its story', async ({ stack, open }) => {
  stack.ba.cocktail('painkiller').description = 'Tiki comfort under a snowdrift of nutmeg. Contains tree nuts.';
  await openBar(stack);
  const tablet = await startKiosk(open);
  await expect(card(tablet, 'Painkiller').locator('.card__ingredients')).toContainText('Pineapple Juice');
  await expect(card(tablet, 'Painkiller').locator('.card__allergy')).toHaveText('Contains tree nuts.');
  await expect(tablet.locator('.k-card .card__desc')).toHaveCount(0);
});

test('the tablet follows the bar: a drink that ran out, a pause, the end of the night', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);
  const staff = (path: string, body?: unknown) => stack.api(path, { method: 'POST', as: 'staff', body });

  await addDrink(tablet, 'Final Ward');
  await addDrink(tablet, 'London Fog');
  await staff('/menu/86', { slug: 'final-ward', out: true });
  await tablet.getByRole('button', { name: 'Review and send' }).tap();
  await tablet.locator('#kiosk-who').fill('Sue');
  await send(tablet);
  await expect(tablet.locator('[data-order-error]')).toContainText('We just ran out of Final Ward');
  await send(tablet);
  await thanked(tablet, 'Sue');
  expect((await rounds(stack)).map(r => r.items.map(i => i.cocktail_name))).toEqual([['London Fog']]);
  await expect(card(tablet, 'Final Ward')).toContainText('Out tonight');
  await expect(card(tablet, 'Final Ward').getByRole('button')).toHaveCount(0);

  await staff('/bar/pause', { paused: true, message: 'Back in ten' });
  await tablet.clock.runFor(16_000);
  await expect(tablet.locator('[data-banner]')).toContainText('Back in ten');
  await expect(tablet.locator('[data-add]')).toHaveCount(0);

  await staff('/bar/pause', { paused: false });
  await tablet.clock.runFor(16_000);
  await expect(tablet.locator('[data-add]').first()).toBeVisible();

  await staff('/bar/close', { open_items: 'cancel' });
  await tablet.clock.runFor(16_000);
  await expect(tablet.locator('[data-add]')).toHaveCount(0);
});

test('the staff box leaves the focus where somebody types, also when the tablet is slow', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);
  const field = tablet.locator('#kiosk-code');
  // The box puts the focus on a button one frame after it opens. Here that frame comes when the test says so.
  const holdFrames = () => tablet.evaluate(() => {
    const w = window as Window & { nextFrame?: () => void };
    const real = w.requestAnimationFrame;
    const held: FrameRequestCallback[] = [];
    w.requestAnimationFrame = draw => held.push(draw);
    w.nextFrame = () => { w.requestAnimationFrame = real; for (const draw of held) draw(performance.now()); };
  });
  const nextFrame = () => tablet.evaluate(() => (window as Window & { nextFrame?: () => void }).nextFrame!());

  await holdFrames();
  await tablet.getByRole('button', { name: 'Staff', exact: true }).tap();
  await field.fill(PASSWORDS.customer);
  await nextFrame();
  await expect(field).toBeFocused();
  await tablet.keyboard.press('Enter');
  await expect(tablet.locator('[data-staff-error]')).toHaveText('That password did not work.');
  await expect(tablet).toHaveURL(/\/kiosk\/$/);
  await tablet.locator('#kiosk-staff').getByRole('button', { name: 'Close' }).tap();

  // Nobody touched anything: not in the password field, because that brings the keyboard up.
  await holdFrames();
  await tablet.getByRole('button', { name: 'Staff', exact: true }).tap();
  await expect(field).toBeVisible();
  await nextFrame();
  await expect(tablet.getByRole('button', { name: 'Open the bar queue' })).toBeFocused();
});

test('a kiosk lasts the party, and staff end it from the queue or on the tablet', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);

  await test.step('five hours later nobody has to sign in', async () => {
    for (let i = 0; i < 30; i++) await tablet.clock.fastForward(600_000);
    await expect(tablet.locator('.k-card').first()).toBeVisible();
    await expect(tablet.locator('dialog[open]')).toHaveCount(0);
    await order(tablet, 'Late', 'Final Ward');
    await thanked(tablet, 'Late');
  });

  await test.step('the wrong password does not get a guest out, the staff password does', async () => {
    await tablet.getByRole('button', { name: 'Staff', exact: true }).tap();
    await tablet.locator('#kiosk-code').fill(PASSWORDS.customer);
    await tablet.keyboard.press('Enter');
    await expect(tablet.locator('[data-staff-error]')).toHaveText('That password did not work.');
    await tablet.locator('#kiosk-code').fill(PASSWORDS.staff);
    await tablet.keyboard.press('Enter');
    await expect(heading(tablet, 'This kiosk is off')).toBeVisible();
    await tablet.goto('/menu/');
    await expect(tablet).toHaveURL(/\/menu\/$/);
  });

  await test.step('a guest login cannot start one', async () => {
    const mine = await open('/kiosk/', { as: 'customer', device: 'tablet' });
    await expect(mine.getByText('Setting up a kiosk takes')).toBeVisible();
    await expect(mine.getByRole('button', { name: 'Start the kiosk' })).toHaveCount(0);
  });

  await test.step('switched off from the queue in the middle of an order', async () => {
    const second = await startKiosk(open);
    await addDrink(second, 'Final Ward');
    const queue = await open('/queue/', { device: 'tablet' });
    await signIn(queue, 'staff');
    await queue.locator('[data-controls]').click();
    await queue.locator('[data-ctl-kiosks]').getByRole('button', { name: 'Switch off' }).click(); // off-menu drinks have one too
    await queue.locator('#confirm-dialog').getByRole('button', { name: 'Switch off' }).click();
    await expect(queue.getByText('None on')).toBeVisible();
    await second.getByRole('button', { name: 'Review and send' }).tap();
    await second.locator('#kiosk-who').fill('Nope');
    await send(second);
    await expect(heading(second, 'This kiosk is off')).toBeVisible();
    expect(await names(stack)).toEqual(['Late']);
  });
});
