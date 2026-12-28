// Drink options, "Make it yours": a guest asks for a drink less sweet, lighter or stronger, or with another spirit.
// The plain path (pick, send, pour, undo) is in party-night.spec.ts. This file is about what happens around it: changing
// your mind, the owner's switches, a bottle that runs out in the meantime, and ordering the same thing again.
import { addBottle, newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, signIn, test, type Page, type Stack } from './support/test.ts';

const MEZCAL = 'Del Maguey Vida Mezcal';
const TEQUILA = 'Adictivo Reposado Tequila';
const OVERPROOF = 'Dark Overproof Rum, eg. Dr Bird';
const FULL_WARD = `Less sweet, Stronger, ${MEZCAL} instead of Rittenhouse Rye Whiskey`;
/** The same change, as the API takes it. */
const FULL_WARD_ORDER = { type: 'menu', cocktail: 'final-ward', options: { sweet: 'less', strength: 'stronger', base: MEZCAL } };
// Where the site keeps the guest's tab on their phone (src/lib/pos-api.ts).
const TAB_KEY = 'streeters.tabKey.v1';

interface Offer { less_sweet: boolean; lighter: boolean; stronger: boolean; base: string | null; swaps: string[] }
interface QueuedItem { cocktail_name: string; options: { sweet: string | null; strength: string | null; base: { name: string; from: string } | null } | null }

/** What tonight's menu tells a guest about changing this drink. Null: nothing can be changed. */
async function offerOf(stack: Stack, slug: string): Promise<Offer | null> {
  const menu = await stack.api<{ categories: { items: { slug: string; options: Offer | null }[] }[] }>('/menu', { as: 'customer' });
  const drink = menu.body.categories.flatMap(c => c.items).find(i => i.slug === slug);
  if (!drink) throw new Error(`${slug} is not on the menu`);
  return drink.options;
}

/** The drinks waiting at the bar, with their changes. */
async function queued(stack: Stack): Promise<[string, QueuedItem['options']][]> {
  const queue = await stack.api<{ open: { items: QueuedItem[] }[] }>('/queue?v=2', { as: 'staff' });
  expect(queue.status, queue.text).toBe(200);
  return queue.body.open.flatMap(r => r.items).map(i => [i.cocktail_name, i.options]);
}

/** Give a phone that is already open a tab, as if this guest had ordered before. */
async function useTab(phone: Page, key: string): Promise<void> {
  await phone.evaluate(([name, value]) => localStorage.setItem(name!, value!), [TAB_KEY, key]);
  await phone.reload();
}

/** The parts of the guest's phone these tests touch. */
function guestPhone(phone: Page) {
  const dialog = phone.locator('#options-dialog');
  const card = (name: string) => phone.locator('.card', { has: phone.getByRole('heading', { name, exact: true }) });
  const chip = (name: string) => dialog.locator('.chip-input').filter({ has: phone.getByText(name, { exact: true }) });
  const rows = phone.locator('.cart-item');
  return {
    dialog, card, chip, rows,
    picked: () => dialog.locator('input:checked').evaluateAll(all => all.map(i => (i as HTMLInputElement).value)),
    add: (name: string) => card(name).getByRole('button', { name: `Add a ${name}` }).tap(),
    addChanged: async (name: string, ...chips: string[]) => {
      await card(name).getByRole('button', { name: /Make it yours/ }).tap();
      for (const c of chips) await chip(c).tap();
      await dialog.getByRole('button', { name: 'Add to my round' }).tap();
      await expect(dialog).toBeHidden();
    },
    openRound: () => phone.locator('[data-open-cart]:visible').first().tap(),
    send: () => phone.locator('[data-cart-send]').tap(),
    dropAndSend: () => phone.getByRole('button', { name: 'Drop that change and send' }).tap(),
  };
}

