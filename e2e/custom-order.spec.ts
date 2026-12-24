// Custom drinks from the guest's first wish to the history, with a phone and an iPad open side by side. Guests type
// whatever they like, so the texts here hold code and endless words: they must stay plain text and stay readable.
import type { Locator } from '@playwright/test';
import { newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, signIn, test, type OpenOptions, type Page, type Problems, type Stack } from './support/test.ts';

// Adds two drinks to the menu with hostile names: one full of code, one very long.
test.use({ stackOptions: { ba: { nasty: true } } });

/** Code in a text must never run. An alert() on this page fails the test. */
function failOnPopup(page: Page, problems: Problems): void {
  page.on('dialog', d => { problems.add(`a pop-up opened: ${d.message()}`); void d.dismiss(); });
}

/** Counts page loads from now on, to prove that what changed on screen came in live. */
async function countLoads(page: Page): Promise<() => number> {
  await page.waitForLoadState('load'); // the pictures of the page it is on now may still be coming in
  let loads = 0;
  page.on('load', () => { loads++; });
  return () => loads;
}

/**
 * Every letter of these texts is drawn inside `box` and on the screen: nothing runs past the edge or gets cut off there.
 * The screen counts too, because a box can grow along with a long word and leave the screen itself.
 */
async function expectTextInside(box: Locator, selectors: string[]): Promise<void> {
  for (const selector of selectors) await expect(box.locator(selector).first(), selector).toBeVisible();
  const past = () => box.evaluate((el, { list, screen }) => list.map(selector => {
    const range = document.createRange();
    range.selectNodeContents(el.querySelector(selector)!);
    const text = range.getBoundingClientRect(), edge = el.getBoundingClientRect();
    // The page draws itself again now and then. What was just taken off it measures 0 by 0, which is not "it fits".
    if (!el.isConnected || !text.width) return { selector, pixels: 'nothing to measure' };
    const right = Math.min(edge.right, screen), left = Math.max(edge.left, 0);
    return { selector, pixels: Math.max(0, Math.round(Math.max(text.right - right, left - text.left))) };
  }), { list: selectors, screen: box.page().viewportSize()!.width });
  await expect.configure({ soft: true }).poll(past, { message: 'pixels of text past the edge', timeout: 3000 }).toEqual(selectors.map(selector => ({ selector, pixels: 0 })));
}

/** The bar queue as staff, with the "Tap to start the queue" screen out of the way. */
async function openQueue(open: (path: string, options?: OpenOptions) => Promise<Page>, device: OpenOptions['device']): Promise<Page> {
  const queue = await open('/queue/', { device, as: 'staff' });
  await queue.locator('[data-start]').click();
  await expect(queue.locator('[data-conn]')).toHaveText('Live');
  return queue;
}

const card = (phone: Page, name: string) => phone.locator('.card', { has: phone.getByRole('heading', { name, exact: true }) });
const chip = (form: Locator, name: string) => form.locator('.chip-input', { hasText: new RegExp(`^${name}$`) });

/** Send the round in the cart and start a tab under this name. */
async function sendAs(phone: Page, name: string, drinks: number): Promise<void> {
  await phone.locator('[data-cart-send]').tap();
  await phone.locator('#tab-name').fill(name);
  await phone.locator('#tab-dialog').getByRole('button', { name: 'Open my tab' }).first().tap();
  await expect(phone.locator('.cart__sent-title')).toHaveText(drinks === 1 ? 'Your drink is in the queue' : `Your round of ${drinks} is in the queue`);
}

/** More > (an action) on a drink of the queue, once the last change to it is saved (see the known bug further down). */
async function more(queue: Page, drink: Locator, action: string): Promise<void> {
  await expect(drink).not.toHaveAttribute('aria-busy', 'true');
  await drink.getByRole('button', { name: /^More for/ }).click();
  await queue.locator('#item-dialog').getByRole('button', { name: action, exact: true }).click();
}

