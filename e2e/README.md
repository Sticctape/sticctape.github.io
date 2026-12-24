# End-to-end tests

These tests open the site in a real browser and use it the way a guest, a bartender and the owner do. They run on every
pull request, here and in the API repository (InventoryAPI).

Each test starts its own private copy of everything:

- the real site Worker with the built pages, and the real `streeter-api` Worker with an empty database, on one local
  address (in production the API is also `/api/v2` on the site's own address);
- stand-ins for the services behind them: Bar Assistant, the cocktail creator, ntfy and Spotify (`support/fakes/`).

Nothing leaves the machine. Both Workers run behind a small entry file that refuses every outside address, the browser
can only find this machine, and a test fails if any of them tries. The passwords and tokens in here work nowhere else, and a
`.dev.vars` or `.env` in either repository is not read.

## Run them

You need Node.js 22 (22.23.4 or newer).

1. Clone both repositories next to each other:

   ```bash
   git clone https://github.com/Sticctape/sticctape.github.io.git
   git clone https://github.com/Sticctape/InventoryAPI.git
   ```

2. Install the API's packages: `cd InventoryAPI`, then `npm ci`.
3. Install the site's packages: `cd ../sticctape.github.io`, then `npm ci`.
4. Install the test browser (once): `npx playwright install chromium`.
5. Run everything: `npm run e2e`.

Useful variations:

| Command | What it does |
| --- | --- |
| `npm run e2e -- party-night` | only the files with that in their name |
| `npm run e2e -- -g "undo"` | only the tests with that in their title |
| `npm run e2e -- --headed` | watch it happen |
| `npm run e2e -- --ui` | step through a test |

| Setting (environment variable) | What it does |
| --- | --- |
| `STREETER_API_DIR` | where the API's code is, if it is not next to this repository |
| `E2E_SKIP_BUILD=1` | use the site already built in `dist-e2e` (faster, but it misses page changes) |
| `E2E_WORKERS` | how many tests run side by side (default 2) |
| `E2E_CHROMIUM` | path of a Chromium to use instead of Playwright's own |

A failed test leaves a screenshot and what both Workers printed (`worker-logs.txt`) in `test-results/`. On GitHub, open
the failed check and download `e2e-report-1` or `e2e-report-2` at the bottom of the summary page.

## On pull requests

The check gets the other repository's code from its `main`. If the other repository has an open pull request from a
branch with the same name, the two are tested together, so use one branch name for a change to both. The check's summary
says which version it used.

The check on the first of the two does not run again by itself when you open or update the second one: re-run it from the
Actions tab.

If both sides of such a change are needed for the tests to pass, the first one merged turns `main` red until the second
one is in.

## Write one

Put a file named `<story>.spec.ts` in this folder and start from `party-night.spec.ts`.

```ts
import { newGuest, openBar } from './support/bar.ts';
import { expect, test } from './support/test.ts';

test('a guest sees their drink is ready', async ({ stack, open }) => {
  await openBar(stack);
  const guest = await newGuest(stack, 'Mike');
  const [drink] = await guest.order('final-ward');
  const ipad = await open('/queue/', { as: 'staff', device: 'tablet' });
  // ...
});
```

- `open(path, { as, device })` opens a page as a new visitor on a phone, tablet or desktop. A script error, a console
  error or a request to an outside address on any page fails the test.
- `stack.api(path, { as, method, body })` calls the API as the owner, staff, a friend or a customer.
- `stack.ba`, `stack.creator`, `stack.ntfy` and `stack.spotify` are the stand-ins. Change them to set the scene
  (`stack.ba.setStock('Campari', false)`, `stack.ba.down = true`) and read what they were sent.
- `stack.cron()` runs the five-minute job now, and `stack.sql()` reads or changes the database for states that would
  take hours to reach.
- Drinks come from `mock/cocktails.json`. The API keeps Bar Assistant's cocktails and menu for two minutes and the stock
  for one to ten, depending on the page, so change those before the first page load.
- The browser is in the bar's time zone (Detroit).
- This repository is public: made-up names only, no home addresses, no real passwords or topic names.

## Known bugs

A test marked `test.fail()` describes a bug that is not fixed yet: the check stays green while the bug is there, and turns
red once it is gone. When you fix one, remove that mark (`grep -rn "test.fail" e2e` lists them).

Put the mark directly before the check that shows the bug, after the setup. At the top of the test it would also hide a
page that doesn't load.

## What these tests can't tell you

The phone and the iPad are Chromium with the right screen size and touch, not Safari. Check these by hand on the real
devices:

- the look and feel in Safari, the keyboard covering a field, and adding the site to the home screen;
- printing from Safari;
- notifications arriving on a real phone (ntfy and web push) and the queue's sound;
- the iPad's screen staying on, and the queue catching up after the iPad slept or lost Wi-Fi;
- scanning the QR cards;
- the real Bar Assistant, Spotify and creator, and everything Cloudflare adds in front (caching, the login page).