const guestsCanChange = (owner: Page, drink: string) => owner.getByRole('switch', { name: `Guests can change ${drink}` });
const masterSwitch = (owner: Page) => owner.getByRole('switch', { name: 'Guests can change their drinks' });
const bottleSwitch = (owner: Page, bottle: string) => owner.locator('.opt-bottles').getByRole('switch', { name: bottle, exact: true });

test('a guest changes a drink that is already in their round, and the phone remembers it', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const guest = guestPhone(phone);

  await test.step('the choices start at "as made"', async () => {
    await guest.card('Final Ward').getByRole('button', { name: /Make it yours/ }).tap();
    await expect(guest.dialog.locator('legend')).toHaveText(['Sweetness', 'Strength', 'Swap the Rittenhouse Rye Whiskey']);
    expect(await guest.picked(), 'an empty value is "As made" or "Keep it"').toEqual(['', '', '']);
    await expectNoSidewaysScroll(phone, 'the menu with the choices open');
    for (const name of ['Less sweet', 'Stronger', MEZCAL]) await guest.chip(name).tap();
    await guest.dialog.getByRole('button', { name: 'Add to my round' }).tap();
  });

  await test.step('a drink added as made can be changed from the round', async () => {
    await guest.add('Painkiller');
    await guest.openRound();
    await expect(guest.rows).toHaveCount(2);
    await expect(guest.rows.nth(1).locator('.cart-item__options')).toHaveCount(0);
    await guest.rows.nth(1).getByRole('button', { name: 'Make it yours: Painkiller' }).tap();
    await guest.chip('Lighter').tap();
    await guest.dialog.getByRole('button', { name: 'Save changes' }).tap();
    await expect(guest.rows.nth(1).locator('.cart-item__options')).toHaveText('Lighter');
    await expect(guest.rows, 'it changes the drink, it does not add one').toHaveCount(2);
  });

  await test.step('opening it again shows what was picked', async () => {
    await guest.rows.nth(1).getByRole('button', { name: 'Change it: Painkiller' }).tap();
    expect(await guest.picked()).toEqual(['', 'lighter', '']);
    await phone.keyboard.press('Escape');
    await expect(guest.dialog).toBeHidden();
    await guest.rows.nth(0).getByRole('button', { name: 'Change it: Final Ward' }).tap();
    expect(await guest.picked()).toEqual(['less', 'stronger', MEZCAL]);
    await phone.keyboard.press('Escape');
    await expect(guest.dialog).toBeHidden();
    await expect(guest.rows.nth(0).locator('.cart-item__options'), 'closing without saving changes nothing').toHaveText(FULL_WARD);
  });

  await test.step('the round is still there after a reload, changes and all', async () => {
    await phone.reload();
    await guest.openRound();
    await expect(guest.rows.locator('.cart-item__options')).toHaveText([FULL_WARD, 'Lighter']);
    await expectNoSidewaysScroll(phone, 'the round on a phone');
  });
});

test('the owner switches a drink off before the round is sent: the guest drops that change and sends the rest', async ({ stack, open }) => {
  await openBar(stack);
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  await useTab(phone, (await newGuest(stack)).key);
  const guest = guestPhone(phone);
  await guest.addChanged('Final Ward', 'Less sweet', 'Stronger', MEZCAL);
  await guest.add('Final Ward');
  await guest.addChanged('Painkiller', 'Lighter');
  await guest.openRound();
  await expect(guest.rows).toHaveCount(3);

  await test.step('the owner signs in on an iPad and switches Painkiller off', async () => {
    const ipad = await open('/options/', { device: 'tablet' });
    await expect(ipad.locator('main')).toContainText('Owner only');
    await signIn(ipad, 'owner');
    await expect(guestsCanChange(ipad, 'Painkiller')).toBeChecked();
    await guestsCanChange(ipad, 'Painkiller').click();
    await expect.poll(() => offerOf(stack, 'painkiller')).toBeNull();
    expect(await offerOf(stack, 'final-ward'), 'the other drinks keep their choices').not.toBeNull();
  });

  await test.step('the round is refused as a whole, and stays on the phone', async () => {
    await guest.send();
    await expect(phone.locator('[data-cart-error]')).toContainText("Painkiller can't be changed like that anymore");
    await expect(guest.rows).toHaveCount(3);
    expect(await queued(stack), 'nothing was sent').toEqual([]);
  });

  await test.step('one tap drops only that change and sends all three drinks', async () => {
    await guest.dropAndSend();
    await expect(phone.getByText('Your round of 3 is in the queue')).toBeVisible();
    await expect(phone.locator('[data-cart-sent] .cart__sent-options')).toHaveText([FULL_WARD]);
    expect(await queued(stack)).toEqual([
      ['Final Ward', { sweet: 'less', strength: 'stronger', base: { name: MEZCAL, from: 'Rittenhouse Rye Whiskey' } }],
      ['Final Ward', null],
      ['Painkiller', null],
    ]);
  });
});

