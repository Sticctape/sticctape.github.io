// Bottles that count themselves down: a drink marked Ready takes its recipe from the bottles, once, whatever happens.
//
// The numbers below come from mock/cocktails.json. The API counts 30 ml to the ounce and rounds each pour to whole ml:
//   London Fog:   0.75 oz Citadelle Gin = 23 ml, 1 oz Amaro Nonino = 30 ml, 0.25 oz Italicus = 8 ml
//   Redzone Flip: 1.5 oz Bulleit Bourbon = 45 ml
// Everything else in those drinks has no bottle on the shelf here, so it is not counted.
import { addBottle, bottles, newGuest, openBar, undo } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, signIn, test, type OpenOptions, type Page, type Stack } from './support/test.ts';

const FOG = 'london-fog';
const FLIP = 'redzone-flip';
const TAB_KEY = 'streeters.tabKey.v1'; // where the site keeps the guest's tab on their phone (src/lib/pos-api.ts)

/** Any of these in an answer to a guest would give the stock away. */
const STOCK = /"low"|poured|level_ml|pours|spares/;

const gin = (stack: Stack) => addBottle(stack, { brand: 'Citadelle', name: 'Gin', kind: 'gin', ingredient: 'Citadelle Gin' });
const nonino = (stack: Stack, size_ml: number) => addBottle(stack, { brand: 'Amaro Nonino', name: 'Quintessentia', kind: 'amaro', size_ml, ingredient: 'Amaro Nonino' });
const bourbon = (stack: Stack) => addBottle(stack, { brand: 'Bulleit', name: 'Bourbon', kind: 'bourbon', size_ml: 50, spares: 3, ingredient: 'Bulleit Bourbon Whiskey' });
const italicus = (stack: Stack) => addBottle(stack, { brand: 'Italicus', name: 'Rosolio', kind: 'liqueur', size_ml: 700, level: null, ingredient: 'Italicus' });

/** "704+0": 704 ml left in the open bottle and no spares. By brand. "null" is a bottle nobody has counted. */
async function shelf(stack: Stack): Promise<Record<string, string>> {
  return Object.fromEntries((await bottles(stack)).map(b => [b.brand, `${b.level_ml}+${b.spares}`]));
}

interface QueueItem { id: string; status: string; version: number }

/** Another bartender's tap, straight through the API. */
async function setStatus(stack: Stack, item: { id: string }, status: string): Promise<void> {
  const queue = await stack.api<{ open: { items: QueueItem[] }[] }>('/queue?v=2', { as: 'staff' });
  const now = queue.body.open.flatMap(r => r.items).find(i => i.id === item.id);
  if (!now) throw new Error('That drink is not in the queue');
  const r = await stack.api(`/items/${item.id}/status`, { method: 'POST', as: 'staff', body: { status, version: now.version } });
  expect(r.status, r.text).toBe(200);
}

/** The queue on a bartender's iPad, past the "Tap to start" screen and connected live. */
async function queueOnIpad(open: (path: string, options?: OpenOptions) => Promise<Page>): Promise<Page> {
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  await ipad.locator('[data-start]').click();
  await expect(ipad.locator('[data-conn]'), 'changes arrive over the live connection, not by asking every few seconds').toHaveText('Live');
  return ipad;
}
const lowLine = (ipad: Page) => ipad.locator('[data-low-banner]');