test('a custom drink from first wish to history: question, answer and what was made show up live on both screens', async ({ stack, open, problems }) => {
  const AVOID = 'NO cilantro <b>pls</b> \u{1F98B}';
  const WISH = 'Make it taste like a campfire <script>alert(1)</script> but in a fun way';
  const QUESTION = 'Lemon or lime? <i>really</i>';
  const ANSWER = 'Lime! <b>obviously</b>';

  await openBar(stack);
  const ipad = await openQueue(open, 'tablet');
  await expect(ipad.locator('main')).toContainText('No drinks waiting');
  const ipadLoads = await countLoads(ipad);
  const phone = await open('/menu/', { device: 'phone' });
  for (const page of [ipad, phone]) failOnPopup(page, problems);
  await signIn(phone, 'customer');

  await test.step('the guest adds two menu drinks and describes a custom one', async () => {
    await card(phone, 'Final Ward').getByRole('button', { name: /^Add a Final Ward/ }).tap();
    await card(phone, 'Painkiller').getByRole('button', { name: /^Add a Painkiller/ }).tap();
    await phone.getByRole('button', { name: 'Request a custom drink' }).tap();
    const form = phone.locator('#custom-dialog');
    await expect(form.getByLabel('Allergies or anything to avoid'), 'allergies are asked first').toBeFocused();
    await form.getByLabel('Allergies or anything to avoid').fill(AVOID);
    for (const name of ['Gin', 'Smoky', 'Strong']) await chip(form, name).tap();
    await form.getByLabel(/^Anything else/).fill(WISH);
    await expect(form.locator('[data-custom-count]')).toHaveText(`${WISH.length} / 280`);
    await expectNoSidewaysScroll(phone, 'the custom request form');
    await form.getByRole('button', { name: 'Add to my round' }).tap();

    const custom = phone.locator('.cart-item--custom');
    await expect(phone.locator('.cart-item')).toHaveCount(3);
    await expect(custom.locator('.cart-item__name')).toHaveText('Custom request');
    await expect(custom.locator('.cart-item__sub').first()).toHaveText('Gin - smoky - strong');
    await expect(custom.locator('.cart-item__quote')).toHaveText(`"${WISH}"`);
    await expect(custom.locator('.cart-item__avoid')).toHaveText(`Avoid: ${AVOID}`);
    await sendAs(phone, 'Mike', 3);
  });
  const code = /#([A-Z2-9]{4})$/.exec(await phone.locator('[data-cart-tab]').innerText())![1]!;

  const round = ipad.locator('.q-round');
  const custom = round.locator('.q-item.is-custom');
  await test.step('the ticket appears on the iPad by itself, with the allergy note marked in red', async () => {
    await expect(round).toHaveCount(1);
    await expect(round.locator('.q-round__name')).toHaveText(`Mike #${code}`);
    await expect(round.locator('.q-item__name')).toHaveText(['Final Ward', 'Painkiller', 'Custom request']);
    await expect(custom.locator('.q-custom__tags li')).toHaveText(['Gin', 'Strong', 'smoky']);
    await expect(custom.locator('.q-custom__desc')).toHaveText(WISH);
    await expect(custom.locator('.q-avoid')).toHaveText(`Avoid: ${AVOID}`);
    const [red, green, blue] = (await custom.locator('.q-avoid').evaluate(el => getComputedStyle(el).borderTopColor)).match(/\d+/g)!.map(Number);
    expect(red! - Math.max(green!, blue!), 'the box around the allergy note is red').toBeGreaterThan(100);
    await expectNoSidewaysScroll(ipad, 'the queue');
  });

  await test.step('the alert to the owner carries the allergy note, exactly as typed', async () => {
    await expect.poll(() => stack.ntfy.alerts.find(a => /New round/.test(a.title))).toMatchObject({
      title: 'New round - custom request', priority: 'high',
      body: `Mike #${code}: Final Ward, Painkiller, Custom (gin, smoky, strong)\navoid: ${AVOID}`,
    });
  });

  await phone.getByRole('link', { name: 'Follow it on My tab' }).tap();
  const mine = phone.locator('.tab-item', { hasText: 'campfire' });
  await expect(mine.locator('.status')).toHaveText('Received');
  await expect(mine.locator('.tab-item__avoid')).toHaveText(`Avoid: ${AVOID}`);
  await expect(mine.locator('.tab-item__note')).toHaveText(`"${WISH}"`);
  const phoneLoads = await countLoads(phone);

  await test.step('the bartender starts the round and asks a question, and the phone shows it', async () => {
    await ipad.getByRole('button', { name: 'Start all 3' }).click();
    await expect(round.locator('.q-item .status')).toHaveText(['Making', 'Making', 'Making']);
    await more(ipad, custom, 'Ask the guest');
    await ipad.locator('#ask-message').fill(QUESTION);
    await ipad.getByRole('button', { name: 'Send question' }).click();
    await expect(custom.locator('.status')).toHaveText('Asked guest');
    await expect(custom.locator('.q-item__wait')).toHaveText('Waiting for the guest to reply.');

    await expect(mine.locator('.status')).toHaveText('Bartender has a question');
    await expect(mine.locator('.thread__msg--bar .thread__body')).toHaveText(QUESTION);
    await expect(phone.locator('.tab-item .status'), 'the other two drinks go on').toHaveText(['In the works', 'In the works', 'Bartender has a question']);
    await expectNoSidewaysScroll(phone, 'My tab with a question');
  });

  await test.step('the guest answers on My tab, and the iPad shows the answer', async () => {
    await mine.getByLabel('Your answer').fill(ANSWER);
    await mine.getByRole('button', { name: 'Send answer' }).tap();
    await expect(mine.locator('.status')).toHaveText('Received');
    await expect(mine.locator('.thread__body')).toHaveText([QUESTION, ANSWER]);
    await expect(mine.getByRole('button', { name: 'Send answer' }), 'an answered question takes no second answer').toHaveCount(0);

    await expect(custom.locator('.q-thread__who')).toHaveText(['Bar', 'Guest']);
    await expect(custom.locator('.q-thread__body')).toHaveText([QUESTION, ANSWER]);
    await expect(custom.locator('.status'), 'an answered drink waits to be started again').toHaveText('New');
    await expect(ipad.locator('[data-announce]')).toHaveText(`Mike replied: ${ANSWER}`);
  });

  await test.step('the bartender names the drink, makes everything ready, and the phone follows', async () => {
    await more(ipad, custom, 'What I made');
    await ipad.locator('#made-name').fill('Campfire Sour');
    await ipad.locator('#made-dialog').getByRole('button', { name: 'Save' }).click();
    await expect(custom.locator('.q-item__name')).toHaveText('Campfire Sour');
    await expect(custom.locator('.q-item__sub')).toHaveText('Ordered: Custom request');
    await custom.getByRole('button', { name: 'Start: Campfire Sour' }).click();
    await ipad.getByRole('button', { name: 'All 3 ready' }).click();
    await expect(round.locator('.q-item .status')).toHaveText(['Ready', 'Ready', 'Ready']);

    await expect(phone.locator('.tab-item .status')).toHaveText(Array(3).fill('Ready - come grab it'));
    await expect(mine.locator('.tab-item__name')).toHaveText('Campfire Sour');
    await expect(mine.locator('.tab-item__sub')).toHaveText('Custom request: Gin - smoky - strong');
  });

  await test.step('picked up: the round leaves both screens and lands in the history', async () => {
    await ipad.getByRole('button', { name: 'All 3 picked up' }).click();
    await expect(ipad.locator('main')).toContainText('No drinks waiting');
    await expect(phone.locator('[data-now]')).toContainText('Nothing on the way');

    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(phone.locator('.night__head')).toContainText('3 enjoyed');
    await expect(phone.locator('.hist-item__name')).toHaveText(['Final Ward', 'Painkiller', 'Campfire Sour']);
    await expect(phone.locator('.hist-item', { hasText: 'Campfire Sour' }).locator('.hist-item__sub'))
      .toHaveText('What the bartender made for your request: Gin - smoky - strong');
    await expectNoSidewaysScroll(phone, 'the history');
  });
  expect([ipadLoads(), phoneLoads()], 'neither screen was reloaded since the round was sent').toEqual([0, 0]);

  await test.step('the tab panel has the code, and the receipt charges nothing for the ego surcharge', async () => {
    await phone.getByRole('tab', { name: 'Tab', exact: true }).tap();
    await expect(phone.locator('.tab-code--big')).toHaveText(`#${code}`);
    await expect(phone.getByLabel('Name on your tab')).toHaveValue('Mike');
    await phone.getByRole('tabpanel', { name: 'Tab' }).getByRole('link', { name: 'Tonight' }).tap();
    const line = phone.locator('.receipt__lines li', { hasText: 'Campfire Sour' });
    await expect(line.locator('.receipt__name')).toHaveText("Campfire Sour + bartender's ego surcharge");
    await expect(line.locator('.receipt__amt')).toHaveText('$18.00');
    await expect(phone.locator('.receipt__total dd')).toHaveText('$0.00');
  });
});

