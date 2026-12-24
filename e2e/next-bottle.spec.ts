// Best next bottle: the page promises which drinks a missing bottle would open up. These tests buy the bottles and
// check that the fake Bar Assistant agrees, so the page's math is compared with Bar Assistant's own "can we make it".
import { expect, expectNoSidewaysScroll, test, type Page, type Stack } from './support/test.ts';

// Not on the shelf in these tests. Each is the only thing one of the drinks lacks (Green Chartreuse: two drinks).
const BOTTLES = ['Green Chartreuse', 'Lillet Blanc', 'Peach Bitters', 'Sweet Vermouth', 'Velvet Falernum'];
// Bar Assistant doesn't say what these two are, so the page lists them under "Other".
const OTHER = ['Coconut Cream', 'Italicus'];
// Not on the shelf either, but no recipe asks for it, so it must never be suggested.
const UNUSED = 'Gin';

test.beforeEach(({ stack }) => {
  for (const c of stack.ba.cocktails) c.makeable = true; // only the shelf decides
  stack.ba.setStock([...BOTTLES, ...OTHER, UNUSED], false);
});

/** The drinks Bar Assistant can make with these bottles that it can't make without them. The shelf is put back. */
function unlockedBy(stack: Stack, ...bottles: string[]): string[] {
  const missing = bottles.filter(name => !stack.ba.ingredient(name).in_bar_shelf);
  const before = new Set(stack.ba.makeable());
  stack.ba.setStock(missing, true);
  const gained = stack.ba.makeable().filter(slug => !before.has(slug));
  stack.ba.setStock(missing, false);
  return gained.sort();
}

const rows = (page: Page) => page.locator('.nb-row');
const titles = (page: Page) => page.locator('.nb-row__title');
const headline = (page: Page) => page.locator('.nb-headline');
const choose = (page: Page, chip: string) => page.locator('.chip-input', { hasText: new RegExp(`^${chip}$`) }).click();

interface Suggestion { title: string; sub: string; gain: string; drinks: string[] }
/** Opens every suggestion and reads what it promises: "+2", and the drinks it lists (their slugs). */
async function promises(page: Page): Promise<Suggestion[]> {
  const out: Suggestion[] = [];
  for (const row of await rows(page).all()) {
    if (await row.getAttribute('open') === null) await row.locator('summary').click();
    await expect(row.locator('.nb-row__body')).toBeVisible();
    out.push({
      title: await row.locator('.nb-row__title').innerText(),
      sub: await row.locator('.nb-row__sub').innerText(),
      gain: await row.locator('.nb-row__gain b').innerText(),
      drinks: await linkedDrinks(row.locator('a.nb-drink__name')),
    });
  }
  return out;
}
const linkedDrinks = async (links: ReturnType<Page['locator']>) =>
  (await links.evaluateAll(all => all.map(a => new URL((a as HTMLAnchorElement).href).searchParams.get('s') ?? ''))).sort();

