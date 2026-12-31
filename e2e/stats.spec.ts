// The morning after: the owner clears test nights out of the stats, and the night that is on can't go with them.
import { newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, test, type Stack } from './support/test.ts';

const nightsOf = async (stack: Stack) => (await stack.api<{ nights: { id: string; items_completed: number; closed_at: string | null }[] }>('/stats/nights', { as: 'owner' })).body.nights;
const closeBar = async (stack: Stack) => expect((await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'cancel' } })).status).toBe(200);

/** A drink that was made and picked up. */
async function served(stack: Stack, name: string) {
  const guest = await newGuest(stack, name);
  const [drink] = await guest.order('final-ward');
  for (const [status, version] of [['ready', 1], ['completed', 2]] as const) {
    const r = await stack.api(`/items/${drink!.id}/status`, { method: 'POST', as: 'staff', body: { status, version } });
    expect(r.status, r.text).toBe(200);
  }
  return guest;
}

test('the owner deletes test nights, many at once or one by one, but never the night that is on', async ({ stack, open }) => {
  // Oldest first: one with a drink, one where the drink was cancelled at closing time, two empty ones, and tonight.
  await openBar(stack);
  const mike = await served(stack, 'Mike');
  await closeBar(stack);
  await openBar(stack);
  await (await newGuest(stack, 'Practice')).order('final-ward');
  await closeBar(stack);
  for (let i = 0; i < 2; i++) { await openBar(stack); await closeBar(stack); }
  await openBar(stack);
  await served(stack, 'Sue');
  const [tonight, , , , first] = await nightsOf(stack);

  const ipad = await open('/stats/', { as: 'owner', device: 'tablet' });
  const rows = ipad.locator('.own-nights > li');
  const boxes = ipad.locator('.own-nights input[type=checkbox]');
  const dialog = ipad.locator('#confirm-dialog');
  await expect(rows).toHaveCount(5);
  await expect(ipad.getByRole('button', { name: 'CSV for this night' })).toBeVisible();
  await expect(ipad.getByRole('button', { name: 'Delete night', exact: true }), 'tonight is selected and still open').toHaveCount(0);

  await test.step('the nights without a drink are ticked with one button', async () => {
    await ipad.getByRole('button', { name: 'Delete nights' }).tap();
    await expect(boxes).toHaveCount(5);
    await expect(boxes.first(), 'the open night').toBeDisabled();
    await expect(ipad.getByRole('group', { name: 'Delete nights' }).getByRole('button', { name: 'Delete' })).toBeDisabled();
    await ipad.getByRole('button', { name: 'Tick the 3 with no drinks served' }).tap();
    expect(await boxes.evaluateAll(all => all.map(b => (b as HTMLInputElement).checked))).toEqual([false, true, true, true, false]);
    await expect(ipad.getByRole('button', { name: 'Delete 3 nights' })).toBeEnabled();
  });

  await test.step('the box names the nights that had drinks, and Cancel deletes nothing', async () => {
    await rows.last().tap(); // anywhere on the row
    await ipad.getByRole('button', { name: 'Delete 4 nights' }).tap();
    await expect(dialog).toContainText(/4 nights\. Drinks were served on 1 of them: .+ \(1\)\./);
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await expect(dialog).toBeHidden();
    expect(await nightsOf(stack)).toHaveLength(5);
    await rows.last().tap();
  });

  await test.step('three go, and the night with a drink and tonight stay', async () => {
    await ipad.getByRole('button', { name: 'Delete 3 nights' }).tap();
    await expect(dialog).toContainText('3 nights, and no drinks were served on any of them.');
    await dialog.getByRole('button', { name: 'Delete forever' }).tap();
    await expect(ipad.getByText('3 nights deleted.')).toBeVisible();
    await expect(rows).toHaveCount(2);
    await expect(boxes, 'back to the normal list').toHaveCount(0);
    expect((await nightsOf(stack)).map(n => n.id)).toEqual([tonight!.id, first!.id]);
    await expectNoSidewaysScroll(ipad, 'the stats on an iPad');
  });

  await test.step('one night goes from its own page', async () => {
    await rows.last().getByRole('button').tap();
    await ipad.getByRole('button', { name: 'Delete night', exact: true }).tap();
    await expect(dialog).toContainText('1 tab, 1 drink served.');
    await dialog.getByRole('button', { name: 'Delete forever' }).tap();
    await expect(ipad.getByText('1 night deleted.')).toBeVisible();
    await expect(rows).toHaveCount(1);
    await expect(ipad.getByRole('button', { name: 'Delete nights' }), 'only tonight is left').toBeHidden();
  });

  await test.step('tonight goes on as if nothing happened, and guests keep their tabs', async () => {
    expect(await nightsOf(stack)).toEqual([expect.objectContaining({ id: tonight!.id, items_completed: 1, closed_at: null })]);
    expect((await stack.api('/rounds/mine', { as: 'customer', tab: mike.key })).body).toMatchObject({ open: [], history: [] });
    await mike.order('final-ward');
    await expect(ipad.locator('[data-tabs]')).toContainText('Practice');
  });
});

