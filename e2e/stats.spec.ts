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
