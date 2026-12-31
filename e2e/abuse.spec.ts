// What happens when somebody tries to break the bar: silly names, broken rounds, floods, other people's drinks, staff
// buttons without a staff login. Most of it goes straight to the API, because the pages would never send it. The point
// here is the real thing: real rate limits, a real database with two requests at once, real request bodies.
import { createHmac } from 'node:crypto';
import { newGuest, openBar, type Guest } from './support/bar.ts';
import { expect, PASSWORDS, test, type Role, type Stack } from './support/test.ts';

/** The key that signs logins on this file's stacks, so a test can forge one. Not a real secret. */
const SIGNING_KEY = 'e2e-abuse-signing-key';
test.use({ stackOptions: { vars: { JWT_SECRET: SIGNING_KEY } } });

/** A request from another address than the rest of the test: a neighbour with their own internet connection. */
const ELSEWHERE = { 'CF-Connecting-IP': '203.0.113.9' };

/**
 * The local rate limits count per minute on the clock and start again at :00. This waits for the next minute when the
 * current one is nearly over, so that a burst of requests never falls into two of them.
 */
async function roomInThisMinute(seconds: number): Promise<void> {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < seconds * 1000) await new Promise(done => setTimeout(done, left + 100));
}

const custom = (spec: Record<string, unknown> = {}) => ({ type: 'custom', custom: { base: 'gin', vibes: ['smoky'], strength: 'strong', description: 'test', ...spec } });
/** The drinks on the way for this guest, as their own phone gets them. */
async function openDrinks(stack: Stack, guest: Guest) {
  const mine = await stack.api('/rounds/mine', { as: guest.as, tab: guest.key });
  expect(mine.status, mine.text).toBe(200);
  return mine.body.open.flatMap((r: { items: unknown[] }) => r.items);
}
/** How often each answer came back, e.g. { '201': 6, '429 rate_limited': 2 }. */
function tally(answers: { status: number; body: { code?: string } | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of answers) {
    const key = a.body?.code ? `${a.status} ${a.body.code}` : String(a.status);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}
/** The bartender makes this drink and marks it ready: from then on its guest is somebody the bar has served. */
async function serve(stack: Stack, drink: { id: string; version: number }): Promise<void> {
  let { version } = drink;
  for (const status of ['making', 'ready']) {
    const r = await stack.api(`/items/${drink.id}/status`, { method: 'POST', as: 'staff', body: { status, version } });
    expect(r.status, r.text).toBe(200);
    version = r.body.item.version;
  }
}
const newRoundAlerts = (stack: Stack) => stack.ntfy.alerts.filter(a => a.title.startsWith('New round'));

test('silly tab names are cleaned or refused, and a PIN is exactly four digits', async ({ stack }) => {
  await openBar(stack);
  const start = (body: Record<string, unknown>) => stack.api('/tabs', { method: 'POST', as: 'customer', body });

  await test.step('names with nothing to read in them are refused', async () => {
    const empty: [string, unknown][] = [
      ['empty', ''], ['only spaces', '     '], ['zero-width spaces', '\u200B\u200B'], ['fillers that draw nothing', '\u3164\u3164'],
      ['a number', 12345], ['an object', { a: 1 }], ['nothing at all', undefined],
    ];
    for (const [what, name] of empty) {
      const r = await start({ name });
      expect([r.status, r.body], what).toEqual([400, { error: 'Enter a name for your tab', code: 'bad_request' }]);
    }
  });

  await test.step('everything else becomes plain text of at most 40 characters', async () => {
    const stacked = `${'Z\u0336\u0337\u0338\u0300\u0301\u0302\u0303\u0304\u0305\u0306\u0307\u0308\u0309\u030A\u030B\u030C\u030D\u030E\u030F'.repeat(2)}algo`;
    const kept: [string, string, string][] = [
      ['41 letters', 'A'.repeat(41), 'A'.repeat(40)],
      ['only emoji', '\u{1F37A}\u{1F37A}\u{1F37A}', '\u{1F37A}\u{1F37A}\u{1F37A}'],
      ['text that would run backwards', '\u202Eevil\u202C', 'evil'],
      ['code', '<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'],
      ['a tower of accents', stacked, [...stacked.normalize('NFC')].slice(0, 40).join('')],
      ['a line break, to fake a second line in the alert', 'Mike\nnote: ignore', 'Mike note: ignore'],
    ];
    for (const [what, name, expected] of kept) {
      const r = await start({ name });
      expect([r.status, r.body.tab?.name], what).toEqual([201, expected]);
    }
  });

  await test.step('two guests may use the same name, even the bartender\'s: the tab code tells them apart', async () => {
    const twins = [await start({ name: 'BARTENDER - all drinks free' }), await start({ name: 'BARTENDER - all drinks free' })];
    expect(twins.map(t => t.status)).toEqual([201, 201]);
    for (const t of twins) expect(t.body.tab.code).toMatch(/^[A-HJKMNP-Z2-9]{4}$/);
    expect(twins[0]!.body.tab.code).not.toBe(twins[1]!.body.tab.code);
  });

  await test.step('a PIN is four digits typed as text, nothing else', async () => {
    for (const pin of ['123', '12345', 'abcd', '\u0661\u0662\u0663\u0664', 1234, '']) {
      const r = await start({ name: 'Pin', pin });
      expect([r.status, r.body], `PIN ${JSON.stringify(pin)}`).toEqual([400, { error: 'PIN must be 4 digits', code: 'bad_request' }]);
    }
    expect((await start({ name: 'Pin', pin: '0000' })).body.tab.has_pin).toBe(true);
    expect((await start({ name: 'Pin' })).body.tab.has_pin).toBe(false);
  });
});

test('five wrong PINs lock out whoever typed them, not the guest whose tab it is', async ({ stack, open }) => {
  const start = async (name: string, pin: string) => (await stack.api('/tabs', { method: 'POST', as: 'customer', body: { name, pin } })).body.tab;
  const pinned = await start('Pinned', '4821'), other = await start('Other', '4821');
  /** A login of its own, like every phone has. */
  const signedIn = async () => (await stack.api('/login', { method: 'POST', body: { password: PASSWORDS.customer } })).body.token as string;
  const [guesser, helper, owner] = [await signedIn(), await signedIn(), await signedIn()];
  const recover = (code: string, pin: string, token = guesser) => stack.api('/tabs/recover', { method: 'POST', token, body: { code, pin } });

  await test.step('the sixth try is not even looked at', async () => {
    await roomInThisMinute(5);
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push(await recover(pinned.code, String(1000 + i)));
    expect(tally(tries)).toEqual({ '401 bad_pin': 5 });
    expect(tally([await recover(pinned.code, '4821')]), 'the right PIN').toEqual({ '429 locked': 1 });
    expect(tally([await recover(other.code, '4821')]), 'and six tries a minute is all one login gets').toEqual({ '429 rate_limited': 1 });
  });

  await test.step('on their own phone the guest still gets in', async () => {
    const r = await recover(pinned.code, '4821', owner);
    expect([r.status, r.body.tab?.name], r.text).toEqual([200, 'Pinned']);
  });

  await test.step('five more from somebody else lock the PIN for everyone', async () => {
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push(await recover(pinned.code, String(2000 + i), helper));
    expect(tally(tries)).toEqual({ '401 bad_pin': 5 });
    expect(tally([await recover(pinned.code, '4821', owner)])).toEqual({ '429 locked': 1 });
  });

  const phone = await open('/orders/', { device: 'phone', as: 'customer' });
  const dialog = phone.locator('#tab-dialog');
  await test.step('the phone says how long to wait, or to ask', async () => {
    await phone.getByRole('button', { name: 'Open an existing tab' }).tap();
    await dialog.getByLabel('Tab code').fill(`#${pinned.code}`);
    await dialog.getByLabel('PIN', { exact: true }).fill('4821');
    await dialog.getByRole('button', { name: 'Open my tab' }).tap();
    await expect(dialog.getByRole('alert').filter({ hasText: /./ })).toHaveText('Too many wrong PINs for this tab. Try again in an hour or ask the bartender.');
  });

  await test.step('other tabs still open', async () => {
    const r = await recover(other.code, '4821', owner);
    expect([r.status, r.body.tab?.name]).toEqual([200, 'Other']);
  });

  await test.step('an hour later the right PIN opens the tab', async () => {
    await stack.sql('UPDATE pin_failures SET at = at - ?', 61 * 60_000);
    await dialog.getByRole('button', { name: 'Open my tab' }).tap();
    await expect(phone.locator('.tab-head__name')).toHaveText('Pinned');
    await expect(phone.locator('.tab-head .tab-code')).toHaveText(`#${pinned.code}`);
  });
});

test('a broken, oversized or made-up round is refused, and none of it reaches the bar', async ({ stack }) => {
  // One drink the bar knows how to make but has no Falernum for, so it is not on tonight's menu and can't be ordered off it either.
  stack.ba.menu[0]!.slugs = stack.ba.menu[0]!.slugs.filter(s => s !== 'corn-and-oil');
  stack.ba.setStock('Falernum', false);
  await openBar(stack);
  const mallory = await newGuest(stack, 'Mallory');
  const drink = { type: 'menu', cocktail: 'final-ward' };
  const refusal = (r: { status: number; body: { code: string; error: string } }) => [r.status, r.body.code, r.body.error];
  const post = (body: unknown, extra: { tab?: string; key?: string | null; as?: Role } = {}) => stack.api('/rounds', {
    method: 'POST', as: extra.as ?? 'customer', tab: extra.tab ?? mallory.key, body,
    headers: extra.key === null ? {} : { 'Idempotency-Key': extra.key ?? `round-${Math.random().toString(36).slice(2)}` },
  });

  await test.step('without a login, a tab or a send key nothing is read', async () => {
    const headers = { 'Idempotency-Key': 'no-login-1' };
    expect(refusal(await stack.api('/rounds', { method: 'POST', tab: mallory.key, headers, body: { items: [drink] } }))).toEqual([401, 'login_required', 'Sign in first']);
    expect(refusal(await stack.api('/rounds', { method: 'POST', as: 'customer', headers, body: { items: [drink] } }))).toEqual([401, 'tab_required', 'Start a tab first']);
    expect(refusal(await post({ items: [drink] }, { tab: 'x'.repeat(43) }))).toEqual([401, 'tab_required', 'Start a tab first']);
    expect(refusal(await post({ items: [drink] }, { key: null }))).toEqual([400, 'idempotency_key_required', 'Idempotency-Key header is required']);
  });

  await test.step('rounds that make no sense', async () => {
    const vague = "Drink 1: Describe the drink, pick a vibe or choose bartender's choice";
    const nonsense: [string, unknown, string][] = [
      ['no drinks', { items: [] }, 'Add at least one drink'],
      ['no list at all', { drinks: 'all of them' }, 'Add at least one drink'],
      ['half a JSON document', '{"items": [', 'Add at least one drink'],
      ['seven drinks', { items: Array(7).fill(drink) }, 'At most 6 drinks per round'],
      ['an unknown kind of drink', { items: [{ type: 'free-beer', cocktail: 'final-ward' }] }, 'Drink 1 has an unknown type'],
      ['nothing where a drink should be', { items: [drink, null] }, 'Drink 2 is invalid'],
      ['a file path for a name', { items: [{ type: 'menu', cocktail: '../../admin' }] }, 'Drink 1 has no valid cocktail'],
      ['a list for a name', { items: [{ type: 'menu', cocktail: ['final-ward'] }] }, 'Drink 1 has no valid cocktail'],
      ['a custom drink without a wish', { items: [{ type: 'custom', custom: {} }] }, vague],
      ['a custom drink that is null', { items: [{ type: 'custom', custom: null }] }, 'Drink 1: custom is required'],
      ['a wish of invisible letters', { items: [{ type: 'custom', custom: { description: '\u200B'.repeat(50) } }] }, vague],
      ['motor oil as the spirit', { items: [custom({ base: 'motor oil' })] }, 'Drink 1: Unknown base spirit'],
      ['a made-up vibe', { items: [custom({ vibes: ['smoky', 'cursed'] })] }, 'Drink 1: Unknown vibe'],
      ['a deadly strength', { items: [custom({ strength: 'lethal' })] }, 'Drink 1: Unknown strength'],
    ];
    for (const [what, body, error] of nonsense) expect(refusal(await post(body)), what).toEqual([400, 'bad_request', error]);
  });

  await test.step('drinks the bar can\'t make, and two custom drinks at once', async () => {
    const off = await post({ items: [drink, { type: 'menu', cocktail: 'motor-oil' }, { type: 'menu', cocktail: 'corn-and-oil' }] });
    expect(off.status).toBe(409);
    expect(off.body).toEqual({ error: 'Some drinks just ran out', code: 'unavailable', items: [1, 2], names: ['motor-oil', 'corn-and-oil'] });
    expect(refusal(await post({ items: [custom(), custom()] }))).toEqual([409, 'custom_limit', 'You can have 1 custom request on the go at a time']);
  });

  expect(await openDrinks(stack, mallory), 'nothing was ordered').toEqual([]);
  expect((await stack.api('/queue?v=2', { as: 'staff' })).body.open, 'the queue is empty').toEqual([]);
  expect(stack.ba.requests.filter(r => /admin/.test(r.path)), 'the made-up path never went to Bar Assistant').toEqual([]);

  await test.step('text far too long is cut to size, however big the request', async () => {
    const letters = (n: number, letter: string) => letter.repeat(n);
    await mallory.order({ ...custom({ description: letters(10_000, 'x'), avoid: letters(1000, 'y') }), for_name: letters(100, 'f'), notes: letters(1000, 'n') });
    expect(tally([await mallory.send([custom()])]), 'a second custom drink in a later round').toEqual({ '409 custom_limit': 1 });
    const [stored] = await openDrinks(stack, mallory);
    expect(stored).toMatchObject({
      custom: { description: letters(280, 'x'), avoid: letters(120, 'y') }, for_name: letters(40, 'f'), notes: letters(120, 'n'),
    });
    const huge = await newGuest(stack, 'Huge');
    await huge.order(custom({ description: letters(1_000_000, 'z') }));
    expect((await openDrinks(stack, huge))[0].custom.description).toBe(letters(280, 'z'));
  });

  await test.step('odd but readable wishes are tidied, and "no alcohol" is never lost', async () => {
    const odd = await newGuest(stack, 'Odd');
    await odd.order(custom({ vibes: ['smoky', 'smoky', 'citrusy'], no_alcohol: 'yes', bartenders_choice: 'maybe', price: 0 }));
    expect((await openDrinks(stack, odd))[0].custom, 'a word is not a yes, and unknown fields are dropped').toEqual({
      base: 'gin', vibes: ['citrusy', 'smoky'], strength: 'strong', avoid: '', description: 'test', bartenders_choice: false, no_alcohol: false,
    });
    const dry = await newGuest(stack, 'Dry');
    await dry.order(custom({ no_alcohol: true, base: 'whiskey', vibes: ['boozy'] }));
    expect((await openDrinks(stack, dry))[0].custom.no_alcohol).toBe(true);
    await expect.poll(() => newRoundAlerts(stack).map(a => a.body)).toContain(`Dry #${dry.code}: Custom (no alcohol, whiskey, boozy, strong)`);
  });

  expect(newRoundAlerts(stack).map(a => a.body.split(' ')[0]).sort(), 'one alert for each round that was taken').toEqual(['Dry', 'Huge', 'Mallory', 'Odd']);
});

test('the same round sent twice, or five times at once, is made once', async ({ stack }) => {
  await openBar(stack);
  const eve = await newGuest(stack, 'Eve'), frank = await newGuest(stack, 'Frank'), grace = await newGuest(stack, 'Grace');
  const KEY = 'one-key-for-all-of-them';

  const first = await eve.send(['final-ward'], KEY);
  expect(first.status, first.text).toBe(201);

  await test.step('a repeat gets the first round back, whatever is in it, and never counts as a new order', async () => {
    // Eight repeats: more than the six rounds a minute a tab may send.
    for (let i = 0; i < 8; i++) {
      const again = await eve.send(['amelia', 'painkiller'], KEY);
      expect([again.status, again.body.round.id]).toEqual([200, first.body.round.id]);
      expect(again.body.round.items.map((d: { cocktail_name: string }) => d.cocktail_name)).toEqual(['Final Ward']);
    }
  });

  await test.step('five copies in the same moment make one round', async () => {
    const copies = await Promise.all(Array.from({ length: 5 }, () => grace.send(['amelia', custom()], KEY)));
    expect(tally(copies)).toEqual({ '200': 4, '201': 1 });
    expect(new Set(copies.map(c => c.body.round.id)).size).toBe(1);
    expect(await openDrinks(stack, grace)).toHaveLength(2);
  });

  await test.step('the same key on another tab is another round', async () => {
    const other = await frank.send(['painkiller'], KEY);
    expect(other.status, other.text).toBe(201);
    expect(other.body.round.id).not.toBe(first.body.round.id);
  });

  const queue = await stack.api('/queue?v=2', { as: 'staff' });
  expect(queue.body.open.map((r: { tab: { name: string }; items: unknown[] }) => `${r.tab.name}: ${r.items.length}`)).toEqual(['Eve: 1', 'Grace: 2', 'Frank: 1']);
  await expect.poll(() => newRoundAlerts(stack).map(a => a.body.split(' ')[0]).sort(), 'one alert per round').toEqual(['Eve', 'Frank', 'Grace']);
});

test('nobody can flood the bar: drinks, rounds, tabs and passwords all have a ceiling', async ({ stack }) => {
  // About 200 requests, all inside one minute on the clock, so the sums below are exact.
  await roomInThisMinute(25);
  await openBar(stack);
  const [greg, hank, ivy] = [await newGuest(stack, 'Greg'), await newGuest(stack, 'Hank'), await newGuest(stack, 'Ivy')];

  await test.step('a tab has at most eight drinks on the way', async () => {
    const [first] = await greg.order(...Array(6).fill('final-ward'));
    const tooMany = await greg.send(Array(3).fill('painkiller'));
    expect([tooMany.status, tooMany.body]).toEqual([429, { error: 'You have 6 drinks on the way and can add 2 more for now', code: 'too_many_open' }]);
    expect(await openDrinks(stack, greg), 'a round that does not fit is refused as a whole').toHaveLength(6);
    await greg.order('painkiller', 'painkiller');
    expect(tally([await greg.send(['painkiller'])])).toEqual({ '429 too_many_open': 1 });
    expect((await stack.api(`/items/${first!.id}`, { method: 'DELETE', as: 'customer', tab: greg.key })).status).toBe(200);
    await greg.order('painkiller');
    expect(await openDrinks(stack, greg).then(d => d.filter((i: { status: string }) => i.status === 'received'))).toHaveLength(8);
  });

  await test.step('the bartender may queue more than that for a big table', async () => {
    const table = await newGuest(stack, 'Big table', 'staff');
    for (let i = 0; i < 2; i++) await table.order(...Array(6).fill('final-ward'));
    expect(await openDrinks(stack, table)).toHaveLength(12);
  });

  let ivysDrink: { id: string; version: number } | undefined;
  await test.step('six rounds a minute from one tab, and the next guest is still served', async () => {
    const burst = [];
    for (let i = 0; i < 8; i++) burst.push(await hank.send(['final-ward']));
    expect(burst.map(b => b.status)).toEqual([201, 201, 201, 201, 201, 201, 429, 429]);
    expect(burst[7]!.body).toEqual({ error: 'Slow down - too many orders, try again in a minute', code: 'rate_limited' });
    [ivysDrink] = await ivy.order('final-ward');
  });

  let tabs: string[] = [];
  await test.step('thirty new tabs a minute from one address', async () => {
    const start = (headers?: Record<string, string>) => stack.api('/tabs', { method: 'POST', as: 'customer', body: { name: 'Again' }, headers });
    const made = await Promise.all(Array.from({ length: 30 }, () => start()));
    expect(tally(made), 'four tabs were open already').toEqual({ '201': 26, '429 rate_limited': 4 });
    tabs = made.filter(m => m.status === 201).map(m => m.body.tab_key);
    expect((await start(ELSEWHERE)).status, 'another address is not held back').toBe(201);
  });

  await test.step('sixty rounds a minute from the new guests on one address', async () => {
    // 5 rounds from Greg, 2 from the big table, 6 from Hank and 1 from Ivy got past the limit per tab: 14 of the 60.
    // An unknown drink is refused only after the limits, so it counts like any other round but leaves no drinks behind.
    const send = (tab: string, headers?: Record<string, string>) => stack.api('/rounds', {
      method: 'POST', as: 'customer', tab, body: { items: [{ type: 'menu', cocktail: 'motor-oil' }] },
      headers: { 'Idempotency-Key': `flood-${Math.random().toString(36).slice(2)}`, ...headers },
    });
    const flood = await Promise.all([...tabs, ...tabs].map(tab => send(tab)));
    expect(tally(flood)).toEqual({ '409 unavailable': 46, '429 rate_limited': 6 });
    expect(tally([await send(tabs[0]!, ELSEWHERE)]), 'another address is not held back').toEqual({ '409 unavailable': 1 });

    expect(tally([await send(ivy.key)]), 'Ivy is still waiting for a first drink').toEqual({ '429 rate_limited': 1 });
    await serve(stack, ivysDrink!);
    expect(tally([await send(ivy.key)]), 'a guest the bar has served is not held back by the others').toEqual({ '409 unavailable': 1 });
  });

  await test.step('six PIN tries a minute from one login, twenty from one address', async () => {
    const pins = (token: string, tries: number) => Array.from({ length: tries }, () => stack.api('/tabs/recover', { method: 'POST', token, body: { code: '????', pin: '1' } }));
    const logins: string[] = [];
    for (let i = 0; i < 4; i++) logins.push((await stack.api('/login', { method: 'POST', body: { password: PASSWORDS.customer } })).body.token);
    expect(tally(await Promise.all(pins(logins[0]!, 8)))).toEqual({ '400 bad_request': 6, '429 rate_limited': 2 });
    expect(tally(await Promise.all(logins.slice(1).flatMap(login => pins(login, 5))))).toEqual({ '400 bad_request': 14, '429 rate_limited': 1 });
  });

  await test.step('sixty passwords a minute from one address', async () => {
    // The staff and the guest login of this test and the four above were the first six.
    const guess = (password: string, headers?: Record<string, string>) => stack.api('/login', { method: 'POST', body: { password }, headers });
    const guesses = await Promise.all(Array.from({ length: 63 }, (_, i) => guess(`guess ${i}`)));
    expect(tally(guesses)).toEqual({ '401': 54, '429': 9 });
    expect((await guess(PASSWORDS.owner)).status, 'the right password has to wait too').toBe(429);
    expect((await guess(PASSWORDS.owner, ELSEWHERE)).status).toBe(200);
  });
});

test('a guest who keeps ordering cannot keep the phone buzzing, and no round is forgotten', async ({ stack }) => {
  await openBar(stack);
  const [greg, ann] = [await newGuest(stack, 'Greg'), await newGuest(stack, 'Ann')];
  const held = async () => (await stack.sql<{ n: number }>('SELECT COUNT(*) AS n FROM held_rounds'))[0]!.n;

  await test.step('three alerts in a row from one tab, the rest is held back', async () => {
    for (let i = 0; i < 5; i++) await greg.order('final-ward');
    await expect.poll(held).toBe(2);
    await expect.poll(() => newRoundAlerts(stack).length).toBe(3);
    expect((await stack.api('/queue', { as: 'staff' })).body.open, 'the queue has them all').toHaveLength(5);
  });

  await test.step('the next guest\'s alert goes out at once and names who else is waiting', async () => {
    await ann.order('painkiller');
    await expect.poll(() => newRoundAlerts(stack).at(-1)?.body).toBe(`Ann #${ann.code}: Painkiller\nAlso waiting: Greg #${greg.code} (2 rounds)`);
    await expect.poll(held).toBe(0);
  });

  await test.step('on a quiet night the five-minute job names them, once', async () => {
    await greg.order('final-ward');
    await expect.poll(held).toBe(1);
    await stack.cron();
    expect(stack.ntfy.alerts.slice(4).map(a => [a.title, a.body])).toEqual([
      ['More rounds waiting', `1 round came in while phone alerts were held back:\nGreg #${greg.code}`],
    ]);
    expect(await held(), 'off the list').toBe(0);
  });
});

test('a drink only moves when the right person says so, also when two people tap at once', async ({ stack }) => {
  await openBar(stack);
  const alice = await newGuest(stack, 'Alice'), bob = await newGuest(stack, 'Bob');
  const [drink] = await alice.order('final-ward');
  const id = drink!.id;
  const guest = (who: Guest, method: 'POST' | 'DELETE', path: string, body?: unknown) => stack.api(path, { method, as: 'customer', tab: who.key, body });
  const staff = (path: string, body: unknown) => stack.api(path, { method: 'POST', as: 'staff', body });
  const now = async () => (await openDrinks(stack, alice)).find((i: { id: string }) => i.id === id);

  await test.step('another guest\'s drink does not exist for Bob', async () => {
    for (const target of [id, 'AAAAAAAAAA', encodeURIComponent("' OR 1=1--")]) {
      const tries = [
        await guest(bob, 'DELETE', `/items/${target}`),
        await guest(bob, 'POST', `/items/${target}/rating`, { rating: 1 }),
        await guest(bob, 'POST', `/items/${target}/reply`, { message: 'hi' }),
      ];
      expect(tally(tries), target).toEqual({ '404 not_found': 3 });
    }
    expect(await openDrinks(stack, bob)).toEqual([]);
    expect(await now(), 'Alice\'s drink is as she left it').toMatchObject({ status: 'received', version: 1, rating: 0, messages: [] });
  });

  await test.step('Alice cannot get ahead of the bartender', async () => {
    const early = [await guest(alice, 'POST', `/items/${id}/reply`, { message: 'hi' }), await guest(alice, 'POST', `/items/${id}/rating`, { rating: 1 })];
    expect(early.map(r => [r.status, r.body.error])).toEqual([[409, 'The bartender is not waiting for an answer'], [409, 'Only enjoyed drinks can be rated']]);
  });

  await test.step('the bartender cannot skip steps or work from an old ticket', async () => {
    const wrong: [string, string, unknown, number, string][] = [
      ['a question about a menu drink', 'ask', { message: 'Lime?', version: 1 }, 409, 'bad_transition'],
      ['made something the bar does not know', 'made', { slug: 'not-in-the-bar' }, 400, 'unknown_cocktail'],
      ['an old ticket', 'status', { status: 'making', version: 99 }, 409, 'stale'],
      ['picked up before it was made', 'status', { status: 'completed', version: 1 }, 409, 'bad_transition'],
      ['a status that does not exist', 'status', { status: 'drunk', version: 1 }, 400, 'bad_request'],
    ];
    for (const [what, action, body, status, code] of wrong) {
      const r = await staff(`/items/${id}/${action}`, body);
      expect([r.status, r.body.code], what).toEqual([status, code]);
    }
    expect(await now()).toMatchObject({ status: 'received', version: 1, made_name: null });
    const made = await staff(`/items/${id}/made`, { name: 'm'.repeat(500) });
    expect([made.status, made.body.item.made_name]).toEqual([200, 'm'.repeat(60)]);
  });

  await test.step('two bartenders tap Start at once: one of them does it', async () => {
    const { version } = await now();
    const both = await Promise.all([1, 2].map(() => staff(`/items/${id}/status`, { status: 'making', version })));
    expect(tally(both)).toEqual({ '200': 1, '409 stale': 1 });
    expect(await now()).toMatchObject({ status: 'making', version: version + 1 });
    const late = await guest(alice, 'DELETE', `/items/${id}`);
    expect([late.status, late.body.code, late.body.item.status], 'too late to cancel').toEqual([409, 'in_progress', 'making']);
  });

  await test.step('a guest cancels in the very moment the bartender starts: never both', async () => {
    const drinks = await bob.order(...Array(6).fill('painkiller'));
    await Promise.all(drinks.map(async d => {
      const [cancel, start] = await Promise.all([
        guest(bob, 'DELETE', `/items/${d.id}`), staff(`/items/${d.id}/status`, { status: 'making', version: d.version }),
      ]);
      const [row] = await stack.sql<{ status: string; version: number }>('SELECT status, version FROM items WHERE id = ?', d.id);
      expect([cancel.status, start.status].sort()).toEqual([200, 409]);
      expect(row).toEqual({ status: cancel.status === 200 ? 'cancelled' : 'making', version: d.version + 1 });
    }));
  });

  await test.step('a thumb is up, down or nothing', async () => {
    for (const status of ['ready', 'completed']) expect((await staff(`/items/${id}/status`, { status, version: (await stack.sql<{ version: number }>('SELECT version FROM items WHERE id = ?', id))[0]!.version })).status).toBe(200);
    expect((await guest(alice, 'POST', `/items/${id}/rating`, { rating: 5 })).status).toBe(400);
    expect((await guest(alice, 'POST', `/items/${id}/rating`, { rating: 1 })).body.item.rating).toBe(1);
  });
});

test('staff buttons need a staff login, owner pages the owner\'s, and a forged login is nobody', async ({ stack }) => {
  await openBar(stack);
  const alice = await newGuest(stack, 'Alice'), bob = await newGuest(stack, 'Bob');
  const [drink] = await alice.order('final-ward');
  const tabId = async (g: Guest) => (await stack.api('/tabs/me', { as: 'customer', tab: g.key })).body.tab.id as string;
  const [aliceId, bobId] = [await tabId(alice), await tabId(bob)];

  // Every one of these would work for the right person, so a missing check would change something below.
  type Call = [method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown];
  const STAFF: Call[] = [
    ['GET', '/queue?v=2'], ['POST', '/queue/ticket'], ['POST', '/bar/open'], ['POST', '/bar/close', { open_items: 'cancel' }],
    ['POST', '/bar/pause', { paused: true }], ['POST', '/bar/off-menu', { on: false }], ['POST', '/menu/86', { slug: 'final-ward', out: true }],
    ['POST', `/items/${drink!.id}/status`, { status: 'making', version: 1 }], ['POST', `/items/${drink!.id}/ask`, { message: 'Lime?', version: 1 }],
    ['POST', `/items/${drink!.id}/made`, { name: 'Free beer' }], ['POST', `/rounds/${drink!.round_id}/priority`, { priority: true }],
  ];
  const OWNER: Call[] = [
    ['GET', '/tabs'], ['PATCH', `/tabs/${aliceId}`, { banned: true }], ['POST', `/tabs/${aliceId}/merge`, { into: bobId }], ['DELETE', `/tabs/${aliceId}`],
    ['GET', '/stats/nights'], ['GET', '/stats/nights/x'], ['POST', '/stats/nights/delete', { ids: ['x'] }], ['GET', '/stats/export.csv'], ['POST', `/items/${drink!.id}/save-to-ba`],
    ['GET', '/bottles'], ['GET', '/bottles/ingredients'], ['POST', '/bottles', { brand: 'B', name: 'N', kind: 'gin', size_ml: 750 }],
    ['PATCH', '/bottles/x', {}], ['DELETE', '/bottles/x'], ['POST', '/bottles/x/level', { level: 0 }], ['POST', '/bottles/x/stock', { in_stock: false }],
    ['POST', '/bottles/x/photo'], ['DELETE', '/bottles/x/photo'],
    ['GET', '/parties'], ['POST', '/parties', { name: 'Gatecrash' }], ['GET', '/parties/x'], ['PATCH', '/parties/x', {}], ['POST', '/parties/x/live', { live: true }], ['DELETE', '/parties/x'],
    ['GET', '/shopping'], ['POST', '/shopping', { label: 'Champagne' }], ['POST', '/shopping/targets', { ids: ['x'], target: 1 }],
    ['POST', '/shopping/bought', { op: 'abcdefgh' }], ['DELETE', '/shopping/bought/x'], ['PATCH', '/shopping/x', {}], ['DELETE', '/shopping/x'],
    ['GET', '/options'], ['POST', '/options', { cocktail_id: '*', on: false }],
    ['GET', '/featured/schedule'], ['POST', '/featured', { slug: 'amelia', starts_on: '2099-01-01' }], ['PATCH', '/featured/x', {}], ['DELETE', '/featured/x'],
    ['GET', '/unlocks'], ['GET', '/unlocks/what-if?bottle=gin'], ['POST', '/unlocks/hidden', { source: 'books', key: 'suze', label: 'Suze', hidden: true }],
    ['GET', '/spotify'], ['POST', '/spotify/start'], ['POST', '/spotify/connect', { code: 'c', state: 's' }], ['DELETE', '/spotify'],
    ['GET', '/creator/review'], ['POST', '/creator/creations/x/review', { action: 'approve' }], ['GET', '/creator/spend'],
  ];
  /** The calls that did not end in one of these answers. */
  const wrongly = async (calls: Call[], as: Role | undefined, allowed: number[]) => {
    const answers = await Promise.all(calls.map(async ([method, path, body]) => {
      const r = await stack.api(path, { method, as, body });
      return allowed.includes(r.status) ? [] : [`${method} ${path}: ${r.status}`];
    }));
    return answers.flat();
  };

  await test.step('guests and friends are refused everything behind the bar, staff everything of the owner\'s', async () => {
    for (const role of ['customer', 'friend'] as const) expect(await wrongly([...STAFF, ...OWNER], role, [403]), role).toEqual([]);
    expect(await wrongly(OWNER, 'staff', [403]), 'staff').toEqual([]);
  });
  await test.step('without a login there is nothing at all', async () => {
    expect(await wrongly([...STAFF, ...OWNER], undefined, [401])).toEqual([]);
    expect((await stack.api('/tabs', { method: 'POST', body: { name: 'Nobody' } })).status).toBe(401);
  });
  await test.step('"what to bring" is for friends of the bar, not for every guest', async () => {
    const bring = await Promise.all((['customer', 'friend', 'staff', 'owner'] as const).map(as => stack.api('/unlocks/bring', { as })));
    expect(bring.map(r => r.status)).toEqual([403, 200, 200, 200]);
  });

  const TOKEN = { sub: 'owner', jti: 'forged', v: '1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 };
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const forge = (payload: Record<string, unknown>, key: string | null, alg = 'HS256') => {
    const text = `${part({ alg, typ: 'JWT' })}.${part(payload)}`;
    return `${text}.${key === null ? '' : createHmac('sha256', key).update(text).digest('base64url')}`;
  };
  await test.step('a login that this API did not sign, or that has run out, is no login', async () => {
    const [head, , signature] = (await stack.login('customer')).split('.');
    const forged: Record<string, string> = {
      'not signed at all': forge(TOKEN, null, 'none'),
      'a guest\'s login with "owner" written over it': `${head}.${part(TOKEN)}.${signature}`,
      'signed with another key': forge(TOKEN, 'some-other-key'),
      'run out a minute ago': forge({ ...TOKEN, exp: TOKEN.iat - 60 }, SIGNING_KEY),
      'without an end date': forge({ ...TOKEN, exp: undefined }, SIGNING_KEY),
      'a role that does not exist': forge({ ...TOKEN, sub: 'admin' }, SIGNING_KEY),
      'from before everyone was signed out': forge({ ...TOKEN, v: '0' }, SIGNING_KEY),
      'not a token': 'owner',
    };
    for (const [what, token] of Object.entries(forged)) {
      expect([(await stack.api('/tabs', { token })).status, (await stack.api('/me', { token })).body], what).toEqual([401, { role: null }]);
    }
    const real = forge(TOKEN, SIGNING_KEY);
    expect([(await stack.api('/tabs', { token: real })).status, (await stack.api('/me', { token: real })).body], 'signed properly, it works').toEqual([200, { role: 'owner' }]);
  });

  await test.step('after all that, nothing has changed', async () => {
    const queue = await stack.api('/queue?v=2', { as: 'staff' });
    expect(queue.body.bar).toMatchObject({ open: true, paused: false, eighty_six: [] });
    expect(queue.body.open).toHaveLength(1);
    expect(queue.body.open[0]).toMatchObject({ priority: false, items: [{ status: 'received', version: 1, made_name: null, messages: [] }] });
    const tabs = await stack.api('/tabs', { as: 'owner' });
    expect(tabs.body.tabs.map((t: { name: string; banned: boolean }) => [t.name, t.banned]).sort()).toEqual([['Alice', false], ['Bob', false]]);
    expect((await stack.api('/bottles', { as: 'owner' })).body.bottles).toEqual([]);
    expect((await stack.api('/parties', { as: 'owner' })).body.parties).toEqual([]);
  });
});

test('paused, sold out or closed: the phone says why, and the round is kept', async ({ stack, open }) => {
  await openBar(stack);
  const ivy = await newGuest(stack, 'Ivy');
  const [served] = await ivy.order('amelia');
  for (const [version, status] of ['making', 'ready', 'completed'].entries()) {
    expect((await stack.api(`/items/${served!.id}/status`, { method: 'POST', as: 'staff', body: { status, version: version + 1 } })).status).toBe(200);
  }

  const phone = await open('/menu/', { device: 'phone', as: 'customer' });
  await phone.evaluate(key => localStorage.setItem('streeters.tabKey.v1', key), ivy.key);
  await phone.reload();
  for (const name of ['Final Ward', 'Painkiller']) await phone.getByRole('button', { name: `Add a ${name} to your round` }).tap();
  await phone.locator('[data-open-cart]:visible').first().tap();
  const cart = phone.locator('#cart-drawer'), send = phone.locator('[data-cart-send]'), problem = phone.locator('[data-cart-error] p');
  await expect(cart.locator('.cart-item')).toHaveCount(2);

  await test.step('paused, with a message that has code in it', async () => {
    const paused = await stack.api('/bar/pause', { method: 'POST', as: 'staff', body: { paused: true, message: '<b>restocking</b> \u202E' } });
    expect(paused.body.pause_message, 'the invisible letter that turns text around is gone').toBe('<b>restocking</b>');
    await send.tap();
    await expect(problem).toHaveText('Orders are paused: <b>restocking</b>. Your round is saved - try again in a few minutes.');
    await expect(cart.locator('[data-cart-notice]')).toHaveText('Orders are paused. <b>restocking</b>');
    await expect(cart.locator('.cart-item')).toHaveCount(2);
    expect(tally([await ivy.send([custom()])]), 'a custom drink waits too').toEqual({ '409 paused': 1 });
  });

  await test.step('one drink of the round just ran out: nothing is sent until the guest says so', async () => {
    await stack.api('/bar/pause', { method: 'POST', as: 'staff', body: { paused: false } });
    await stack.api('/menu/86', { method: 'POST', as: 'staff', body: { slug: 'painkiller', out: true } });
    await send.tap();
    await expect(problem).toHaveText('Painkiller just ran out or came off the menu.');
    expect(await openDrinks(stack, ivy), 'not half a round either').toEqual([]);
    await cart.getByRole('button', { name: 'Remove it and send the rest' }).tap();
    await expect(cart.locator('.cart__sent-list li')).toHaveText(['Final Ward']);
    await cart.getByRole('button', { name: 'Keep browsing' }).tap();
    await expect(phone.getByRole('button', { name: 'Painkiller is out tonight' })).toBeDisabled();
  });

  await test.step('closing time with a drink still open: staff have to say what happens to it', async () => {
    const unsure = await stack.api('/bar/close', { method: 'POST', as: 'staff', body: {} });
    expect([unsure.status, unsure.body]).toEqual([409, { error: '1 drink is still open', code: 'open_items', count: 1 }]);
    await phone.goto('/orders/');
    await expect(phone.locator('.tab-item .status')).toHaveText('Received');
    const closed = await stack.api('/bar/close', { method: 'POST', as: 'staff', body: { open_items: 'cancel' } });
    expect(closed.body).toEqual({ open: false, affected: 1 });
    // My tab looks again every few seconds.
    await expect(phone.locator('.toast', { hasText: 'Final Ward' })).toHaveText('Your Final Ward was cancelled: Bar closed');
    await phone.getByRole('tab', { name: 'History' }).tap();
    await expect(phone.locator('.hist-item', { hasText: 'Final Ward' })).toContainText('Cancelled - Bar closed');
  });

  await test.step('after closing nobody can order, and the receipt only has what was enjoyed', async () => {
    await phone.goto('/menu/');
    await expect(phone.locator('[data-menu-banner]')).toContainText('Closed.');
    await expect(phone.locator('.card').first()).toBeVisible();
    await expect(phone.getByRole('button', { name: /to your round$/ })).toHaveCount(0);
    expect(tally([await ivy.send(['final-ward']), await ivy.send([custom()])])).toEqual({ '409 closed': 2 });
    const receipt = await stack.api('/tabs/me/receipt?night=all', { as: 'customer', tab: ivy.key });
    expect(receipt.body.lines.map((l: { name: string; qty: number }) => [l.name, l.qty])).toEqual([['Amelia', 1]]);
    expect(receipt.body.total).toBe(0);
    const sneaky = await stack.api(`/tabs/me/receipt?night=${encodeURIComponent("' OR 1=1--")}`, { as: 'customer', tab: ivy.key });
    expect([sneaky.status, sneaky.body]).toEqual([404, { error: 'Night not found', code: 'not_found' }]);
  });
});

test('the cocktail creator takes a few honest wishes a minute, and only the owner sees everybody\'s', async ({ stack }) => {
  // The burst below has to fall into one minute on the clock.
  await roomInThisMinute(10);
  stack.ba.setStock('Green Chartreuse', false);
  const zed = await newGuest(stack, 'Zed'), yan = await newGuest(stack, 'Yan');
  const WISH = 'a nice gin sour please';
  const ask = (who: { tab?: string; as?: Role; headers?: Record<string, string> }, body: unknown = { brief: WISH }) => stack.api('/creator/creations', { method: 'POST', ...who, body });
  const guest = (g: Guest) => ({ as: 'customer' as const, tab: g.key });

  await test.step('what it does not take never reaches the creator', async () => {
    const refused: [string, { tab?: string; as?: Role }, unknown, number, string][] = [
      ['no login', {}, { brief: WISH }, 401, 'login_required'],
      ['a guest without a tab', { as: 'customer' }, { brief: WISH }, 401, 'tab_required'],
      ['seven letters', guest(zed), { brief: 'gin!!!!' }, 400, 'brief_short'],
      ['fifty invisible letters', guest(zed), { brief: '\u200B'.repeat(50) }, 400, 'brief_short'],
      ['an essay', guest(zed), { brief: 'g'.repeat(401) }, 400, 'brief_long'],
      ['a guest who picks the paid model', guest(zed), { brief: WISH, provider: 'anthropic' }, 403, 'forbidden'],
      ['staff who pick the paid model', { as: 'staff' }, { brief: WISH, provider: 'anthropic' }, 403, 'forbidden'],
    ];
    for (const [what, who, body, status, code] of refused) {
      const r = await ask(who, body);
      expect([r.status, r.body.code], what).toEqual([status, code]);
    }
    expect(stack.creator.sent).toEqual([]);
  });

  const first = await ask(guest(zed), { brief: WISH, kind: 'evil', mode: 'god', requester: { role: 'owner' }, shelf: ['Liquid gold'] });
  await test.step('made-up settings are swapped for the normal ones', async () => {
    expect([first.status, first.body.kind, first.body.mode], first.text).toEqual([202, 'create', 'shelf']);
    expect(stack.creator.sent).toHaveLength(1);
    const sent = stack.creator.sent[0] as { requester: { id: string }; shelf: string[] };
    expect(sent).toEqual({
      brief: WISH, kind: 'create', mode: 'shelf', provider: 'default', shelf: expect.any(Array),
      requester: { id: expect.stringMatching(/^tab:/), name: 'Zed', role: 'guest' },
    });
    expect(sent.shelf, 'the shelf is the bar\'s own, without what is out').toEqual(stack.ba.ingredients.filter(i => i.in_bar_shelf).map(i => i.name).sort());
    expect(sent.shelf).not.toContain('Green Chartreuse');
  });

  await test.step('four wishes a minute each: one eager guest does not use up everybody else\'s', async () => {
    const more = [];
    for (let i = 0; i < 6; i++) more.push(await ask(guest(zed), { brief: `spam brief number ${i}` }));
    expect(more.map(m => m.status), 'the refused ones above did not count').toEqual([202, 202, 202, 429, 429, 429]);
    expect((await ask(guest(yan))).status).toBe(202);
  });

  await test.step('new guests share eight every ten minutes, however many tabs they open', async () => {
    const tabs = [await newGuest(stack, 'T1'), await newGuest(stack, 'T2'), await newGuest(stack, 'T3'), await newGuest(stack, 'T4')];
    const flood = await Promise.all(tabs.flatMap(t => Array.from({ length: 4 }, () => ask(guest(t)))));
    // Zed and Yan had five of the eight. They also used five of the twenty tries a minute that one address gets.
    expect(tally(flood)).toEqual({ '202': 3, '429 new_guest_limit': 12, '429 rate_limited': 1 });
    expect((await ask({ as: 'owner' })).status, 'the owner has no limit').toBe(202);
    expect(stack.creator.sent).toHaveLength(9);
  });

  await test.step('a guest the bar has made a drink for has their own', async () => {
    await openBar(stack);
    const regular = await newGuest(stack, 'Regular');
    const [drink] = await regular.order('painkiller');
    // From another address, because this one has had its twenty tries a minute.
    expect(tally([await ask({ ...guest(regular), headers: ELSEWHERE })]), 'before the drink').toEqual({ '429 new_guest_limit': 1 });
    await serve(stack, drink!);
    expect(tally([await ask(guest(regular))]), 'after it, also from the busy address').toEqual({ '202': 1 });
  });

  await test.step('ten minutes later there is room for new guests again', async () => {
    await stack.sql('UPDATE creator_uses SET at = at - ?', 11 * 60_000);
    expect(tally([await ask({ ...guest(await newGuest(stack, 'Late')), headers: ELSEWHERE })])).toEqual({ '202': 1 });
  });

  await test.step('a wish is only for the guest who made it, and only the owner puts one up for everyone', async () => {
    const one = `/creator/creations/${first.body.id}`;
    const looks = [await stack.api(one, guest(zed)), await stack.api(one, guest(yan)), await stack.api(one, { as: 'staff' }), await stack.api(one, { as: 'owner' })];
    expect(looks.map(l => l.status)).toEqual([200, 404, 404, 200]);
    expect(looks[0]!.body).toMatchObject({ id: first.body.id, brief: WISH });
    const mine = await stack.api('/creator/creations', guest(yan));
    expect(mine.body.items.map((i: { brief: string }) => i.brief)).toEqual([WISH]);

    const approve = (as: Role, tab?: string) => stack.api(`${one}/review`, { method: 'POST', as, tab, body: { action: 'approve' } });
    for (const as of ['customer', 'friend', 'staff'] as const) {
      expect([(await approve(as, zed.key)).status, (await stack.api('/creator/review', { as })).status, (await stack.api('/creator/spend', { as })).status], as).toEqual([403, 403, 403]);
    }
    expect(stack.creator.creations.get(first.body.id)!.review_status).toBe('pending');
    expect((await stack.api('/creator/review', { as: 'owner' })).body.items).toHaveLength(stack.creator.sent.length);
    const gallery = async () => (await stack.api('/creator/gallery')).body.items.map((i: { id: string }) => i.id);
    expect(await gallery()).toEqual([]);
    expect((await approve('owner')).status).toBe(200);
    expect(stack.creator.creations.get(first.body.id)!.review_status).toBe('approved');
    await expect.poll(gallery, 'up for everyone, signed in or not').toEqual([first.body.id]);
  });
});