test('deleting nights on a phone, when the bar opens or the connection drops meanwhile', async ({ stack, open, problems }) => {
  for (let i = 0; i < 2; i++) { await openBar(stack); await closeBar(stack); }
  const phone = await open('/stats/', { as: 'owner', device: 'phone' });
  const rows = phone.locator('.own-nights > li');
  const dialog = phone.locator('#confirm-dialog');
  await expect(rows).toHaveCount(2);
  await phone.getByRole('button', { name: 'Delete nights' }).tap();
  await phone.getByRole('button', { name: 'Tick the 2 with no drinks served' }).tap();
  await expectNoSidewaysScroll(phone, 'ticking nights on a phone');

  // The answer gets lost after the nights were deleted: the page looks for itself instead of guessing.
  await openBar(stack);
  await phone.route('**/stats/nights/delete', async route => { await route.fetch(); await route.abort(); });
  await phone.getByRole('button', { name: 'Delete 2 nights' }).tap();
  await dialog.getByRole('button', { name: 'Delete forever' }).tap();
  await expect(phone.getByText('We could not reach the bar.', { exact: false })).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('open now');
  expect(problems.list).toEqual([]);
});

test('the last box before a night is gone tells the truth and waits for an answer', async ({ stack, open }) => {
  await openBar(stack);
  await served(stack, 'Ana');
  await served(stack, 'Ben');
  await closeBar(stack);
  await openBar(stack);
  await served(stack, 'Test');
  await closeBar(stack);
  await openBar(stack);
  const [tonight] = await nightsOf(stack);
  const desk = await open('/stats/', { as: 'owner' });
  const rows = desk.locator('.own-nights > li');
  const dialog = desk.locator('#confirm-dialog');
  const forever = dialog.getByRole('button', { name: 'Delete forever' });
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('open now');

  await test.step('a night that was still open when the list loaded is described as it ended', async () => {
    await served(stack, 'Sue');
    await closeBar(stack);
    await rows.first().getByRole('button').click();
    await desk.getByRole('button', { name: 'Delete night', exact: true }).click();
    await expect(dialog).toContainText('1 tab, 1 drink served.');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await desk.keyboard.press('Escape');
  });

  await test.step('the second half of a double tap, or a held Enter, does not answer it', async () => {
    const button = desk.getByRole('button', { name: 'Delete night', exact: true });
    // Right after it opened, before the pause is over.
    const early = await button.evaluate(async (el: HTMLButtonElement) => {
      el.click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const ok = document.querySelector<HTMLButtonElement>('[data-confirm-ok]')!;
      ok.click();
      return { disabled: ok.disabled, open: document.querySelector<HTMLDialogElement>('#confirm-dialog')!.open };
    });
    expect(early).toEqual({ disabled: true, open: true });
    await expect(forever).toBeEnabled();
    await desk.keyboard.press('Enter'); // the focus is on Cancel
    await expect(dialog).toBeHidden();
    await button.focus();
    await desk.keyboard.down('Enter');
    for (let i = 0; i < 40; i++) { await desk.keyboard.down('Enter'); await desk.waitForTimeout(30); }
    await desk.keyboard.up('Enter');
    if (await dialog.isVisible()) await desk.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    expect(await nightsOf(stack)).toHaveLength(3);
  });

  await test.step('the busiest night comes first, and the list is right even if it was loaded again meanwhile', async () => {
    await desk.reload();
    await desk.getByRole('button', { name: 'Delete nights' }).click();
    for (const box of (await desk.locator('.own-nights input[type=checkbox]').all()).slice(1)) await box.check();
    await desk.getByRole('button', { name: 'Delete 2 nights' }).click();
    await expect(dialog).toContainText(/Drinks were served on 2 of them: [^;]+ \(2\); [^;]+ \(1\)\./);
    // The login changes in another tab of the browser, so this page loads its list again behind the box.
    const other = await open('/', { sameVisitorAs: desk });
    const again = desk.waitForResponse(r => r.url().endsWith('/stats/nights'));
    await other.evaluate(() => {
      const key = 'streeters.session.v1';
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), exp: 4102444800 }));
    });
    await again;
    await expect(rows).toHaveCount(3);
    await forever.click();
    await expect(desk.getByText('2 nights deleted.')).toBeVisible();
    await expect(rows).toHaveCount(1);
    expect((await nightsOf(stack)).map(n => n.id)).toEqual([tonight!.id]);
  });

  await test.step('a list that did not load leaves no button behind for a night, and says so', async () => {
    await expect(desk.getByRole('button', { name: 'Delete night', exact: true })).toBeVisible();
    await desk.route('**/api/v2/stats/nights*/**', route => route.abort());
    await desk.route('**/api/v2/stats/nights', route => route.abort());
    await desk.getByRole('button', { name: 'Delete night', exact: true }).click();
    await forever.click();
    await expect(desk.getByText('Could not load nights')).toBeVisible();
    await expect(desk.getByRole('button', { name: 'Delete night', exact: true })).toHaveCount(0);
    await desk.unrouteAll();
    await desk.locator('.own-nights').getByRole('button', { name: 'Try again' }).click();
    await expect(rows).toHaveCount(1);
    await desk.getByRole('button', { name: 'Delete night', exact: true }).click();
    await forever.click();
    await expect(desk.getByText('1 night deleted.')).toBeVisible();
    await expect(desk.getByText('No nights yet')).toBeVisible();
  });
});