test('two bartenders tap Ready at the same moment: every drink is poured once, and undo gives it all back', async ({ stack, open }) => {
  await openBar(stack);
  await Promise.all([gin(stack), nonino(stack, 120), bourbon(stack), italicus(stack)]);
  await (await newGuest(stack)).order(FOG, FOG, FLIP);
  const pads = await Promise.all([queueOnIpad(open), queueOnIpad(open)]);
  const [left, right] = pads;
  const full = { Citadelle: '750+0', 'Amaro Nonino': '120+0', Bulleit: '50+3', Italicus: 'null+0' };
  // Two London Fogs: 750 - 2 x 23 gin, 120 - 2 x 30 Nonino. One Redzone Flip: 50 - 45 bourbon.
  const poured = { Citadelle: '704+0', 'Amaro Nonino': '60+0', Bulleit: '5+3', Italicus: 'null+0' };
  const ready = (ipad: Page) => ipad.getByRole('button', { name: 'All 3 ready' });

  await left.getByRole('button', { name: 'Start all 3' }).click();
  for (const ipad of pads) await expect(ready(ipad)).toBeEnabled();
  expect(await shelf(stack), 'nothing is poured before Ready').toEqual(full);

  await test.step('both tap before either has heard back', async () => {
    // Hold what the iPads send until both have tapped, so the two taps really do cross each other every time.
    let held = 0;
    let letGo = () => {};
    const bothTapped = new Promise<void>(done => { letGo = done; });
    const answers: number[] = [];
    for (const ipad of pads) {
      await ipad.route('**/api/v2/items/*/status', async route => {
        held++;
        await bothTapped;
        await route.continue();
      });
      ipad.on('response', r => { if (/\/items\/[^/]+\/status$/.test(r.url()) && answers.length < 6) answers.push(r.status()); });
    }
    await Promise.all(pads.map(ipad => ready(ipad).click()));
    await expect.poll(() => held).toBe(6);
    letGo();
    await expect.poll(() => [...answers].sort(), 'each drink is won by one iPad, the other is told it is too late').toEqual([200, 200, 200, 409, 409, 409]);
    await expect.poll(() => shelf(stack)).toEqual(poured);
  });

  await test.step('the last pour of Nonino shows on both iPads by itself', async () => {
    // 60 ml left is one last pour. The bourbon is at 5 ml but has three spares, so it is not mentioned.
    for (const ipad of pads) {
      await expect(lowLine(ipad)).toBeVisible();
      await expect(ipad.locator('[data-low-text]')).toHaveText('Last pour of Amaro Nonino.');
      await expectNoSidewaysScroll(ipad, 'the queue with the last pour line');
    }
    expect(await shelf(stack), 'and nothing was poured twice since').toEqual(poured);
  });

  await test.step('undo from the iPads that won the drinks gives everything back, and the line goes away', async () => {
    const won = async (ipad: Page) => (await ipad.locator('.q-undo__text').allInnerTexts()).reduce((n, t) => n + Number(/(\d+) ready/.exec(t)?.[1] ?? 0), 0);
    const each = [await won(left), await won(right)];
    expect(each[0]! + each[1]!, 'the two iPads together can undo each drink once').toBe(3);
    for (const [n, ipad] of pads.entries()) if (each[n]) await undo(ipad, /ready/);
    await expect.poll(() => shelf(stack)).toEqual(full);
    for (const ipad of pads) await expect(lowLine(ipad)).toBeHidden();
  });

  await test.step('Ready again takes one pour each, and picking up takes nothing more', async () => {
    await ready(left).click();
    await expect.poll(() => shelf(stack)).toEqual(poured);
    await left.getByRole('button', { name: 'All 3 picked up' }).click();
    for (const ipad of pads) await expect(ipad.locator('.q-round')).toHaveCount(0);
    expect(await shelf(stack)).toEqual(poured);
  });
});