test('order again keeps the changes, and when the bottle runs out only that part is dropped', async ({ stack, open }) => {
  await openBar(stack);
  const mezcal = await addBottle(stack, { brand: 'Del Maguey', name: 'Vida', kind: 'mezcal', ingredient: MEZCAL });
  const mike = await newGuest(stack);
  const [first] = await mike.order(FULL_WARD_ORDER);
  for (const status of ['ready', 'completed']) {
    const { version } = (await stack.api('/rounds/mine', { as: 'customer', tab: mike.key })).body.open[0].items[0];
    const r = await stack.api(`/items/${first!.id}/status`, { method: 'POST', as: 'staff', body: { status, version } });
    expect(r.status, r.text).toBe(200);
  }

  const phone = await open('/orders/', { as: 'customer', device: 'phone' });
  await useTab(phone, mike.key);
  const guest = guestPhone(phone);

  await test.step('order again from My tab brings the changes along', async () => {
    await phone.getByRole('tab', { name: 'History' }).tap();
    const enjoyed = phone.locator('.hist-item', { hasText: 'Final Ward' });
    await expect(enjoyed).toContainText(FULL_WARD);
    await enjoyed.getByRole('button', { name: 'Order again' }).tap();
    await guest.openRound();
    await expect(guest.rows.locator('.cart-item__options')).toHaveText([FULL_WARD]);
  });

  await test.step('the owner counts the mezcal as empty: it is no longer offered', async () => {
    expect((await offerOf(stack, 'final-ward'))!.swaps).toContain(MEZCAL);
    // Bar Assistant still lists it as in stock. The bar's own count is what decides.
    const r = await stack.api(`/bottles/${mezcal.id}/level`, { method: 'POST', as: 'owner', body: { level: 0 } });
    expect(r.status, r.text).toBe(200);
    const offer = (await offerOf(stack, 'final-ward'))!;
    expect(offer.swaps).not.toContain(MEZCAL);
    expect(offer.swaps, 'the other spirits still are').toContain(TEQUILA);
  });

  await test.step('the guest keeps less sweet and stronger, only the mezcal goes', async () => {
    await guest.send();
    await expect(phone.locator('[data-cart-error]')).toContainText("Final Ward can't be changed like that anymore");
    await guest.dropAndSend();
    await expect(phone.getByText('Your drink is in the queue')).toBeVisible();
    await expect(phone.locator('[data-cart-sent] .cart__sent-options')).toHaveText(['Less sweet, Stronger']);
    expect(await queued(stack)).toEqual([['Final Ward', { sweet: 'less', strength: 'stronger', base: null }]]);
  });

  await test.step('the menu on the phone does not show the empty bottle', async () => {
    await phone.goto('/menu/');
    await guest.card('Final Ward').getByRole('button', { name: /Make it yours/ }).tap();
    await expect(guest.chip(TEQUILA)).toBeVisible();
    await expect(guest.chip(MEZCAL)).toHaveCount(0);
  });
});

