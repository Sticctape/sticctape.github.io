// The morning after: everybody's drinks on one receipt. The guests' own receipts add up to it, and what it cost to pour is only for the owner.
import { addBottle, newGuest, openBar } from './support/bar.ts';
import { expect, expectNoSidewaysScroll, test, type Stack } from './support/test.ts';

const custom = { type: 'custom', custom: { base: 'gin', vibes: ['smoky'] } };

/** Made and picked up. */
async function pickedUp(stack: Stack, drinks: { id: string }[]) {
  for (const drink of drinks) {
    for (const [status, version] of [['ready', 1], ['completed', 2]] as const) {
      const r = await stack.api(`/items/${drink.id}/status`, { method: 'POST', as: 'staff', body: { status, version } });
      expect(r.status, r.text).toBe(200);
    }
  }
}

test('the party receipt adds everybody up, and only the owner sees what the pours cost', async ({ stack, open }) => {
  await addBottle(stack, { brand: 'Test', name: 'Rye One', kind: 'rye', ingredient: 'Rittenhouse Rye Whiskey', price_cents: 3000 });
  await openBar(stack);
  const ana = await newGuest(stack, 'Ana');
  const ben = await newGuest(stack, 'Ben');
  await pickedUp(stack, await ana.order('final-ward'));
  await pickedUp(stack, await ben.order('final-ward', { type: 'menu', cocktail: 'final-ward', for_name: 'Cy' }, custom));
  await ben.order('final-ward'); // still on its way
  const night = (await stack.api('/bar')).body.night_id as string;
  const address = `/stats/nights/${night}/receipt`;
  const party = (await stack.api(address, { as: 'owner' })).body;
  const price = party.lines[0].price as number;

  const ipad = await open('/stats/', { as: 'owner', device: 'tablet' });
  const paper = ipad.locator('.receipt');
  const note = ipad.locator('[data-receipt-note]');
  const amount = (of: string) => paper.locator('.receipt__totals div', { hasText: of }).locator('dd');

  await test.step('it opens from the night, with every drink, every guest and nothing to pay', async () => {
    await ipad.getByRole('link', { name: 'Party receipt' }).tap();
    await expect(ipad).toHaveURL(new RegExp(`/stats/receipt/\\?night=${night}$`));
    const rows = paper.locator('.receipt__lines').first().locator('li');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(/^3 xFinal Ward\$\d+\.\d\d to pour/);
    await expect(rows.first().locator('.receipt__amt')).toHaveText(`$${3 * price}.00`);
    await expect(rows.last()).toContainText("Custom request + bartender's ego surcharge$18.00");
    await expect(paper.locator('.receipt__extra').first().locator('li')).toHaveText([`3 xBen$${2 * price + 18}.00`, `1 xAna$${price}.00`]);
    await expect(amount('Subtotal')).toHaveText(`$${3 * price + 18}.00`);
    await expect(paper.locator('.receipt__total dd')).toHaveText('$0.00');
    await expect(amount('Poured, 3 drinks')).toHaveText(`$${party.cost.total.toFixed(2)}`);
    await expect(amount('Not counted')).toHaveText('1 drink');
    await expect(paper).toContainText('4 drinks enjoyed by 2 guests');
    await expect(note).toContainText('What you paid: Rittenhouse Rye Whiskey.');
    await expect(note).toContainText(/Guessed, no price yet: .*Green Chartreuse/);
    await expectNoSidewaysScroll(ipad, 'the party receipt on an iPad');
  });

  await test.step('guests and costs can stay off it, also when it is shared', async () => {
    await ipad.evaluate(() => { Object.assign(navigator, { share: async (d: ShareData) => { document.documentElement.dataset.shared = d.text; } }); });
    const shared = async () => {
      await ipad.getByRole('button', { name: 'Share' }).tap();
      return (await ipad.locator('html').getAttribute('data-shared'))!;
    };
    expect(await shared()).toMatch(/to pour[\s\S]*THE GUESTS[\s\S]*Ben[\s\S]*ON THE HOUSE/);
    await ipad.getByLabel('Guests').uncheck();
    await ipad.getByLabel('Pour cost').uncheck();
    await expect(paper.locator('.receipt__extra')).toHaveCount(0);
    await expect(paper).not.toContainText(/Ana|Ben|to pour/);
    const text = await shared();
    expect(text).toContain('3 x Final Ward');
    expect(text).not.toMatch(/Ana|Ben|to pour|ON THE HOUSE/);
  });

  await test.step("the guests' own receipts add up to it and say nothing about the cost", async () => {
    const own = await Promise.all([ana, ben].map(g => stack.api(`/tabs/me/receipt?night=${night}`, { as: 'customer', tab: g.key })));
    expect(own.map(r => r.body.subtotal)).toEqual([price, 2 * price + 18]);
    for (const r of own) expect(r.text).not.toMatch(/cost|"paid"|guessed/);
    expect((await stack.api(address, { as: 'customer' })).status).toBe(403);
    expect((await stack.api(address, { as: 'staff' })).status).toBe(403);
    const phone = await open(`/stats/receipt/?night=${night}`, { as: 'customer', device: 'phone' });
    await expect(phone.getByText('Owner only')).toBeVisible();
    await expect(phone.locator('.receipt')).toHaveCount(0);
  });

  await test.step('a night that was deleted has no receipt', async () => {
    expect((await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'cancel' } })).status).toBe(200);
    expect((await stack.api('/stats/nights/delete', { method: 'POST', as: 'owner', body: { ids: [night] } })).status).toBe(200);
    await ipad.reload();
    await expect(ipad.getByText('That night is gone')).toBeVisible();
    await ipad.getByRole('button', { name: 'Pick a night' }).tap();
    await expect(ipad).toHaveURL(/\/stats\/$/);
  });
});