test('"Got it" hides the last pour line until it changes, and an empty bottle never blocks a drink', async ({ stack, open }) => {
  await openBar(stack);
  await Promise.all([gin(stack), nonino(stack, 90)]);
  const mike = await newGuest(stack);
  const [first, second, third] = await mike.order(FOG, FOG, FOG);
  const ipad = await queueOnIpad(open);
  await expect(lowLine(ipad)).toBeHidden();

  await test.step('one London Fog leaves one last pour', async () => {
    await setStatus(stack, first!, 'ready');
    await expect(ipad.locator('[data-low-text]')).toHaveText('Last pour of Amaro Nonino.');
    await expect(lowLine(ipad)).toBeVisible();
  });

  await test.step('"Got it" hides it, also while the line stays the same', async () => {
    await ipad.getByRole('button', { name: 'Got it' }).click();
    await expect(lowLine(ipad)).toBeHidden();
    await setStatus(stack, second!, 'ready');
    await expect.poll(() => shelf(stack)).toEqual({ Citadelle: '704+0', 'Amaro Nonino': '30+0' });
    // The line only moves when nobody has touched the screen for three seconds (CALM_MS in queue.ts), so a line that
    // wrongly comes back would show up only after that.
    await ipad.waitForTimeout(3500);
    await expect(lowLine(ipad)).toBeHidden();
  });

  await test.step('it comes back when there is something new to say', async () => {
    await setStatus(stack, third!, 'ready');
    await expect(lowLine(ipad)).toBeVisible();
    await expect(ipad.locator('[data-low-text]')).toHaveText('Amaro Nonino should be empty.');
    expect(await shelf(stack)).toEqual({ Citadelle: '681+0', 'Amaro Nonino': '0+0' });
  });

  await test.step('the next London Fog can still be ordered and made: the count is only a guess', async () => {
    await ipad.getByRole('button', { name: 'All 3 picked up' }).click();
    await expect(ipad.locator('.q-round')).toHaveCount(0);
    await mike.order(FOG);
    await ipad.getByRole('button', { name: 'Start: London Fog' }).click();
    await ipad.getByRole('button', { name: 'Ready: London Fog' }).click();
    await expect(ipad.getByRole('button', { name: 'Picked up: London Fog' })).toBeVisible();
    // The gin goes down as usual. The Nonino stays at zero, it does not go below.
    await expect.poll(() => shelf(stack)).toEqual({ Citadelle: '658+0', 'Amaro Nonino': '0+0' });
    expect(stack.ba.stockWrites, 'the countdown is a guess: only a person takes something out of stock').toEqual([]);
  });
});

test('a slow homelab does not slow the tap, and a spare is opened when a bottle runs dry', async ({ stack, open }) => {
  await openBar(stack);
  await bourbon(stack);
  const mike = await newGuest(stack);
  const makeOne = async (ipad: Page) => {
    await mike.order(FLIP);
    await ipad.getByRole('button', { name: 'Start: Redzone Flip' }).click();
    await ipad.getByRole('button', { name: 'Ready: Redzone Flip' }).click();
  };
  const pickedUp = async (ipad: Page) => {
    await ipad.getByRole('button', { name: 'Picked up: Redzone Flip' }).click();
    await expect(ipad.locator('.q-round')).toHaveCount(0);
  };
  const ipad = await queueOnIpad(open);

  await test.step('Ready is answered while the recipe is still on its way', async () => {
    stack.ba.slowCocktailMs = 5000;
    await makeOne(ipad);
    // The queue shows Ready at once, before the API has answered. Undo is only offered after the answer.
    await expect(ipad.locator('.q-undo__text')).toHaveText('Redzone Flip: Ready');
    const mine = await stack.api('/rounds/mine', { as: 'customer', tab: mike.key });
    expect(mine.body.open[0].items[0].status, 'the guest already knows').toBe('ready');
    await expect.poll(() => stack.ba.requests.some(r => r.path === '/api/cocktails/redzone-flip'), 'the recipe has been asked for').toBe(true);
    expect(await shelf(stack), 'and has not come back yet').toEqual({ Bulleit: '50+3' });
    await expect.poll(() => shelf(stack), { message: 'the bottle follows when it does', timeout: 12_000 }).toEqual({ Bulleit: '5+3' });
    stack.ba.slowCocktailMs = 0;
    await pickedUp(ipad);
  });

  await test.step('5 ml left and 45 ml needed: the next bottle is opened', async () => {
    await makeOne(ipad);
    // 5 + 50 - 45 = 10 ml left, and one spare less.
    await expect.poll(() => shelf(stack)).toEqual({ Bulleit: '10+2' });
  });

  await test.step('undo closes the spare again', async () => {
    await undo(ipad, 'Redzone Flip: Ready');
    await expect.poll(() => shelf(stack)).toEqual({ Bulleit: '5+3' });
    await ipad.getByRole('button', { name: 'Ready: Redzone Flip' }).click();
    await expect.poll(() => shelf(stack)).toEqual({ Bulleit: '10+2' });
  });
});