test('one switch turns drink changes off for the whole menu, and back on', async ({ stack, open }) => {
  await openBar(stack);
  const mike = await newGuest(stack);
  const ipad = await open('/options/', { as: 'owner', device: 'tablet' });
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const { card } = guestPhone(phone);
  const changeButtons = phone.getByRole('button', { name: /Make it yours/ });

  await guestsCanChange(ipad, 'Painkiller').click();
  await expect.poll(() => offerOf(stack, 'painkiller')).toBeNull();
  await expect(card('Final Ward').getByRole('button', { name: /Make it yours/ })).toBeVisible();

  await test.step('off: guests can still order, but not change anything', async () => {
    await masterSwitch(ipad).click();
    await expect.poll(() => offerOf(stack, 'final-ward')).toBeNull();
    await phone.reload();
    await expect(card('Final Ward').getByRole('button', { name: 'Add a Final Ward' })).toBeVisible();
    await expect(changeButtons).toHaveCount(0);
    // A phone that still shows the old menu is refused too.
    const late = await mike.send([FULL_WARD_ORDER]);
    expect([late.status, late.body.code]).toEqual([409, 'option_unavailable']);
    await mike.order('final-ward');
  });

  await test.step("the owner's page still says so after a reload", async () => {
    await ipad.reload();
    await expect(masterSwitch(ipad)).not.toBeChecked();
    await expect(ipad.locator('.opt-drinks')).toHaveClass(/is-off/);
    await expect(ipad.locator('.opt-drinks'), 'the drinks below can not be tapped while everything is off').toHaveJSProperty('inert', true);
  });

  await test.step('back on: every drink is as it was, so Painkiller stays off', async () => {
    await masterSwitch(ipad).click();
    await expect.poll(() => offerOf(stack, 'final-ward')).not.toBeNull();
    expect(await offerOf(stack, 'painkiller')).toBeNull();
    await expect(ipad.locator('.opt-drinks')).not.toHaveClass(/is-off/);
    await expect(guestsCanChange(ipad, 'Painkiller')).not.toBeChecked();
    await phone.reload();
    await expect(card('Final Ward').getByRole('button', { name: /Make it yours/ })).toBeVisible();
    await expect(card('Painkiller').getByRole('button', { name: 'Add a Painkiller' })).toBeVisible();
    await expect(card('Painkiller').getByRole('button', { name: /Make it yours/ })).toHaveCount(0);
  });
});

