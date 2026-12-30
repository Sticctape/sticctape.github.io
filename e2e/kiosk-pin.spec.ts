// The bar queue on a kiosk tablet. Guests hold it, so the queue opens with the tablet's own PIN, on that tablet only, and
// locks again by itself. Nobody has to type the staff password there more than once.
import { newGuest, openBar } from './support/bar.ts';
import { expect, expectNoScrollBar, expectNoSidewaysScroll, PASSWORDS, test, type OpenOptions, type Page, type Stack } from './support/test.ts';

type Open = (path: string, options?: OpenOptions) => Promise<Page>;
const PIN = '4071';

const lock = (tablet: Page) => tablet.locator('.pin-gate');
const pad = (tablet: Page) => tablet.getByText('Type the PIN of this tablet.');
const queue = (tablet: Page) => tablet.locator('.q-round, .state--empty');
const menu = (tablet: Page) => tablet.locator('.k-card').first();
const say = (tablet: Page) => tablet.locator('.pin-gate__say');
async function typePin(tablet: Page, pin: string): Promise<void> {
  for (const d of pin) await lock(tablet).getByRole('button', { name: d, exact: true }).tap();
}
const staffButton = (tablet: Page) => tablet.getByRole('button', { name: 'Staff', exact: true }).tap();

/** A tablet whose clock the test can move, set up by staff. */
async function startKiosk(open: Open, pin?: string, options: OpenOptions = {}): Promise<Page> {
  const tablet = await open('about:blank', { device: 'tablet', ...options });
  await tablet.clock.install();
  await tablet.goto('/kiosk/');
  await tablet.getByRole('button', { name: 'Staff sign in' }).tap();
  await tablet.locator('#signin-password').fill(PASSWORDS.staff);
  await tablet.keyboard.press('Enter');
  if (pin) await tablet.locator('#kiosk-pin').fill(pin);
  await tablet.getByRole('button', { name: 'Start the kiosk' }).tap();
  await expect(menu(tablet)).toBeVisible();
  return tablet;
}
const kiosks = async (stack: Stack) => (await stack.api<{ kiosks: { id: string; pin: boolean }[] }>('/kiosks', { as: 'staff' })).body.kiosks;
/** Nothing of a login or the PIN is in the browser's storage. */
async function expectNoLoginKept(tablet: Page): Promise<void> {
  const kept = await tablet.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(kept).not.toMatch(/session|eyJ|4071/);
}

test('the PIN swaps the tablet between the menu and the queue', async ({ stack, open }) => {
  await openBar(stack);
  await (await newGuest(stack, 'Phone')).order('final-ward');
  const tablet = await startKiosk(open, PIN);

  await test.step('Staff, four taps, and the queue works', async () => {
    await staffButton(tablet);
    await expect(pad(tablet)).toBeVisible();
    await expect(tablet.locator('.q-round')).toHaveCount(0);
    await expectNoSidewaysScroll(tablet, 'the lock');
    await typePin(tablet, PIN);
    await expect(tablet.locator('.q-round')).toHaveCount(1);
    await expect(tablet.locator('[data-start]')).toBeHidden();
    await tablet.locator('.q-round').getByRole('button', { name: /^Start/ }).first().tap();
    await expect(tablet.locator('.q-round')).toContainText(/Making/i);
    await expect(tablet.locator('[data-conn]')).toHaveText('Live');
    await expectNoSidewaysScroll(tablet, 'the queue');
    await expectNoLoginKept(tablet);
  });

  await test.step('Lock leads back to the menu, and a guest can order', async () => {
    await tablet.getByRole('button', { name: /^Lock the queue/ }).tap();
    await expect(menu(tablet)).toBeVisible();
    await expectNoLoginKept(tablet);
    await tablet.getByRole('button', { name: 'Add Final Ward' }).tap();
    await tablet.getByRole('button', { name: 'Review and send' }).tap();
    await tablet.locator('#kiosk-who').fill('Ann');
    await tablet.locator('[data-send]').tap();
    await expect(tablet.getByRole('heading', { name: 'Thanks, Ann' })).toBeVisible();
    await tablet.getByRole('button', { name: 'Done' }).tap();
  });

  await test.step('a reload, the address bar and the Back button all find it locked', async () => {
    await tablet.goto('/queue/');
    await typePin(tablet, PIN);
    await expect(tablet.locator('.q-round')).toHaveCount(2);
    await tablet.reload();
    await expect(pad(tablet)).toBeVisible();
    await expect(tablet.locator('.q-round')).toHaveCount(0);
    await typePin(tablet, PIN);
    await expect(tablet.locator('.q-round')).toHaveCount(2);
    await tablet.goto('/stats/');
    await expect(menu(tablet)).toBeVisible();
    await tablet.goBack();
    await expect(tablet.locator('.q-round')).toHaveCount(0);
    await expectNoLoginKept(tablet);
  });

  await test.step('after all that it is still set up', async () => {
    await tablet.goto('/kiosk/');
    await expect(menu(tablet)).toBeVisible();
    expect(await kiosks(stack)).toEqual([expect.objectContaining({ pin: true })]);
    await tablet.keyboard.press('Tab');
    await staffButton(tablet);
    await expect(pad(tablet)).toBeVisible();
    await tablet.keyboard.type(PIN); // a keyboard works too
    await expect(tablet.locator('.q-round')).toHaveCount(2);
  });
});