test('drinks finished by closing the bar are counted once, even when the timer runs again and again', async ({ stack, open }) => {
  await openBar(stack);
  await Promise.all([gin(stack), nonino(stack, 120)]);
  const [made] = await (await newGuest(stack)).order(FOG, FOG);
  await setStatus(stack, made!, 'ready');
  await expect.poll(() => shelf(stack)).toEqual({ Citadelle: '727+0', 'Amaro Nonino': '90+0' });

  // "Complete all and close": the second drink was made too, nobody tapped Ready for it.
  const closed = await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'complete' } });
  expect(closed.status, closed.text).toBe(200);
  expect(await shelf(stack), 'the timer has not run yet').toEqual({ Citadelle: '727+0', 'Amaro Nonino': '90+0' });

  // Only the drink that was not counted yet comes off: 727 - 23 and 90 - 30.
  const after = { Citadelle: '704+0', 'Amaro Nonino': '60+0' };
  await stack.cron();
  await expect.poll(() => shelf(stack)).toEqual(after);
  await stack.cron();
  await stack.cron();
  expect(await shelf(stack), 'the drinks are not counted a second time').toEqual(after);

  await test.step('the owner sees both drinks on the bottle list', async () => {
    const page = await open('/bottles/', { as: 'owner' });
    await expect(page.locator('.bt-row', { hasText: 'Citadelle Gin' })).toContainText('about 95% left after 2 drinks');
    await expect(page.locator('.bt-row', { hasText: 'Quintessentia' })).toContainText('about 50% left after 2 drinks');
  });
});

test('after the party the owner recounts the bottles on a phone', async ({ stack, open }) => {
  await openBar(stack);
  await Promise.all([gin(stack), nonino(stack, 60), bourbon(stack), italicus(stack)]);
  for (const drink of await (await newGuest(stack)).order(FOG, FOG, FOG, FLIP)) await setStatus(stack, drink, 'ready');
  // Three London Fogs: 750 - 3 x 23 gin, and the 60 ml of Nonino was gone after two. One Redzone Flip: 50 - 45 bourbon.
  await expect.poll(() => shelf(stack)).toEqual({ Citadelle: '681+0', 'Amaro Nonino': '0+0', Bulleit: '5+3', Italicus: 'null+0' });

  const phone = await open('/bottles/', { device: 'phone' });
  await expect(phone.locator('main')).toContainText('Owner only');
  await signIn(phone, 'owner');
  await phone.getByRole('link', { name: 'Recount' }).tap();
  const row = (name: string) => phone.locator('.bt-row', { hasText: name });
  const progress = phone.locator('[data-progress]');

  await test.step('it lists what was poured from, most drinks first, then what was never counted', async () => {
    await expect(phone.locator('.bt-row__name')).toHaveText(['Citadelle Gin', 'Amaro Nonino Quintessentia', 'Bulleit Bourbon', 'Italicus Rosolio']);
    await expect(phone.locator('.bt-row__meta')).toHaveText([
      'About 90% left after 3 drinks', 'Should be empty after 2 drinks', 'About 10% left after 1 drink, plus 3 unopened', "Never counted, so drinks don't come off it yet",
    ]);
    await expect(progress).toHaveText('0 of 4 checked');
    await expectNoSidewaysScroll(phone, 'the recount page on a phone');
    const heights = await phone.locator('.bt-level__b').evaluateAll(all => all.map(b => b.getBoundingClientRect().height));
    expect(heights).toHaveLength(4 * 5);
    expect(Math.min(...heights), 'every level is big enough for a thumb').toBeGreaterThanOrEqual(44);
  });

  await test.step('one tap per bottle: looks right, or how full it really is', async () => {
    await phone.getByRole('button', { name: 'Citadelle Gin looks right' }).tap();
    await expect(progress).toHaveText('1 of 4 checked');
    await row('Nonino').getByRole('button', { name: 'half full' }).tap();
    await expect(progress).toHaveText('2 of 4 checked');
    await row('Bulleit').getByRole('button', { name: 'full', exact: true }).tap();
    await expect(progress).toHaveText('3 of 4 checked');
    await row('Italicus').getByRole('button', { name: 'a quarter full' }).tap();
    await expect(progress).toContainText('All checked');
    await expect(phone.locator('.bt-row.is-checked')).toHaveCount(4);
  });

  await test.step('the counts are saved, and there is nothing left to do', async () => {
    // "Looks right" keeps the guess. The others are quarters of a 60, 50 and 700 ml bottle, and the spares stay.
    expect(await shelf(stack)).toEqual({ Citadelle: '681+0', 'Amaro Nonino': '30+0', Bulleit: '50+3', Italicus: '175+0' });
    await phone.reload();
    await expect(phone.getByText('Nothing to recount')).toBeVisible();
    await phone.getByRole('link', { name: 'All bottles' }).tap();
    await expect(phone.locator('.bt-count')).toHaveText('4 bottles, all counted');
  });
});

