# streeter.cc

The public site for **Streeters**, a home cocktail bar. Built with [Astro](https://astro.build) as a static
site, plus one small Worker for link previews. Every drink, tonight's menu and the open / closed status come live from the `streeter-api` Worker
(`https://streeter.cc/api/v2`), which reads Bar Assistant. Nothing about drinks is hard-coded here.

## Documentation

- [CHANGELOG.md](CHANGELOG.md): what changed on the site and when it went live, newest first.
- [Release notes, December 2026](docs/release-notes/december-2026.md): the whole release in plain words.
- [Host guide](docs/host-guide/README.md): how to run a party with the site, step by step.

## Pages

| Page | What it does |
| --- | --- |
| `/` | Hero, live open / closed status, the drink of the week when one is running, tonight's menu preview (follows a menu being switched on or off), how ordering works, About |
| `/menu/` | Tonight's menu by category, with Add to round buttons for signed-in guests while the bar is open. `?m=<menu>` opens one seasonal or party menu |
| `/cocktails/` | The library: search, ingredient filter, in-stock toggle, sort, pages. Without a sign-in: four drinks that change every day, no search or filters, and a prompt to sign in. The API sends no more than those four |
| `/cocktail/?s=<slug>` | One cocktail. Public sees ingredient names; friends, staff and owner see the full spec and a "Make a batch" calculator |
| `/shelf/` | The bottles that are in stock, with photos, grouped by spirit, the ones without alcohol too. Any signed-in person, the guest password is enough; no prices, levels or notes. The link to it only shows once signed in |
| `/find/` | Describe a mood, get one to three recipes straight from the bar books, with book and page. Signed-in people; party guests need a tab, and share their tries until the bar has served them |
| `/create/` | Describe a drink and the creator builds a new one on a book recipe. Signed-in people; same rule for party guests as `/find/` |
| `/creations/` | Created drinks the owner approved. Public sees ingredient names; friends, staff and owner see the full spec |
| `/orders/` | My tab: drinks on the way, every night before, tab settings. Updates every 5 s while a drink is on the way (30 s otherwise), alerts when a drink is Ready |
| `/tab/receipt/` | A joke receipt for one night or the whole tab, to print or share. Nothing to pay |
| `/queue/` | Bar queue for staff and owner, made for a phone or tablet at the bar |
| `/parties/` | "Menus", owner only: build seasonal and party menus, pick a look, switch between them, get their QR codes (linked from the owner menu) |
| `/featured/` | Owner only: queue the drink of the week by start date, with a line or two about each (linked from the owner menu). Each runs seven days or until the next one starts |
| `/options/` | Owner only: which drinks on tonight's menu guests may change (less sweet, stronger or lighter, another spirit), with one switch for all of them, and which bottles they may swap in (linked from the owner menu) |
| `/now-playing/` | Owner only: connect Spotify so the menu and the bar queue show signed-in people the current song while the bar is open. Signed out, nothing you can see on the site mentions it. Spotify needs a new approval every 180 days (linked from the owner menu) |
| `/print/` | Bar staff: printable menu card, table tent and QR cards for tonight's menu or any other, plus a prep sheet for the owner. `?m=<menu>` picks the menu, `&sheet=` (`menu`, `fold`, `qr` or `prep`) the sheet |
| `/stock/` | Bar staff and owner: everything Bar Assistant knows, with a switch each to mark it in or out. The owner adds new ingredients here, which creates them in Bar Assistant, and decides what the shelf page shows |
| `/bottles/` | Owner only: every bottle we keep a record of, how full it is, its photo and its Bar Assistant ingredient (linked from the owner menu) |
| `/shopping/` | Owner only: what to buy, by store section. Bottles below what you want on hand land on it by themselves; Got it puts them on the shelf |
| `/next-bottle/` | Owner: which bottle (or pair, or next three) adds the most cocktails, from our recipes or the bar books, plus a "what if" box. Friends and staff get a "What to bring" list of up to five bottles. Guests get nothing |
| `/review/` | Owner only: approve, edit or reject created drinks before they reach the gallery (linked from the owner menu) |
| `/stats/` | Owner only: nightly stats, CSV export, deleting past nights, and tab management (linked from the owner menu) |
| `/stats/receipt/?night=<id>` | Owner only: every drink of a night on one receipt, with the guests and what it cost to pour, to print or share (linked from each night) |

Any other address gets the 404 page, "Not on the menu".

Copy you may want to change (About, hero text, sign-in hint) lives in one file: **`src/content/site.ts`**.

## Run it locally with the mock API

The real API is not needed: `mock/server.mjs` is a small stand-in with the same endpoints and about 20 real
Streeters recipes. Passwords: owner `own`, staff `stf`, friend `frd`, party guest `cus`.

1. Install Node.js 22.23.4 or newer from https://nodejs.org (the LTS installer is fine).
2. Open a terminal in this folder and run `npm install`.
3. Run `npm run dev:mock`. This starts the mock API on port 8787 and the site on http://localhost:4321.
4. Open http://localhost:4321 and sign in with one of the passwords above.

To test the built site exactly as it will be served:

1. `npm run build:mock` (builds with the API at `/api/v2`, same origin). On Windows that script stops with an error, because
   it sets the address the macOS and Linux way. In PowerShell run `$env:PUBLIC_API_BASE='/api/v2'; npm run build` instead, and
   close that window afterwards so the setting doesn't end up in a real build.
2. `npm run preview:mock` and open http://localhost:8787.

Mock controls for testing: `curl -X POST localhost:8787/__mock -d '{"down":true}'` makes the API fail,
`{"open":false}` closes the bar, `{"reset":true}` restores the seed data. In Windows PowerShell the same call is
`Invoke-RestMethod -Method Post http://localhost:8787/__mock -Body '{"down":true}'`.

To start with the bar closed or the queue empty, start the mock itself with `--closed` or `--empty-queue`, e.g.
`node mock/server.mjs --static dist --closed` for the built site. `npm run dev:mock` doesn't pass them on.

## Build and check

1. `npm run check` (types and Astro diagnostics, should report 0 errors).
2. `npm run build` (output in `dist/`). The API base defaults to `https://streeter.cc/api/v2`; set
   `PUBLIC_API_BASE` to point somewhere else, e.g. `PUBLIC_API_BASE=https://staging.example/api/v2 npm run build` (macOS,
   Linux) or `$env:PUBLIC_API_BASE='https://staging.example/api/v2'; npm run build` (Windows PowerShell).
3. `npm test` (tests in `test/`, run in Node by Vitest; put new ones there as `<name>.test.ts`). The link preview test
   runs the Worker on the built site, so it is skipped until you have built once.

4. `npm run e2e` (a real browser on this site and the real API together, with stand-ins for Bar Assistant, ntfy,
   Spotify and the creator). It needs the InventoryAPI repository next to this one; see `e2e/README.md`.

GitHub runs all of them on every pull request (`.github/workflows/ci.yml` and `e2e.yml`).

## Deploy (Cloudflare Workers static assets)

The site deploys as the Worker `streeters-site` (see `wrangler.toml`). The API is its own Worker on the more specific
route `streeter.cc/api/v2/*`, so both live on one domain.

1. Make sure the `streeter-api` Worker is deployed and its smoke test passes (see its own README). The version that puts the
   shelf behind sign-in is the exception: this site first, then the API, then its smoke test.
2. `npx wrangler login` (opens a browser to sign in to Cloudflare, one time only).
3. `npm install`, then `npm run deploy` (builds, then uploads `dist/` and the small Worker). The `routes` block in
   `wrangler.toml` puts it live on `streeter.cc` right away. The domain moved here from GitHub Pages on 2026-12-19.
4. Check home, menu, library, a cocktail, sign in, the queue. `npm run smoke` checks the live link previews. It only reads.
5. Rollback: `npx wrangler rollback` goes back to an earlier version of this Worker. To a version from before the kiosk PIN, put
   the kitchen panel back to 0.9.0 first: 0.9.1 can't open the queue on such a site. If the API has to go back too, do the site
   first and then the API: a version from before seasonal menus does not know them. That older site can't print a menu that has
   the spring, summer or fall look, so give such a menu another look first. Taking the route out no longer brings
   the old site back: `main` holds the new one, and GitHub Pages only serves the `pages-redirect` branch, a page that
   sends people to streeter.cc. Nobody has tried a rollback of this Worker for real.

`public/_headers` adds security headers and long caching for hashed files; `public/_redirects` sends the old
`*.html` URLs to their new homes. `public/CNAME` is left over from GitHub Pages.

## Link previews

A link to a drink shows its own name and photo in iMessage, Discord and the like. Chat apps don't run scripts, so
`worker/index.ts` fills in the preview tags on `/cocktail/?s=<slug>` before the page is sent. `/cocktail/` is the only
address that runs the Worker (`run_worker_first` in `wrangler.toml`); the rest of the site is still plain files.

- **What it says** comes from `src/lib/share-preview.ts`: name, description or ingredient names, and the photo. Never add
  amounts, method or garnish there, because chat apps keep their own copy.
- **It asks streeter-api** through the `API` service binding, without a login, and remembers the answer for 10 minutes
  (5 for a drink it doesn't know, 1 when the lookup failed).
- **If anything goes wrong** (unknown drink, API down, no answer in 2 seconds) the page is served exactly as it was built,
  with the generic picture. A slow answer still gets up to 10 seconds to arrive, so the next request has it.
- **Chat apps remember previews** too. To see a change right away, add something to the address, like `&v=2`.
- **To switch it off,** delete `run_worker_first` and deploy.

## Seasonal and party menus

Build them on `/parties/` (owner), which is called "Menus". The address is from when it only had parties; it stays, because
bookmarks point at it. A menu has a name, look, sections and drinks from the library with an optional one-line blurb each.

- **A season** stays on until another season is switched on. **A party** goes on top of it and has a date. One of each can be
  on. Tonight's menu is the party, else the season, else Bar Assistant's menu. In code: `on` means switched on, `live` means
  it is tonight's menu, so a season under a party is `on` but not `live`.
- **A party with a date ends by itself**, the morning after its last day (`ends_itself`). streeter-api does that. Everything
  else is switched by hand.
- **Guests can't see a menu** before it is on, unless "Let guests preview it before it is on" is switched on.
- **QR code** on each menu points at `/menu/?m=<menu>&signin#g=<code>`, which signs a guest in (see "QR codes that sign guests in").
  It is drawn in the browser (`src/lib/qr.ts`).
- **A code that can't be printed again** opens tonight's menu instead of its own: `KEEPSAKES` in `src/lib/party.ts`. The one
  there now is `new-years-party`, on the handmade wooden menu from New Year's Eve 2026. Never take it out. Without `signin`
  in the address, which is what **Preview** opens, the menu still shows itself.
- **Looks** are `theme-*` classes in `src/styles/party.css`. To add one: a class there (and its name in the `html:is(...)`
  list below the looks), its id in `PartyTheme` in `src/lib/types.ts`, an entry in `THEMES` in `src/lib/party.ts`, its paper
  version (see "Print pack"), and its id in `THEMES` in streeter-api's `src/parties.ts`. `npm run check` reports errors
  until the type and the line art are both in.

## QR codes that sign guests in

Whoever scans a card is signed in as a guest, no typing. The link carries a code from streeter-api (`src/lib/guest-link.ts`),
never the guest password, and the code can only make somebody a guest. How it is made is in
[InventoryAPI's README](https://github.com/Sticctape/InventoryAPI#guest-sign-in-code).

- **On the phone** `takeGuestCode()` reads it when a page loads and takes it out of the address bar, so it doesn't end up in
  bookmarks, shared links or screenshots. The tab keeps it in `sessionStorage` until it worked or was refused, so on bad Wi-Fi a
  reload tries it again. `src/scripts/app.ts` signs in with it. Someone who is already signed in stays who they are, and
  a kiosk tablet ignores it.
- **If the code is refused** (switched off, or an old card) the sign-in box opens and says so. The password works as before.
- **The print page and the QR box on `/parties/`** ask for the code each time. If it can't be read, they draw the link without
  one and say so: guests who scan that type the password.
- **Switch off** and **Make a new code** are on the print page, owner only.
- **The wooden menu** (`KEEPSAKES`, see "Seasonal and party menus") has a code that outlives a new code and a new guest password,
  with a switch of its own on the print page (`keepsake`). It is only there when streeter-api keeps such a code.
- **`/menu/?signin` without a code** still works, for cards from before. It opens the password box. Never put a password in a URL.
- Don't put a real code in a test, a screenshot or an issue. The mock API's is `0123456789abcdef01234567`.

## Print pack

`/print/` lays each sheet out at its real size (letter, portrait) and scales it down for the preview, so the preview is the
page that prints. No API of its own: it reads `/menu` or `/parties/<slug>/menu`.

- **Size of the type** is measured (`fitList` in `src/scripts/print.ts`): the biggest that fits, in up to two columns
  (three on the table tent). A menu card or prep sheet that would need unreadable type goes onto more pages (up to four for
  the card, three for the prep sheet) and the page says so. The table tent stays on one page: it leaves off the descriptions,
  then the ingredients, and past that it tells you to use the menu card.
- **Guest cards** are built from `menuParts` (`src/lib/print-text.ts`), which only keeps names, ingredient names and a short
  description (the menu's blurb, else the start of Bar Assistant's). So anything typed in a description can end up on
  paper. The owner's copy of a menu has amounts in it, so never render a guest card from the menu itself.
- **The guest password** is optional while the codes sign guests in. It is typed in on the page and lives in a variable. Don't
  store it, send it or put it in a URL.
- **Notes above Print** come from each sheet's draw function. The tent and the QR cards share `codeNotes()`, which tells the
  owner when the picked menu is still hidden and the code opens nothing yet.
- **Looks on paper** are the `pk-<theme>` classes in `src/styles/print.css` and the line art in `src/lib/print-art.ts`. A
  new look needs an entry in both. Art is SVG because printers drop CSS backgrounds.
- **Prep math** is in `src/lib/prep.ts`, on top of `planBatch`: ounces are added across drinks before rounding to bottles.
- Everything sits in the top 10.6 inches of the page, so a browser that adds its own margins still prints one page.

## Bottles and the shelf

What is in stock is kept on `/stock/` (`src/scripts/stock.ts`, `src/lib/stock.ts`), and Bar Assistant has every change at once. Taps are
sent one after another, because Bar Assistant loses one of two changes at the same moment. The key for it sits on the API's server
and never reaches the browser.

How full things are is on `/bottles/` (owner). Tap Empty, ¼, ½, ¾ or Full on a bottle; **Needs a look** shows the ones that are
not counted, not linked, or disagree with Bar Assistant. Finishing the last bottle of something marks it out in Bar Assistant, and a
new one marks it in. Only the countdown asks first, because it is a guess. **Recount** lists the bottles drinks came out of since you last
checked, plus linked ones never counted, and the bar queue says which bottles are on their last pour. `/shelf/` leaves out
finished bottles and any with "Show it on the shelf page" off. Photos are shrunk to 1000 px in the browser before
they are sent, and sit on a warm light with `mix-blend-mode: multiply`, so a white background disappears.

## Shopping list

`/shopping/` (owner) is made for a phone at the store. Set **What to keep on hand** at the bottom (or on a bottle's own page) and a
bottle goes on the list when it drops below that; the open one counts until it is down to a quarter. **Got it** adds it to the
shelf and clears the line, and **Undo** takes that back while it is listed under **Just bought** (a day). A spirit, liqueur,
wine or bitters we had no record of becomes a new bottle, hidden from `/shelf/` until "Show it on the shelf page" is
switched on. Best next bottle has an Add button on every suggestion.

A tap sends an id that is reused when it has to be sent again (`taps` in `src/scripts/shopping.ts`), so bad store wifi can't buy
a bottle twice. If the answer got lost but the tap did arrive, the list catches up and says so. Adding by hand has a **Section**
picker; "Pick for me" sorts by name, and a brand alone ("Cointreau") ends up under Mixers, without a bottle record. Section names
are `SECTIONS` in `src/lib/shopping.ts`; the ids are in streeter-api's `src/shopping.ts`.

## Kiosk

A spare tablet guests order on without a phone. Sign in on it with the staff password, open `/kiosk/` (also under **Bar** on the
queue screen) and tap **Start the kiosk**. Guests add drinks, type a name and send; the bar calls the name. The queue marks those
rounds **Kiosk: call the name**.

- **The tablet is signed out.** It trades the staff login for a kiosk key (`src/lib/kiosk-api.ts`) that can send rounds and nothing
  else, for 18 hours. The menu is fetched without a login, so amounts never reach the tablet.
- **The queue is behind a PIN** (**Staff**, top right). With 4 digits chosen at the start, or the first time staff open the queue,
  `/queue/` asks for them on this tablet (`src/lib/kiosk-gate.ts`), and the kiosk stays on until it is switched off. That login is
  kept in the page's memory only (`keepSessionInPage` in `src/lib/session.ts`). It ends with **Lock**, a reload, any other page, or
  15 minutes without a touch. Never put it in `localStorage`: guests get the tablet back.
- **Switch it off** from any queue screen: **Bar**, **Kiosk tablets**. Without a PIN, **Staff** on the tablet does it too, with the
  staff password. Until then every page on the tablet but the queue leads back to the kiosk (`stayOnKiosk` in `src/scripts/app.ts`).
- **In a frame** (the kitchen panel, see `public/_headers`) both pages tell the page around them which one is up:
  `postMessage({ streeters: 'kiosk' })` or `'queue'`. The panel opens `/queue/?kiosk`, which leads to `/kiosk/` as long as the
  browser isn't a kiosk.
- **Changing pages:** the queue locks first and leaves when the site answers (`toKiosk`). Never `location.replace` straight away on
  a tablet: without a line it ends on the browser's error page, and in the panel's frame it stays there.
- **Nothing is kept.** An order lives in memory in `src/scripts/kiosk.ts` and is gone when it is sent, started over, or left alone
  for a minute (`IDLE_CLEAR_MS` in `src/lib/kiosk-order.ts`). Don't put any of it in `localStorage`.
- **A send without an answer** is tried again with the same `Idempotency-Key`, and the order can't be changed until the bar
  answers, so it can't arrive twice.
- **On the tablet:** auto-lock Never, a charger, and Guided Access on an iPad. Don't let it save the staff password.

## How it fits together

- `src/lib/api.ts`: every API call goes through it (only the stats CSV download in `src/lib/pos-api.ts` doesn't). Handles
  network errors, 401 (signs out and asks to sign in again), 429 (rate limited) and server errors with friendly messages.
  A call gives up after 15 seconds. Photos, a new party, a new bottle and starting Create or Find get 60, Best next bottle 45, stock
  and bottle changes 30, and signing in with a scanned card 8, twice.
- `src/lib/session.ts`: the token and role in `localStorage`. `src/lib/signout.ts`: every Sign out button. It asks about the tab
  on this phone, and `guardForm()` keeps an owner page's unsaved form when the login runs out.
- `src/lib/cart.ts` and `src/lib/cart-ui.ts`: the guest's round and its drawer. `src/lib/tab.ts`: My tab's data, polling
  and Ready alerts. `src/lib/pos-api.ts`: the calls behind both.
- `src/lib/push.ts` and `public/sw.js`: Web Push alerts to the guest's phone. The service worker does not cache anything.
- `src/lib/queue-feed.ts`: the bar queue's data source. A live WebSocket (`/api/v2/queue/ws`) with a 30 s poll as a
  safety net. While the socket is down it polls `/queue` every 5 s and keeps trying to reconnect. `src/lib/queue-model.ts` has
  the rules without the DOM, such as holding a ticket's buttons for a moment after another device changed it.
- `src/lib/batch.ts`: batch math (scaling, water, bottle and fruit counts, warnings). No DOM and no API calls, so
  other pages can import `planBatch()`. It works from ingredient names, so add a word to its lists if something is
  sorted wrong. `src/lib/batch-ui.ts` draws it on the cocktail page.
- Tests: `test/` has the unit tests (Vitest, no browser). The end-to-end tests live in `e2e/`: Playwright drives this site against
  the real API from the InventoryAPI repository, with Bar Assistant, ntfy, Spotify and the creator faked.
- Security: API data only reaches the page through `textContent` (never `innerHTML`); every page ships a strict
  Content Security Policy with no inline scripts (`security.csp` in `astro.config.mjs`).

## Fonts and images

- Headings use GinAndTonic (`public/fonts/`). The bundled file is the **personal use** build: its digits are a
  licence stamp, so digits are excluded with `unicode-range` and fall back to a serif. Buy the commercial licence
  (Mans Greback) if the site ever becomes commercial, and drop in the full font to get its numbers back.
- The heading font has a set of fancy letters (`ss01`) whose L reads like a pound sign. It is off everywhere except for the bar's
  name on the receipt (`.receipt__brand`). Leave it that way: "London Fog" was hard to read with it.
- Body text is Inter (self-hosted from `@fontsource-variable/inter`).
- `mock/photos/` holds the old glass illustrations, recoloured for the dark theme (mock only; real photos come from
  Bar Assistant through the API); the mock serves them as
  cocktail photos at `/api/v2/photos/<slug>/<id>-<version>` (and `/thumb`), like the real API, and `glass-placeholder.webp`
  is the fallback when Bar Assistant has no photo. Cards use `thumb`, the detail page uses `image`
  (`thumb` on screens under 900 px), and the `placeholder` ThumbHash shows blurred until the photo loads.