test('a guest who tries PINs does not get in', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open, PIN);
  await staffButton(tablet);
  for (let n = 1; n < 5; n++) {
    await typePin(tablet, '9999');
    await expect(say(tablet)).toHaveText('Wrong PIN. Try again.');
    await expect(tablet.locator('.pin-dots .is-on')).toHaveCount(0);
  }
  await typePin(tablet, '9999');
  await expect(say(tablet)).toContainText('Wait a minute');
  await typePin(tablet, PIN);
  await expect(say(tablet)).toContainText('Wait a minute');
  await expect(queue(tablet)).toHaveCount(0);

  await test.step('the staff password gets past that, and sets a new PIN', async () => {
    await tablet.getByRole('button', { name: 'Forgot the PIN?' }).tap();
    const save = tablet.getByRole('button', { name: 'Save the PIN and open the queue' });
    await save.tap();
    await expect(say(tablet)).toHaveText('Type the staff password.');
    await tablet.locator('#gate-password').fill(PASSWORDS.customer);
    await tablet.locator('#gate-pin').fill('5190');
    await save.tap();
    await expect(say(tablet)).toHaveText('That password did not work.');
    await tablet.locator('#gate-password').fill(PASSWORDS.staff);
    await tablet.locator('#gate-pin').fill('1234');
    await save.tap();
    await expect(say(tablet)).toContainText('too easy to guess');
    await tablet.locator('#gate-pin').fill('5190');
    await tablet.keyboard.press('Enter');
    await expect(queue(tablet).first()).toBeVisible();
    await tablet.reload();
    await typePin(tablet, PIN);
    await expect(say(tablet)).toHaveText('Wrong PIN. Try again.');
    await typePin(tablet, '5190');
    await expect(queue(tablet).first()).toBeVisible();
  });
});

test('the tablet goes back to the menu by itself', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open, PIN);

  await test.step('from the lock after a minute', async () => {
    await staffButton(tablet);
    await expect(pad(tablet)).toBeVisible();
    await tablet.clock.runFor(50_000);
    await expect(pad(tablet)).toBeVisible();
    await tablet.clock.runFor(12_000);
    await expect(menu(tablet)).toBeVisible();
  });

  await test.step('from the open queue when nobody touches it for a quarter of an hour', async () => {
    await staffButton(tablet);
    await typePin(tablet, PIN);
    await expect(queue(tablet).first()).toBeVisible();
    await tablet.clock.runFor(14 * 60_000);
    await expect(queue(tablet).first()).toBeVisible();
    await tablet.locator('.q-bar__title').tap();
    await tablet.clock.runFor(14 * 60_000);
    await expect(queue(tablet).first()).toBeVisible();
    await tablet.clock.runFor(61_000);
    await expect(menu(tablet)).toBeVisible();
    await staffButton(tablet);
    await expect(pad(tablet)).toBeVisible();
  });
});