test('guests never see what is left in the bottles', async ({ stack, open }) => {
  await openBar(stack);
  await Promise.all([gin(stack), nonino(stack, 60)]);
  const mike = await newGuest(stack);
  const [drink] = await mike.order(FOG);
  await setStatus(stack, drink!, 'ready');
  await expect.poll(async () => (await stack.api('/queue?v=2', { as: 'staff' })).body.low, 'there is something to hide').toEqual([{ name: 'Amaro Nonino', empty: false }]);

  await test.step('not in any answer to a guest', async () => {
    const mine = await stack.api('/rounds/mine', { as: 'customer', tab: mike.key });
    expect(mine.body.open[0].items[0].status).toBe('ready');
    expect(mine.text).not.toMatch(STOCK);
    for (const path of ['/bar', '/menu', '/shelf']) {
      const r = await stack.api(path, { as: 'customer' });
      expect(r.status, path).toBe(200);
      expect(r.text, path).not.toMatch(STOCK);
    }
    // The queue carries the last pour line, and the ticket opens its live connection. The bottles are the owner's alone.
    for (const [method, path] of [['GET', '/queue?v=2'], ['POST', '/queue/ticket'], ['GET', '/bottles']] as const) {
      expect((await stack.api(path, { method, as: 'customer' })).status, `${path} for a guest`).toBe(403);
      expect((await stack.api(path, { method })).status, `${path} for someone not signed in`).toBe(401);
    }
    expect((await stack.api('/bottles', { as: 'staff' })).status, 'the bottles for a bartender').toBe(403);
  });

  await test.step('not on My tab, and not on the queue page', async () => {
    const phone = await open('/orders/', { as: 'customer', device: 'phone' });
    await phone.evaluate(([name, value]) => localStorage.setItem(name!, value!), [TAB_KEY, mike.key]);
    await phone.reload();
    await expect(phone.locator('main')).toContainText('London Fog');
    await expect(phone.locator('main')).not.toContainText(/last pour|empty/i);
    const guest = await open('/queue/', { as: 'customer', device: 'phone' });
    const stranger = await open('/queue/');
    for (const page of [guest, stranger]) {
      await expect(page.getByRole('heading', { name: 'Bar staff only' })).toBeVisible();
      await expect(lowLine(page)).toBeHidden();
      await expect(page.locator('body')).not.toContainText('Nonino');
    }
  });
});