test('the owner picks which bottles guests may swap in', async ({ stack, open }) => {
  // Two sipping bottles next to what the drinks use, and one spirit that is out of stock.
  for (const name of ['Ardbeg 10 Year Scotch', 'Hibiki Harmony Whisky']) stack.ba.ingredient(name);
  stack.ba.setStock('Smirnoff Vodka', false);
  await openBar(stack);
  const ipad = await open('/options/', { as: 'owner', device: 'tablet' });
  const phone = await open('/menu/', { as: 'customer', device: 'phone' });
  const { card, chip } = guestPhone(phone);
  const finalWard = ipad.locator('.pm-pick__row', { hasText: 'Final Ward' });
  const openChoices = async () => {
    await phone.reload();
    await card('Final Ward').getByRole('button', { name: /Make it yours/ }).tap();
    await expect(chip('Keep it')).toBeVisible();
  };

  await test.step('overproof rum and sipping bottles start off, everything else in stock starts on', async () => {
    await expect(ipad.locator('.opt-bottles label', { has: ipad.locator('input:not(:checked)') }))
      .toHaveText(['Ardbeg 10 Year Scotch', OVERPROOF, 'Plantaray O.F.T.D Overproof Rum', 'Hibiki Harmony Whisky']);
    await expect(bottleSwitch(ipad, TEQUILA)).toBeChecked();
    await expect(bottleSwitch(ipad, 'Smirnoff Vodka'), 'a spirit that is out of stock has no switch').toHaveCount(0);
    await expectNoSidewaysScroll(ipad, "the owner's page on an iPad");
  });

  await test.step('one bottle off: it goes from every drink, and the switch keeps the focus', async () => {
    await expect(finalWard).toContainText(TEQUILA);
    await openChoices();
    await expect(chip(TEQUILA)).toBeVisible();
    await bottleSwitch(ipad, TEQUILA).click();
    await expect(finalWard).not.toContainText(TEQUILA);
    await expect(finalWard, 'only that bottle goes').toContainText(MEZCAL);
    await expect(bottleSwitch(ipad, TEQUILA)).toBeFocused();
    await openChoices();
    await expect(chip(MEZCAL)).toBeVisible();
    await expect(chip(TEQUILA)).toHaveCount(0);
  });

  await test.step('it stays off after a reload, and comes back when switched on', async () => {
    await ipad.reload();
    await expect(bottleSwitch(ipad, TEQUILA)).not.toBeChecked();
    await bottleSwitch(ipad, TEQUILA).click();
    await expect(finalWard).toContainText(TEQUILA);
    expect((await offerOf(stack, 'final-ward'))!.swaps).toContain(TEQUILA);
  });

  await test.step('a bottle that starts off can be switched on', async () => {
    expect((await offerOf(stack, 'final-ward'))!.swaps).not.toContain(OVERPROOF);
    await bottleSwitch(ipad, OVERPROOF).click();
    await expect.poll(async () => (await offerOf(stack, 'final-ward'))!.swaps).toContain(OVERPROOF);
  });

  await test.step('the page also fits on a phone', async () => {
    const small = await open('/options/', { as: 'owner', device: 'phone' });
    await expect(bottleSwitch(small, OVERPROOF)).toBeChecked();
    await bottleSwitch(small, OVERPROOF).scrollIntoViewIfNeeded();
    await expectNoSidewaysScroll(small, "the owner's page on a phone");
  });
});

test('guests learn the names of what they can change, never amounts or stock', async ({ stack, open }) => {
  await openBar(stack);
  await addBottle(stack, { brand: 'Del Maguey', name: 'Vida', kind: 'mezcal', ingredient: MEZCAL });
  const mike = await newGuest(stack);
  await mike.order(FULL_WARD_ORDER);

  await test.step('the menu and the guest\'s own round carry names only', async () => {
    for (const as of [undefined, 'customer'] as const) {
      const menu = await stack.api('/menu', { as });
      expect(menu.status).toBe(200);
      expect(menu.text, `the menu for ${as ?? 'someone not signed in'}`).not.toMatch(/"amount"|"units"|instructions|level_ml|spares|"allowed"/);
    }
    expect(Object.keys((await offerOf(stack, 'final-ward'))!).sort()).toEqual(['base', 'less_sweet', 'lighter', 'stronger', 'swaps']);
    const mine = await stack.api('/rounds/mine', { as: 'customer', tab: mike.key });
    expect(mine.body.open[0].items[0].options).toEqual({ sweet: 'less', strength: 'stronger', base: { name: MEZCAL, from: 'Rittenhouse Rye Whiskey' } });
  });

  await test.step('only the owner can read or flip the switches', async () => {
    for (const [as, status] of [[undefined, 401], ['customer', 403], ['staff', 403]] as const) {
      expect((await stack.api('/options', { as })).status, `reading as ${as ?? 'nobody'}`).toBe(status);
      expect((await stack.api('/options', { as, method: 'POST', body: { cocktail_id: '*', on: false } })).status, `switching as ${as ?? 'nobody'}`).toBe(status);
    }
    expect(await offerOf(stack, 'final-ward'), 'nothing was switched off').not.toBeNull();
    const phone = await open('/options/', { as: 'customer', device: 'phone' });
    await expect(phone.locator('main')).toContainText('Owner only');
    await expect(phone.getByRole('switch')).toHaveCount(0);
  });
});