test('a kiosk without a PIN gets one the first time staff open the queue', async ({ stack, open }) => {
  await openBar(stack);
  const tablet = await startKiosk(open);

  await test.step('in the middle of a guest\'s order it asks first', async () => {
    await tablet.getByRole('button', { name: 'Add Final Ward' }).tap();
    await staffButton(tablet);
    await expect(tablet.locator('[data-staff-lost]')).toBeVisible();
    await tablet.locator('#kiosk-staff').getByRole('button', { name: 'Close' }).tap();
    await expect(tablet.locator('[data-bar-what]')).toHaveText('1 drink: Final Ward');
  });

  await staffButton(tablet);
  await tablet.getByRole('button', { name: 'Open the bar queue' }).tap();
  await tablet.locator('#gate-password').fill(PASSWORDS.staff);
  await tablet.locator('#gate-pin').fill(PIN);
  await tablet.keyboard.press('Enter');
  await expect(queue(tablet).first()).toBeVisible();
  await tablet.getByRole('button', { name: /^Lock the queue/ }).tap();
  await expect(menu(tablet)).toBeVisible();
  await expect(tablet.locator('[data-bar]')).toBeHidden();
  await staffButton(tablet);
  await typePin(tablet, PIN);
  await expect(queue(tablet).first()).toBeVisible();
});

test('switching the kiosk off closes the queue it opened', async ({ stack, open }) => {
  await openBar(stack);
  const far = await startKiosk(open, PIN);
  const near = await startKiosk(open, PIN);
  for (const tablet of [far, near]) {
    await staffButton(tablet);
    await typePin(tablet, PIN);
    await expect(queue(tablet).first()).toBeVisible();
    // Never the owner's pages, whoever set it up.
    await tablet.locator('[data-controls]').tap();
    await expect(tablet.locator('[data-ctl-owner]')).toBeHidden();
    await expect(tablet.locator('[data-ctl-use-kiosk]')).toBeHidden();
    await expect(tablet.getByText('Opens the queue with its PIN')).toHaveCount(2);
    if (tablet === far) await tablet.locator('#controls-dialog').getByRole('button', { name: 'Close' }).first().tap();
  }

  await test.step('the other one, from here', async () => {
    const row = near.locator('[data-ctl-kiosks] .q-ctl__row').filter({ hasNotText: 'This tablet' });
    await row.getByRole('button', { name: 'Switch off' }).tap();
    await near.locator('#confirm-dialog').getByRole('button', { name: 'Switch off' }).tap();
    await expect(near.locator('[data-ctl-kiosks] .q-ctl__row')).toHaveCount(1);
    await expect(async () => {
      await far.clock.runFor(31_000);
      await expect(far.getByRole('button', { name: 'Staff sign in' })).toBeVisible({ timeout: 500 });
    }).toPass();
    expect(await far.evaluate(() => Object.keys(localStorage).filter(k => /kiosk|session/.test(k)))).toEqual([]);
  });

  await test.step('and this one', async () => {
    await near.locator('[data-ctl-kiosks]').getByRole('button', { name: 'Switch off' }).tap();
    await expect(near.locator('#confirm-dialog')).toContainText('the queue closes here');
    await near.locator('#confirm-dialog').getByRole('button', { name: 'Switch off' }).tap();
    await expect(near.getByRole('button', { name: 'Staff sign in' })).toBeVisible();
    expect(await kiosks(stack)).toEqual([]);
  });
});