test('drink names full of code, or endlessly long, are only ever text on the menu, the queue and My tab', async ({ stack, open, problems }) => {
  const evil = stack.ba.cocktail('xss-test'), long = stack.ba.cocktail('very-long');
  expect(evil.name, 'the drink under test has code in its name').toContain('<img src=x onerror=alert(1)>');
  await openBar(stack);
  const phone = await open('/menu/', { device: 'phone', as: 'customer' });
  const ipad = await openQueue(open, 'tablet-portrait');
  for (const page of [ipad, phone]) failOnPopup(page, problems);

  await test.step('on the menu and in the round', async () => {
    const drink = phone.locator('.card', { hasText: '"Quote" & Co' });
    await expect(drink.locator('.card__title')).toHaveText(evil.name);
    await expect(drink.locator('.card__desc')).toHaveText('<script>alert(2)</script>');
    await expect(drink.locator('.tag')).toHaveText(['<b>bold</b>']);
    await drink.getByRole('button', { name: /to your round$/ }).tap();
    const wide = phone.locator('.card', { hasText: long.name });
    await expectTextInside(wide, ['.card__title']);
    await wide.getByRole('button', { name: /to your round$/ }).tap();
    await expectNoSidewaysScroll(phone, 'the menu');
    await phone.locator('[data-open-cart]:visible').first().tap();
    await expect(phone.locator('.cart-item__name')).toHaveText([evil.name, long.name]);
    await expectTextInside(phone.locator('.cart-item').nth(1), ['.cart-item__name']);
    await sendAs(phone, '<u>Mike</u> & "Co"', 2);
    await expect(phone.locator('.cart__sent-list li')).toHaveText([evil.name, long.name]);
  });

  await test.step('on the ticket, in its menu and on the 86 list', async () => {
    const round = ipad.locator('.q-round');
    await expect(round.locator('.q-round__name')).toHaveText(/^<u>Mike<\/u> & "Co" #[A-Z2-9]{4}$/);
    await expect(round.locator('.q-item__name')).toHaveText([evil.name, long.name]);
    await expectTextInside(round.locator('.q-item').nth(1), ['.q-item__name']);
    await expectNoSidewaysScroll(ipad, 'the queue');
    await round.locator('.q-item').first().getByRole('button', { name: /^More for/ }).click();
    await expect(ipad.locator('[data-item-title]')).toHaveText(evil.name);
    await ipad.locator('#item-dialog').getByRole('button', { name: '86 this drink' }).click();
    await expect(ipad.locator('.q-undo__text')).toHaveText(`${evil.name}: 86 for tonight`);
    await ipad.getByRole('button', { name: /^86 list/ }).click();
    await expect(ipad.locator('.q-86-menu__row.is-out label')).toHaveText(evil.name);
    await ipad.locator('#e86-dialog').getByRole('button', { name: 'Done' }).click();
  });

  await test.step('on My tab, now and later', async () => {
    await phone.goto('/orders/');
    await expect(phone.locator('.tab-head__name')).toHaveText('<u>Mike</u> & "Co"');
    await expect(phone.locator('.tab-item__name')).toHaveText([evil.name, long.name]);
    await expectNoSidewaysScroll(phone, 'My tab');
    await ipad.getByRole('button', { name: 'Start all 2' }).click();
    await ipad.getByRole('button', { name: 'All 2 ready' }).click();
    await ipad.getByRole('button', { name: 'All 2 picked up' }).click();
    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(phone.locator('.hist-item__name')).toHaveText([evil.name, long.name]);
    await expectTextInside(phone.locator('.hist-item').nth(1), ['.hist-item__name']);
    await expectNoSidewaysScroll(phone, 'the history');
  });
});

test('one endless word cannot hide the allergy note on the ticket or stretch the phone page', async ({ stack, open, problems }) => {
  // The longest text every box takes, in the widest letter and without a single space to break at.
  const word = (letters: number) => 'W'.repeat(letters);
  await openBar(stack);
  const phone = await open('/menu/', { device: 'phone', as: 'customer' });
  // An iPad held upright has the narrowest tickets.
  const ipad = await openQueue(open, 'tablet-portrait');
  for (const page of [ipad, phone]) failOnPopup(page, problems);

  await test.step('in the round on the phone', async () => {
    await phone.getByRole('button', { name: 'Request a custom drink' }).tap();
    const form = phone.locator('#custom-dialog');
    await form.getByLabel('Allergies or anything to avoid').fill(word(120));
    await form.getByLabel(/^Anything else/).fill(word(280));
    await form.getByRole('button', { name: 'Add to my round' }).tap();
    const item = phone.locator('.cart-item');
    await item.getByLabel('For').fill(word(40));
    // News from the bar draws the round again, and that closes a note box that is still empty. So open it until it stays.
    await expect(async () => {
      const add = item.getByRole('button', { name: 'Add a note' });
      if (await add.isVisible()) await add.tap({ timeout: 1000 });
      await item.getByLabel('Note').fill(word(120), { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await expectTextInside(item, ['.cart-item__quote', '.cart-item__avoid']);
    await expectNoSidewaysScroll(phone, 'the round');
    await sendAs(phone, 'Mike', 1);
  });

  const ticket = ipad.locator('.q-item');
  await test.step('on the ticket, with a question and an answer just as long', async () => {
    await expect(ticket.locator('.q-avoid')).toHaveText(`Avoid: ${word(120)}`);
    await more(ipad, ticket, 'Ask the guest');
    await ipad.locator('#ask-message').fill(word(200));
    await ipad.getByRole('button', { name: 'Send question' }).click();
    await phone.goto('/orders/');
    await phone.getByLabel('Your answer').fill(word(200));
    await phone.getByRole('button', { name: 'Send answer' }).tap();
    await expect(ticket.locator('.q-thread__body')).toHaveText([word(200), word(200)]);
    await expectTextInside(ticket, ['.q-avoid', '.q-custom__desc', '.q-item__notes', '.q-item__for', '.q-thread__msg--bar .q-thread__body', '.q-thread__msg--guest .q-thread__body']);
    await expectNoSidewaysScroll(ipad, 'the queue');
  });

  await test.step('on My tab, and in the history under the longest name a bartender can give', async () => {
    await expectTextInside(phone.locator('.tab-item'), ['.tab-item__for', '.tab-item__avoid', '.tab-item__note', '.thread__msg--bar .thread__body', '.thread__msg--guest .thread__body']);
    await expectNoSidewaysScroll(phone, 'My tab');
    await more(ipad, ticket, 'What I made');
    await ipad.locator('#made-name').fill(word(60));
    await ipad.locator('#made-dialog').getByRole('button', { name: 'Save' }).click();
    await expect(ticket.locator('.q-item__name')).toHaveText(word(60));
    await expectTextInside(ticket, ['.q-item__name']);
    for (const next of ['Start', 'Ready', 'Picked up']) await ticket.getByRole('button', { name: new RegExp(`^${next}: `) }).click();
    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(phone.locator('.hist-item__name')).toHaveText(`${word(60)} for ${word(40)}`);
    await expectTextInside(phone.locator('.hist-item'), ['.hist-item__name']);
    await expectNoSidewaysScroll(phone, 'the history');
  });

  await test.step('the same for a guest with an endless name, also when the queue runs on a phone', async () => {
    await (await newGuest(stack, word(40))).order({ type: 'custom', custom: { base: 'gin', avoid: word(120) } });
    const pocket = await openQueue(open, 'phone');
    for (const queue of [ipad, pocket]) {
      await expect(queue.locator('.q-avoid')).toHaveText(`Avoid: ${word(120)}`);
      // The finished round of before stays for a moment as "Round done".
      await expect(queue.locator('.q-round')).toHaveCount(1);
      await expectTextInside(queue.locator('.q-round'), ['.q-round__name', '.q-avoid']);
      await expectNoSidewaysScroll(queue, 'the queue');
    }
  });
});

test('a long name without spaces fits on the guest\'s own phone, for the tab and for a drink', async ({ stack, open }) => {
  // BUG, remove test.fail() when it is fixed: these names never break, because .tab-head__name, .cart__tab and
  // .cart__sent-list in src/styles/pos-guest.css have no overflow-wrap. 40 letters make My tab twice as wide as the
  // phone, squeeze the Close button of the round down to a sliver, and run out of the "in the queue" list.
  const NAME = 'W'.repeat(40);
  await openBar(stack);
  const phone = await open('/menu/', { device: 'phone', as: 'customer' });
  await card(phone, 'Final Ward').getByRole('button', { name: /^Add a Final Ward/ }).tap();
  await phone.locator('[data-open-cart]:visible').first().tap();
  await phone.locator('.cart-item').getByLabel('For').fill(NAME);
  await sendAs(phone, NAME, 1);
  await expect(phone.locator('.cart__sent-list li')).toHaveText(`Final Ward for ${NAME}`);
  test.fail();
  await expectTextInside(phone.locator('.cart__sent'), ['.cart__sent-list li']);
  const close = await phone.locator('#cart-drawer').getByRole('button', { name: 'Close' }).boundingBox();
  expect.soft(close!.width, 'the Close button of the round is wide enough to tap').toBeGreaterThanOrEqual(40);
  await phone.goto('/orders/');
  await expect(phone.locator('.tab-head__name')).toHaveText(NAME);
  await expectNoSidewaysScroll(phone, 'My tab');
});

test('the big button on a ticket has room for its label while the guest is thinking about a question', async ({ stack, open }) => {
  // BUG, remove test.fail() when it is fixed: "Start anyway" is wider than its button on an iPad (.q-btn--next in
  // src/styles/pos-bar.css), so the letters stick out on both sides.
  await openBar(stack);
  const [drink] = await (await newGuest(stack)).order({ type: 'custom', custom: { base: 'gin' } });
  const asked = await stack.api(`/items/${drink!.id}/ask`, { method: 'POST', as: 'staff', body: { message: 'Lemon or lime?', version: drink!.version } });
  expect(asked.status, asked.text).toBe(200);
  const ipad = await openQueue(open, 'tablet');
  const button = ipad.locator('.q-btn--next');
  await expect(button).toHaveText('Start anyway');
  const spill = await button.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Math.round(range.getBoundingClientRect().width - el.getBoundingClientRect().width);
  });
  test.fail();
  expect(spill, 'pixels the label is wider than the button').toBeLessThanOrEqual(0);
});

test('the buttons behind the three dots wake up when the change before them is saved', async ({ stack, open }) => {
  // BUG, remove test.fail() when it is fixed: opened while a change is still being saved, the sheet shows every button
  // switched off and is not drawn again afterwards (openItemSheet and render in src/scripts/queue.ts), so the bartender
  // has to close it and open it once more.
  await openBar(stack);
  await (await newGuest(stack)).order({ type: 'custom', custom: { base: 'gin' } });
  const ipad = await openQueue(open, 'tablet');
  let save = () => {};
  const slow = new Promise<void>(done => { save = done; });
  await ipad.route(/\/items\/[^/]+\/status$/, async route => { await slow; await route.continue(); });

  const drink = ipad.locator('.q-item');
  await drink.locator('.q-btn--next').click();
  await expect(drink.locator('.status')).toHaveText('Making');
  await drink.getByRole('button', { name: /^More for/ }).click();
  const ask = ipad.locator('#item-dialog').getByRole('button', { name: 'Ask the guest', exact: true });
  await expect(ask).toBeVisible();
  save();
  await expect.poll(async () => (await customOnQueue(stack)).status, 'the change is saved').toBe('making');
  await expect(drink).not.toHaveAttribute('aria-busy', 'true');
  test.fail();
  await expect(ask).toBeEnabled();
});

/** The one custom drink on the queue, as the API has it. */
async function customOnQueue(stack: Stack) {
  const queue = await stack.api('/queue?v=2', { as: 'staff' });
  return queue.body.open[0].items[0];
}

test('a guest has one custom request at a time, and "Surprise me" never drops the allergy note', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/menu/', { device: 'phone', as: 'customer' });
  const ask = phone.getByRole('button', { name: 'Request a custom drink' });
  const form = phone.locator('#custom-dialog');

  await test.step('an allergy alone is not a drink: the form says what is missing', async () => {
    await ask.tap();
    await form.getByLabel('Allergies or anything to avoid').fill('Peanuts');
    await form.getByRole('button', { name: 'Add to my round' }).tap();
    await expect(form.locator('[data-error]')).toHaveText('Pick a spirit or a vibe, write a line, or tap Surprise me.');
  });

  await test.step('"Surprise me" and "No alcohol" keep the note, and the round takes no second request', async () => {
    await chip(form, 'Gin').tap();
    await form.getByText('No alcohol').tap();
    await expect(form.getByRole('radio', { name: 'Gin' }), 'no spirit to pick without alcohol').toBeDisabled();
    await form.getByRole('button', { name: 'Surprise me' }).tap();
    await expect(phone.locator('.cart-item__sub')).toHaveText("No alcohol - bartender's choice");
    await expect(phone.locator('.cart-item__avoid')).toHaveText('Avoid: Peanuts');
    await expect(phone.locator('[data-cart-custom]')).toBeDisabled();
    await expect(phone.locator('[data-cart-custom-hint]')).toHaveText('One custom request per round. Edit the one in your round instead.');
    await sendAs(phone, 'Ana', 1);
    expect((await customOnQueue(stack)).custom).toEqual({
      base: 'none', vibes: [], strength: null, avoid: 'Peanuts', description: '', bartenders_choice: true, no_alcohol: true,
    });
    await phone.getByRole('button', { name: 'Keep browsing' }).tap();
  });

  await test.step('the next request has to wait until the bartender is done with this one', async () => {
    await ask.tap();
    await expect(phone.locator('.toast', { hasText: 'Your custom request is still with the bartender' })).toBeVisible();
    await expect(form).toBeHidden();
    await phone.locator('#cart-drawer').getByRole('button', { name: 'Close' }).tap();

    for (const status of ['making', 'ready', 'completed']) {
      const { id, version } = await customOnQueue(stack);
      const r = await stack.api(`/items/${id}/status`, { method: 'POST', as: 'staff', body: { status, version } });
      expect(r.status, r.text).toBe(200);
    }
    // The phone hears about it on its next look at the tab, a few seconds later.
    await expect(phone.locator('[data-tab-count]').first()).toBeHidden();
    await ask.tap();
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Allergies or anything to avoid'), 'a new request starts empty').toHaveValue('');
  });
});