test('buying a suggested bottle opens up exactly the drinks the page promised', async ({ stack, open }) => {
  stack.ba.cocktail('the-canon').name = '<img src=x onerror=alert(1)> Canon';
  const page = await open('/next-bottle/', { as: 'owner' });

  await test.step('the owner sees the bottles, the best one first', async () => {
    await expect(titles(page)).toHaveText(BOTTLES);
    const total = stack.ba.cocktails.length;
    const now = stack.ba.makeable().length;
    expect(now, 'eight drinks lack a bottle').toBe(total - 8);
    await expect(headline(page)).toHaveText(`You can make ${now} of ${total} drinks of our own recipes right now.`);
  });

  await test.step('every promise is kept', async () => {
    for (const p of await promises(page)) {
      const gained = unlockedBy(stack, p.title);
      expect(p.drinks, `the drinks listed under ${p.title}`).toEqual(gained);
      expect(p.gain, `the number next to ${p.title}`).toBe(`+${gained.length}`);
    }
    expect(unlockedBy(stack, 'Green Chartreuse')).toEqual(['final-ward', 'woodward-avenue']);
  });

  await test.step('photos load, and a drink name that looks like HTML stays text', async () => {
    const photos = rows(page).first().locator('.nb-drink__photo img:not([aria-hidden])');
    await expect(photos).toHaveCount(2);
    await photos.first().scrollIntoViewIfNeeded();
    await expect.poll(() => photos.evaluateAll(all => (all as HTMLImageElement[]).every(i => /\/photos\//.test(i.currentSrc) && i.naturalWidth > 0))).toBe(true);
    await expect(rows(page).filter({ hasText: 'Sweet Vermouth' }).locator('.nb-drink__name')).toHaveText('<img src=x onerror=alert(1)> Canon');
    await expect(page.locator('img[onerror]')).toHaveCount(0);
  });

  await test.step('what is not a bottle is under Other, and nothing useful is left out', async () => {
    await choose(page, 'Other');
    await expect(titles(page)).toHaveText(OTHER);
    for (const p of await promises(page)) expect(p.drinks, `the drinks listed under ${p.title}`).toEqual(unlockedBy(stack, p.title));
    // Together the two lists are every missing ingredient that opens up a drink. Gin opens up none.
    const useful = stack.ba.ingredients.filter(i => !i.in_bar_shelf && unlockedBy(stack, i.name).length).map(i => i.name);
    expect(useful.sort()).toEqual([...BOTTLES, ...OTHER].sort());
    expect(unlockedBy(stack, UNUSED)).toEqual([]);
  });

  await test.step('choosing a kind of bottle keeps only that kind', async () => {
    await choose(page, 'Vermouth, wine, bitters');
    await expect(titles(page)).toHaveText(['Lillet Blanc', 'Peach Bitters', 'Sweet Vermouth']);
  });
});

test('best pair and next three keep their promises, also for a drink that needs two bottles', async ({ stack, open }) => {
  // Final Ward now lacks two bottles, so neither of them opens it up alone.
  stack.ba.setStock('Maraschino Liqueur', false);
  const missing = [...BOTTLES, 'Maraschino Liqueur'];
  const page = await open('/next-bottle/', { as: 'owner' });

  await test.step('best bottle: one of the two is not enough', async () => {
    await expect(rows(page)).toHaveCount(5);
    const singles = await promises(page);
    expect(singles.map(p => p.title).sort()).toEqual(BOTTLES);
    for (const p of singles) expect(p.drinks, `the drinks listed under ${p.title}`).toEqual(unlockedBy(stack, p.title));
    expect(singles.find(p => p.title === 'Green Chartreuse')).toMatchObject({ gain: '+1', drinks: ['woodward-avenue'] });
  });

  await test.step('best pair', async () => {
    await page.getByRole('tab', { name: 'Best pair' }).click();
    await expect(rows(page)).toHaveCount(10);
    const pairs = await promises(page);
    for (const p of pairs) {
      const [a, b] = p.title.split(' + ') as [string, string];
      const gained = unlockedBy(stack, a, b);
      const onlyBoth = gained.length - unlockedBy(stack, a).length - unlockedBy(stack, b).length;
      expect(p.drinks, `the drinks listed under ${p.title}`).toEqual(gained);
      expect(p.gain, `the number next to ${p.title}`).toBe(`+${gained.length}`);
      expect(p.sub, `the line under ${p.title}`).toBe(onlyBoth ? `${onlyBoth} drink only with both` : 'Each adds its own drinks');
    }
    // The pair that Final Ward needs comes first: as many drinks as any other pair, and one of them needs both.
    expect(pairs[0]!.title.split(' + ').sort()).toEqual(['Green Chartreuse', 'Maraschino Liqueur']);
    expect(pairs[0]).toMatchObject({ gain: '+2', sub: '1 drink only with both', drinks: ['final-ward', 'woodward-avenue'] });
  });

  await test.step('next three: bought one after the other, each adds what it says', async () => {
    // What the best three bottles could add, tried out one by one.
    const best = Math.max(...missing.flatMap((a, i) => missing.slice(i + 1).flatMap((b, j) => missing.slice(i + j + 2).map(c => unlockedBy(stack, a, b, c).length))));
    const now = stack.ba.makeable().length;
    await page.getByRole('tab', { name: 'Next three' }).click();
    await expect(rows(page)).toHaveCount(3);
    await expect(headline(page)).toContainText(`These three, bought in this order, take it to ${now + best}.`);
    for (const p of await promises(page)) {
      const gained = unlockedBy(stack, p.title);
      expect(p.drinks, `the drinks listed under ${p.title}`).toEqual(gained);
      expect(p.gain, `the number next to ${p.title}`).toBe(`+${gained.length}`);
      stack.ba.setStock(p.title, true); // bought, and it stays
      expect(p.sub).toBe(`${stack.ba.makeable().length} drinks in total after this one`);
    }
    expect(stack.ba.makeable()).toHaveLength(now + best);
  });
});

test('the owner checks a bottle while standing in the store', async ({ stack, open }) => {
  const page = await open('/next-bottle/', { as: 'owner' });
  const answer = page.locator('[data-nb-answer]');
  const side = (title: string) => page.locator('.nb-answer__side', { has: page.getByRole('heading', { name: title }) });
  const ask = async (bottle: string) => {
    await page.locator('#nb-bottle').fill(bottle);
    await page.getByRole('button', { name: 'Check it' }).click();
  };
  await expect(rows(page)).toHaveCount(5);

  await ask('');
  await expect(answer).toHaveText('Type the name of a bottle.');

  await test.step('a bottle that only our own recipes use', async () => {
    await ask('green chartreuse');
    await expect(side('Our recipes').locator('summary')).toHaveText('+2 drinks with Green Chartreuse');
    await side('Our recipes').locator('summary').click();
    await expect(side('Our recipes').locator('a.nb-drink__name')).toHaveText(['Final Ward', 'Woodward Avenue']);
    expect(await linkedDrinks(side('Our recipes').locator('a.nb-drink__name'))).toEqual(unlockedBy(stack, 'Green Chartreuse'));
    await expect(side('The bar books')).toContainText('No book recipe asks for "green chartreuse".');
  });

  await test.step('a bottle that both lists use', async () => {
    await ask('sweet vermouth');
    await expect(side('Our recipes').locator('summary')).toHaveText('+1 drink with Sweet Vermouth');
    await expect(side('The bar books').locator('summary')).toHaveText('+57 drinks with Sweet vermouth');
  });

  await test.step('bottles that add nothing', async () => {
    await ask('lemon juice');
    await expect(side('Our recipes')).toContainText('Lemon Juice is already on the shelf.');
    await ask(UNUSED);
    await expect(side('Our recipes')).toContainText('Gin doesn\'t add a drink by itself.');
    await ask('moon dust');
    await expect(side('Our recipes')).toContainText('Bar Assistant has no ingredient called "moon dust"');
  });

  await page.locator('#nb-bottle').fill('');
  await expect(answer).toBeEmpty();
});

test('the owner stops a suggestion, friends no longer see it either, and it can come back', async ({ stack, open }) => {
  const page = await open('/next-bottle/', { as: 'owner' });
  const notSuggested = page.locator('.nb-hidden');
  await expect(titles(page)).toHaveText(BOTTLES);
  await expect(notSuggested).toHaveCount(0);

  await page.getByRole('button', { name: 'Stop suggesting Green Chartreuse' }).click();
  await expect(titles(page)).toHaveText(BOTTLES.slice(1));
  await expect(notSuggested.locator('summary')).toHaveText('Not suggested (1)');
  for (const tab of ['Best pair', 'Next three']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
    await expect(titles(page).filter({ hasText: 'Lillet Blanc' }).first()).toBeVisible();
    await expect(titles(page).filter({ hasText: 'Green Chartreuse' }), tab).toHaveCount(0);
  }

  await test.step('a friend gets the other four, topped up with the best one from the books', async () => {
    const friend = await open('/next-bottle/', { as: 'friend' });
    // The books' best is sweet vermouth, but that is on the list already.
    await expect(titles(friend)).toHaveText([...BOTTLES.slice(1), 'Sparkling wine']);
    await expect(friend.locator('.nb-bring__item').last()).toContainText('Opens up 43 drinks from the bar books, like Manhattan, Martinez and Blood and Sand.');
  });

  await test.step('it is still off the list on the next visit, and can be brought back', async () => {
    const later = await open('/next-bottle/', { sameVisitorAs: page });
    await expect(titles(later)).toHaveText(BOTTLES.slice(1));
    await later.locator('.nb-hidden summary').click();
    await later.getByRole('button', { name: 'Suggest Green Chartreuse again' }).click();
    await expect(titles(later)).toHaveText(BOTTLES);
    await expect(later.locator('.nb-hidden')).toHaveCount(0);
  });
});

test('the bar books: their numbers, the grocery switch, and what shows while the home server is offline', async ({ stack, open }) => {
  const page = await open('/next-bottle/', { as: 'owner' });
  await expect(rows(page)).toHaveCount(5);

  await test.step('the books answer for what is on the shelf right now', async () => {
    await choose(page, 'The bar books');
    await expect(headline(page)).toHaveText('You can make 378 of 1767 drinks in the books right now.');
    await expect(titles(page)).toHaveText(['Sweet vermouth', 'Sparkling wine', 'Dry vermouth', 'Aquavit', 'Suze']);
    await expect(page.locator('.nb-row__gain b')).toHaveText(['+57', '+43', '+42', '+9', '+6']);
    const first = rows(page).first().locator('.nb-drink');
    await expect(first).toHaveCount(57);
    await expect(first.nth(0)).toHaveText('ManhattanExample Bar Book, p. 12');
    await expect(first.nth(1)).toContainText('Make first: cherry bitters');
    const asked = stack.creator.unlockQuestions.at(-1)!;
    expect(asked.shelf).toEqual(stack.ba.ingredients.filter(i => i.in_bar_shelf).map(i => i.name).sort());
    expect(asked.assume_groceries).toBe(false);
  });

  await test.step('the grocery switch counts more drinks and says what to pick up', async () => {
    await page.getByRole('switch', { name: 'Also count drinks that need a grocery run' }).click();
    await expect(headline(page)).toHaveText('You can make 512 of 1767 drinks in the books right now.');
    await expect(rows(page).first().locator('.nb-drink').nth(2)).toContainText('Pick up: orange juice');
  });

  stack.creator.offline = true;
  const later = await open('/next-bottle/', { sameVisitorAs: page });
  const warning = later.locator('[data-nb-list] .notice--warn');
  await test.step('offline: our own recipes still work', async () => {
    await expect(titles(later)).toHaveText(BOTTLES);
  });

  await test.step('offline: a changed question gets the last answer, marked as old', async () => {
    await choose(later, 'The bar books');
    await expect(titles(later).first()).toHaveText('Sweet vermouth');
    // Hiding a bottle makes it a new question, which only the home server can answer.
    await later.getByRole('button', { name: 'Stop suggesting Sweet vermouth' }).click();
    await expect(warning).toContainText('The book list can\'t be reached, so this is the last answer it gave');
    await expect(titles(later)).toHaveText(['Sparkling wine', 'Dry vermouth', 'Aquavit', 'Suze']);
    await later.locator('.nb-hidden summary').click();
    await later.getByRole('button', { name: 'Suggest Sweet vermouth again' }).click();
    await expect(titles(later).first()).toHaveText('Sweet vermouth');
    await expect(warning).toHaveCount(0);
  });

  await test.step('offline: a question that was never answered says so, and Try again works once it is back', async () => {
    await choose(later, 'Liqueurs');
    await expect(later.getByText('The books can\'t be reached')).toBeVisible();
    await expect(rows(later)).toHaveCount(0);
    stack.creator.offline = false;
    await later.getByRole('button', { name: 'Try again' }).click();
    await expect(titles(later)).toHaveText(['Suze']);
    await expect(warning).toHaveCount(0);
  });
});

test('friends get five bottles to bring, guests and strangers get nothing, and it all fits on a phone', async ({ stack, open }) => {
  stack.ba.cocktail('the-canon').name = 'The Extraordinarily Long Named Cocktail Of Doom And Destiny Featuring Several Liqueurs';

  await test.step('the owner on a phone', async () => {
    const owner = await open('/next-bottle/', { as: 'owner', device: 'phone' });
    await expect(rows(owner)).toHaveCount(5);
    await expectNoSidewaysScroll(owner, 'the owner page on a phone');
    await promises(owner); // opens every suggestion
    await owner.locator('#nb-bottle').fill('sweet vermouth');
    await owner.getByRole('button', { name: 'Check it' }).tap();
    await expect(owner.locator('.nb-answer')).toBeVisible();
    await expectNoSidewaysScroll(owner, 'the owner page on a phone, with everything open');
  });

  await test.step('a friend on a phone gets the short list, without the owner\'s tools', async () => {
    const friend = await open('/next-bottle/', { as: 'friend', device: 'phone' });
    await expect(friend.getByRole('heading', { level: 1 })).toHaveText('What to bring');
    await expect(titles(friend)).toHaveText(BOTTLES);
    await expect(friend.locator('.nb-bring__item').first()).toContainText('Opens up 2 drinks on our list: Final Ward and Woodward Avenue.');
    await expect(friend.locator('[data-nb-owner]')).toBeHidden();
    await expect(rows(friend)).toHaveCount(0);
    await expectNoSidewaysScroll(friend, 'the friend list on a phone');
  });

  await test.step('a guest and a visitor who is not signed in', async () => {
    const guest = await open('/next-bottle/', { as: 'customer', device: 'phone' });
    await expect(guest.getByText('This one is for friends of the bar')).toBeVisible();
    const visitor = await open('/next-bottle/', { device: 'phone' });
    await expect(visitor.getByText('Sign in to see the list')).toBeVisible();
    for (const page of [guest, visitor]) {
      await expect(page.locator('.nb-row, .nb-bring__item')).toHaveCount(0);
      await expect(page.locator('[data-nb-owner]')).toBeHidden();
    }
  });

  await test.step('the API keeps to the same rules', async () => {
    for (const [as, list, bring] of [['owner', 200, 200], ['staff', 403, 200], ['friend', 403, 200], ['customer', 403, 403], [undefined, 401, 401]] as const) {
      const who = as ?? 'signed out';
      expect((await stack.api('/unlocks', { as })).status, `${who} asks for the owner's list`).toBe(list);
      expect((await stack.api('/unlocks/what-if?bottle=gin', { as })).status, `${who} asks about a bottle`).toBe(list);
      const answer = await stack.api('/unlocks/bring', { as });
      expect(answer.status, `${who} asks what to bring`).toBe(bring);
      expect(answer.text).not.toMatch(/"(amount|units|instructions)"/);
    }
    const hide = { source: 'ours', key: String(stack.ba.ingredient('Green Chartreuse').id), label: 'Green Chartreuse', hidden: true };
    expect((await stack.api('/unlocks/hidden', { method: 'POST', as: 'friend', body: hide })).status).toBe(403);
  });
});