test('a slow or missing line leaves nothing open, and the tablet not stuck', async ({ stack, open }) => {
  await openBar(stack);
  const guest = await newGuest(stack, 'Phone');
  await guest.order('final-ward');
  const tablet = await startKiosk(open, PIN);
  const toQueue = async () => {
    await staffButton(tablet);
    await typePin(tablet, PIN);
    await expect(tablet.locator('.q-round')).toHaveCount(1);
  };

  await test.step('Lock closes the queue before the menu is there, and the tap right before it still counts', async () => {
    await toQueue();
    let menuAnswers = () => {};
    let bartenderAnswers = () => {};
    const slowMenu = new Promise<void>(done => { menuAnswers = done; });
    const slowTap = new Promise<void>(done => { bartenderAnswers = done; });
    const asked: string[] = [];
    await tablet.route('**/kiosk/', async r => { asked.push(r.request().method()); await slowMenu; await r.fallback(); });
    await tablet.route('**/api/v2/items/*/status', async r => { await slowTap; await r.fallback(); });
    await tablet.locator('.q-round').getByRole('button', { name: /^Start/ }).first().tap();
    await expect(tablet.locator('.q-round')).toContainText(/Making/i);
    await tablet.getByRole('button', { name: /^Lock the queue/ }).tap();
    await expect(tablet.locator('.q-round')).toHaveCount(0);
    await expect(tablet.getByText('One moment')).toBeVisible();
    await expect(tablet).toHaveURL(/\/queue\/$/);
    expect(asked).toEqual([]); // it waits for the tap first
    bartenderAnswers();
    await expect.poll(() => asked).toEqual(['HEAD']);
    menuAnswers();
    await expect(menu(tablet)).toBeVisible();
    expect(asked).toEqual(['HEAD', 'GET']);
    await tablet.unrouteAll();
    await toQueue();
    await expect(tablet.locator('.q-round')).toContainText(/Making/i);
  });

  await test.step('no line: the queue closes all the same, and the menu comes back with the line', async () => {
    await tablet.route('**/kiosk/', r => r.abort());
    await tablet.clock.runFor(15 * 60_000 + 1000);
    await expect(tablet.locator('.q-round')).toHaveCount(0);
    await expect(tablet.getByText('One moment')).toBeVisible();
    await tablet.unrouteAll();
    await expect(menu(tablet)).toBeVisible();
  });

  await test.step('no line: Staff stays on the menu and says so', async () => {
    await tablet.route('**/queue/', r => r.abort());
    await staffButton(tablet);
    await expect(tablet.getByText('No connection. Try again in a moment.')).toBeVisible();
    await expect(menu(tablet)).toBeVisible();
    await tablet.unrouteAll();
    await toQueue();
  });

  await test.step('the lock can\'t reach the bar: one tap on Try again is enough', async () => {
    await tablet.route('**/api/v2/kiosk', r => r.abort());
    await tablet.reload();
    const again = tablet.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await tablet.unrouteAll();
    let answer = () => {};
    const slow = new Promise<void>(done => { answer = done; });
    await tablet.route('**/api/v2/kiosk', async r => { await slow; await r.fallback(); });
    await again.tap();
    await expect(tablet.getByText('One moment')).toBeVisible();
    await expect(again).toHaveCount(0);
    answer();
    await typePin(tablet, PIN);
    await expect(tablet.locator('.q-round')).toHaveCount(1);
  });
});

