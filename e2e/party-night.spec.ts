// Party night from start to finish, the way it will run on New Year's Eve:
// a guest orders on a phone, the bartender works the queue on an iPad, the bottles count down, and undo puts it back.
import { addBottle, bottleLevels, openBar, undo } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, signIn, test } from './support/test.ts';

test('party night: phone order with changes, iPad queue, stock down, undo puts it back', async ({ stack, open }) => {
  await openBar(stack);
  await addBottle(stack, { brand: 'Rittenhouse', name: 'Rye', kind: 'rye', ingredient: 'Rittenhouse Rye Whiskey' });
  await addBottle(stack, { brand: 'Del Maguey', name: 'Vida', kind: 'mezcal', ingredient: 'Del Maguey Vida Mezcal' });
  const levels = async () => { const l = await bottleLevels(stack); return { rye: l['Rittenhouse Rye'], mezcal: l['Del Maguey Vida'] }; };
  expect(await levels()).toEqual({ rye: 750, mezcal: 750 });

  // ---- the guest, on a phone ----
  const phone = await open('/menu/', { device: 'phone' });
  await signIn(phone, 'customer'); // the party password from the QR card
  const card = (name: string) => phone.locator('.card', { has: phone.getByRole('heading', { name, exact: true }) });
  const options = phone.locator('#options-dialog');
  const chip = (name: string) => options.locator('.chip-input', { hasText: new RegExp(`^${name}$`) });
  const cart = phone.locator('.cart-item');

  await test.step('guest changes a Final Ward: less sweet, stronger, mezcal for the rye', async () => {
    await card('Final Ward').getByRole('button', { name: /Make it yours/ }).tap();
    await expect(options.locator('legend')).toHaveText(['Sweetness', 'Strength', 'Swap the Rittenhouse Rye Whiskey']);
    for (const name of ['Less sweet', 'Stronger', 'Del Maguey Vida Mezcal']) await chip(name).tap();
    await phone.getByRole('button', { name: 'Add to my round' }).last().tap();
  });

  await test.step('guest adds a plain Final Ward and a Painkiller, then sends the round', async () => {
    await card('Final Ward').getByRole('button', { name: /^Add a Final Ward/ }).tap();
    await card('Painkiller').getByRole('button', { name: /^Add a Painkiller/ }).tap();
    await phone.locator('[data-open-cart]:visible').first().tap();
    await expect(cart).toHaveCount(3);
    await expect(cart.nth(0)).toContainText('Less sweet, Stronger, Del Maguey Vida Mezcal instead of Rittenhouse Rye Whiskey');
    await expect(cart.nth(1).locator('.cart-item__options')).toHaveCount(0);
    await phone.locator('[data-cart-send]').tap();
    await phone.locator('#tab-name').fill('Mike');
    await phone.locator('#tab-dialog button[type=submit]').first().tap();
    await expect(phone.getByText('Your round of 3 is in the queue')).toBeVisible();
    await expect(phone.locator('[data-cart-sent]')).toContainText('Del Maguey Vida Mezcal instead of');
    await expectNoSidewaysScroll(phone, 'the menu on a phone');
  });

  // ---- the bartender, on an iPad ----
  const ipad = await open('/queue/', { device: 'tablet' });
  await signIn(ipad, 'staff');
  await expect(ipad.locator('.q-round')).toBeVisible();
  const start = ipad.locator('[data-start]');
  if (await start.isVisible()) await start.click();

  await test.step('the ticket and the phone alert carry the changes', async () => {
    await expect(ipad.locator('.q-round')).toContainText('Mike');
    const bold = ipad.locator('.q-item__options strong');
    await expect(bold).toHaveText(['Less sweet', 'Stronger', 'Del Maguey Vida Mezcal instead of Rittenhouse Rye Whiskey']);
    expect(Number(await bold.first().evaluate(e => getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(700);
    await expect.poll(() => stack.ntfy.text()).toContain('Final Ward (less sweet, stronger, Del Maguey Vida Mezcal instead of Rittenhouse Rye Whiskey), Final Ward, Painkiller');
    await expectNoSidewaysScroll(ipad, 'the queue on an iPad');
  });

  let poured: Awaited<ReturnType<typeof levels>>;
  await test.step('Ready takes one pour from each bottle', async () => {
    await ipad.getByRole('button', { name: 'Start all 3' }).click();
    await expect(ipad.getByRole('button', { name: 'All 3 ready' })).toBeVisible();
    expect(await levels(), 'nothing is poured before Ready').toEqual({ rye: 750, mezcal: 750 });
    await ipad.getByRole('button', { name: 'All 3 ready' }).click();
    // One Final Ward came from the rye, the swapped one from the mezcal: the same pour off each.
    await expect.poll(async () => { const l = await levels(); return l.rye! < 750 && l.rye === l.mezcal; }).toBe(true);
    poured = await levels();
  });

  await test.step('the guest sees the drinks are ready', async () => {
    await phone.goto('/orders/');
    await expect(phone.locator('.tab-item .status')).toHaveText(Array(3).fill('Ready - come grab it'));
  });

  await test.step('undo gives the pours back, and Ready again takes them once', async () => {
    await undo(ipad, /3 .*ready/i);
    await expect.poll(levels).toEqual({ rye: 750, mezcal: 750 });
    await ipad.getByRole('button', { name: 'All 3 ready' }).click();
    await expect.poll(levels).toEqual(poured);
  });

  await test.step('picked up: the round leaves the queue and lands in the guest\'s history', async () => {
    await ipad.getByRole('button', { name: 'All 3 picked up' }).click();
    await expect(ipad.locator('.q-round')).toHaveCount(0);
    expect(await levels(), 'picking up pours nothing more').toEqual(poured);
    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(phone.locator('.hist-item', { hasText: 'Less sweet' })).toBeVisible();
    await expectNoSidewaysScroll(phone, 'My tab on a phone');
  });

  await test.step('the guest never sees stock', async () => {
    const menu = await stack.api('/menu', { as: 'customer' });
    expect(menu.text).not.toMatch(/"amount"|"units"|instructions|level_ml/);
    expect((await stack.api('/queue?v=2', { as: 'customer' })).status).toBe(403);
  });
});