test('in the kitchen panel\'s frame, its two buttons use the same PIN', async ({ stack, open }) => {
  await openBar(stack);
  await (await newGuest(stack, 'Phone')).order('final-ward');
  const panel = await open('about:blank', { device: 'tablet' });
  await panel.route('**/panel-test', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><title>Panel</title><p id="up"></p>
      <button onclick="f.src='/kiosk/'">Order</button><button onclick="f.src='/queue/?kiosk'">Queue</button>
      <iframe id="f" src="/queue/?kiosk" style="width:1100px;height:680px;border:0" sandbox="allow-scripts allow-same-origin allow-forms allow-modals"></iframe>
      <script>const f = document.getElementById('f'); addEventListener('message', e => { if (e.source === f.contentWindow) document.getElementById('up').textContent = e.data.streeters; });</script>`,
  }));
  await panel.goto('/panel-test');
  const frame = panel.frameLocator('#f');
  const up = panel.locator('#up');

  await test.step('nothing set up yet: both lead to the set-up', async () => {
    await expect(frame.getByRole('button', { name: 'Staff sign in' })).toBeVisible();
    await expect(up).toHaveText('kiosk');
    await frame.getByRole('button', { name: 'Staff sign in' }).tap();
    await frame.locator('#signin-password').fill(PASSWORDS.staff);
    await panel.keyboard.press('Enter');
    await frame.locator('#kiosk-pin').fill(PIN);
    await frame.getByRole('button', { name: 'Start the kiosk' }).tap();
    await expect(frame.locator('.k-card').first()).toBeVisible();
  });

  await test.step('and then they swap', async () => {
    await panel.getByRole('button', { name: 'Queue' }).tap();
    await expect(up).toHaveText('queue');
    for (const d of PIN) await frame.locator('.pin-gate').getByRole('button', { name: d, exact: true }).tap();
    await expect(frame.locator('.q-round')).toHaveCount(1);
    await frame.getByRole('button', { name: /^Lock the queue/ }).tap();
    await expect(up).toHaveText('kiosk');
    await frame.getByRole('button', { name: 'Staff', exact: true }).tap();
    await expect(up).toHaveText('queue');
    await expect(frame.locator('.pin-gate')).toBeVisible();
    await panel.getByRole('button', { name: 'Order' }).tap();
    await expect(frame.locator('.k-card').first()).toBeVisible();
  });

  await test.step('the logo on the lock leads to the menu: the frame may not show the home page', async () => {
    await panel.getByRole('button', { name: 'Queue' }).tap();
    await expect(frame.locator('.pin-gate')).toBeVisible();
    await frame.locator('.q-bar__brand').tap();
    await expect(up).toHaveText('kiosk');
    await expect(frame.locator('.k-card').first()).toBeVisible();
  });

  await test.step('switched off in another frame of this browser: the menu goes too', async () => {
    await panel.evaluate(() => localStorage.removeItem('streeters.kiosk.v1'));
    await expect(frame.getByRole('button', { name: 'Staff sign in' })).toBeVisible();
  });
});

// The kitchen panel leaves the page about 960 x 600. 540 keeps some room for a tablet that shows its own bars too.
for (const height of [600, 540]) {
  test(`everything around the PIN fits on a ${height} pixels high screen, without a scroll bar`, async ({ stack, open }) => {
    const tablet = await open('/kiosk/', { device: 'tablet', context: { viewport: { width: 960, height } } });
    const start = tablet.getByRole('button', { name: 'Start the kiosk' });
    const save = tablet.getByRole('button', { name: 'Save the PIN and open the queue' });

    await test.step('starting the kiosk', async () => {
      await tablet.getByRole('button', { name: 'Staff sign in' }).tap();
      await tablet.locator('#signin-password').fill(PASSWORDS.staff);
      await tablet.keyboard.press('Enter');
      await expect(start).toBeVisible();
      await expectNoScrollBar(tablet, 'the kiosk set-up');
      await tablet.locator('#kiosk-pin').fill('1234');
      await start.tap();
      await expect(tablet.locator('#kiosk-setup-error')).toContainText('too easy to guess');
      await expectNoScrollBar(tablet, 'the kiosk set-up with a refused PIN');
      await tablet.locator('#kiosk-pin').fill('');
      await start.tap();
      await expect(tablet.locator('[data-staff]')).toBeVisible();
    });

    await test.step('the first PIN', async () => {
      await tablet.goto('/queue/');
      await expect(save).toBeVisible();
      await expectNoScrollBar(tablet, 'choosing a PIN');
      await save.tap();
      await expect(say(tablet)).toHaveText('Type the staff password.');
      await expectNoScrollBar(tablet, 'choosing a PIN, with an error');
      await tablet.locator('#gate-password').fill(PASSWORDS.staff);
      await tablet.locator('#gate-pin').fill(PIN);
      await tablet.keyboard.press('Enter');
    });

    await test.step('a queue with nothing in it', async () => {
      await expect(tablet.getByRole('heading', { name: 'The bar is closed' })).toBeVisible();
      await expectNoScrollBar(tablet, 'the closed bar');
      await openBar(stack);
      await expect(tablet.locator('.state--empty')).toBeVisible();
      await expectNoScrollBar(tablet, 'the empty queue');
    });

    await test.step('the PIN', async () => {
      await tablet.reload();
      await expect(pad(tablet)).toBeVisible();
      await expectNoScrollBar(tablet, 'the PIN pad');
      const key = lock(tablet).getByRole('button', { name: '1', exact: true });
      const before = await key.boundingBox();
      expect(before!.height).toBeGreaterThanOrEqual(44);
      await typePin(tablet, '9999');
      await expect(say(tablet)).toHaveText('Wrong PIN. Try again.');
      await expect(pad(tablet)).toBeHidden();
      await expectNoScrollBar(tablet, 'the PIN pad after a wrong PIN');
      expect(await key.boundingBox()).toEqual(before); // the keys stay under the finger
      await typePin(tablet, '9');
      await expect(pad(tablet)).toBeVisible();
      await tablet.getByRole('button', { name: 'Forgot the PIN?' }).tap();
      await expect(save).toBeVisible();
      await expectNoScrollBar(tablet, 'a forgotten PIN');
    });

    await test.step('no line', async () => {
      await tablet.route('**/api/v2/kiosk', r => r.abort());
      await tablet.reload();
      await expect(tablet.getByRole('button', { name: 'Try again' })).toBeVisible();
      await expectNoScrollBar(tablet, 'the lock without a line');
    });
  });
}
