# streeter.cc

The public site for **Streeters**, a home cocktail bar. Built with [Astro](https://astro.build) as a static
site, plus one small Worker for link previews. Every drink, tonight's menu and the open / closed status come live from the `streeter-api` Worker
(`https://streeter.cc/api/v2`), which reads Bar Assistant. Nothing about drinks is hard-coded here.

| Page | What it does |
| --- | --- |
| `/` | Hero, live open / closed status, the drink of the week when one is running, tonight's menu preview, how ordering works, About |
| `/menu/` | Tonight's menu by category, with Order buttons for signed-in guests while the bar is open. `?m=<party>` opens one party's menu |
| `/cocktails/` | The full library: search, ingredient filter, in-stock toggle, sort, pages |
| `/cocktail/?s=<slug>` | One cocktail. Public sees ingredient names; friends, staff and owner see the full spec and a "Make a batch" calculator |
| `/shelf/` | The bottles behind the bar, with photos, grouped by spirit. Public; no prices, levels or notes |
| `/orders/` | My orders (also a drawer on every page), updates every 10 s, alerts when a drink is Ready |
| `/queue/` | Bar queue for staff and owner, made for a phone or tablet at the bar |
| `/parties/` | Owner only: build party menus, pick a look, switch one on, get its QR code (linked from the owner menu) |
| `/featured/` | Owner only: queue the drink of the week by start date, with a line or two about each (linked from the owner menu). Each runs seven days or until the next one starts |
| `/options/` | Owner only: which drinks on tonight's menu guests may change (less sweet, stronger or lighter, another spirit), with one switch for all of them, and which bottles they may swap in (linked from the owner menu) |
| `/now-playing/` | Owner only: connect Spotify so the menu and the bar queue show signed-in people the current song while the bar is open. Signed out, nothing on the site mentions it. Spotify needs a new approval every 180 days (linked from the owner menu) |
| `/print/` | Bar staff: printable menu card, table tent and QR cards for a party or tonight's menu, plus a prep sheet for the owner. `?m=<party>` picks the party |
| `/bottles/` | Owner only: every bottle, how full it is, its photo and its Bar Assistant ingredient (linked from the owner menu) |
| `/shopping/` | Owner only: what to buy, by store section. Bottles below what you want on hand land on it by themselves; Got it puts them on the shelf |
| `/next-bottle/` | Owner: which bottle (or pair, or next three) adds the most cocktails, from our recipes or the bar books, plus a "what if" box. Friends and staff get a five-bottle "What to bring" list. Guests get nothing |
| `/stats/` | Owner only: nightly stats, CSV export and tab management (linked from the owner menu) |

Copy you may want to change (About, hero text, sign-in hint) lives in one file: **`src/content/site.ts`**.

## Run it locally with the mock API

The real API is not needed: `mock/server.mjs` is a small stand-in with the same endpoints and about 20 real
Streeters recipes. Passwords: owner `own`, staff `stf`, friend `frd`, party guest `cus`.

1. Install Node.js 22.23 or newer from https://nodejs.org (the LTS installer is fine).
2. Open a terminal in this folder and run `npm install`.
3. Run `npm run dev:mock`. This starts the mock API on port 8787 and the site on http://localhost:4321.
4. Open http://localhost:4321 and sign in with one of the passwords above.

To test the built site exactly as it will be served:

1. `npm run build:mock` (builds with the API at `/api/v2`, same origin).
2. `npm run preview:mock` and open http://localhost:8787.

Mock controls for testing: `curl -X POST localhost:8787/__mock -d '{"down":true}'` makes the API fail,
`{"open":false}` closes the bar, `{"reset":true}` restores the seed data. Start options: `--closed`, `--empty-queue`.

## Build and check

1. `npm run check` (types and Astro diagnostics, should report 0 errors).
2. `npm run build` (output in `dist/`). The API base defaults to `https://streeter.cc/api/v2`; set
   `PUBLIC_API_BASE` to point somewhere else, e.g. `PUBLIC_API_BASE=https://staging.example/api/v2 npm run build`.
3. `npm test` (tests in `test/`, run in Node by Vitest; put new ones there as `<name>.test.ts`). The link preview test
   runs the Worker on the built site, so it is skipped until you have built once.

GitHub runs all three on every pull request (`.github/workflows/ci.yml`).

## Deploy (Cloudflare Workers static assets)

The site deploys as the Worker `streeters-site` (see `wrangler.toml`). The API is its own Worker on the more specific
route `streeter.cc/api/v2/*`, so both live on one domain.

1. Make sure the `streeter-api` Worker is deployed and its smoke test passes (see its own README).
2. `npx wrangler login` (opens a browser to sign in to Cloudflare, one time only).
3. `npm install`, then `npm run deploy` (builds, then uploads `dist/`). Wrangler prints a `*.workers.dev` URL. Until
   the domain moves, that copy talks to the API at `https://streeter.cc/api/v2`, so add the workers.dev origin to
   the API's `ALLOWED_ORIGINS` to sign in or order there. Check home, menu, library, a cocktail, sign in, the queue.
4. Cutover: uncomment the `routes` block in `wrangler.toml` and run `npm run deploy` again. Requests to
   `streeter.cc/*` now go to this Worker, while the more specific `streeter.cc/api/*` (streeter-pos) and
   `streeter.cc/api/v2/*` (streeter-api) routes keep winning for the API. No DNS record changes: the existing
   proxied records stay, and GitHub Pages simply stops being reached.
5. Rollback: comment the route back out and `npm run deploy` (GitHub Pages serves again, as long as `main` still has
   the old site), or `npx wrangler rollback` to go back to an earlier version of this Worker.
6. Once it has been stable for a while, turn off GitHub Pages in the repo settings.
7. `npm run smoke` checks the live link previews. It only reads.

`public/_headers` adds security headers and long caching for hashed files; `public/_redirects` sends the old
`*.html` URLs to their new homes. `public/CNAME` keeps GitHub Pages working until the cutover.

## Link previews

A link to a drink shows its own name and photo in iMessage, Discord and the like. Chat apps don't run scripts, so
`worker/index.ts` fills in the preview tags on `/cocktail/?s=<slug>` before the page is sent. It is the only address
that runs the Worker (`run_worker_first` in `wrangler.toml`); the rest of the site is still plain files.

- **What it says** comes from `src/lib/share-preview.ts`: name, description or ingredient names, and the photo. Never add
  amounts, method or garnish there, because chat apps keep their own copy.
- **It asks streeter-api** through the `API` service binding, without a login, and remembers the answer for 10 minutes.
- **If anything goes wrong** (unknown drink, API down, no answer in 2 seconds) the page is served exactly as it was built,
  with the generic picture.
- **Chat apps remember previews** too. To see a change right away, add something to the address, like `&v=2`.
- **To switch it off,** delete `run_worker_first` and deploy.

## Party menus

Build them on `/parties/` (owner). A party has a name, date, look, sections and drinks from the library with an optional
one-line blurb each. **Switch on** makes it tonight's menu everywhere; **Switch off** brings Bar Assistant's menu back.
Nothing switches by date. Guests can't see a party before it is on unless "Let guests preview it" is ticked.

- **QR code** on each party points at `/menu/?m=<party>&signin`. It is drawn in the browser (`src/lib/qr.ts`).
- **Looks** are `theme-*` classes in `src/styles/party.css`. To add one: a class there, an entry in `THEMES` in
  `src/lib/party.ts`, and its id in `THEMES` in streeter-api's `src/parties.ts`.

## Print pack

`/print/` lays each sheet out at its real size (letter, portrait) and scales it down for the preview, so the preview is the
page that prints. No API of its own: it reads `/menu` or `/parties/<slug>/menu`.

- **Size of the type** is measured (`fitList` in `src/scripts/print.ts`): the biggest that fits one page, in up to two or
  three columns. A menu that would need unreadable type goes onto a second page and the page says so.
- **Guest cards** are built from `menuParts` (`src/lib/print-text.ts`), which only keeps names and ingredient names. The
  owner's copy of a menu has amounts in it, so never render a guest card from the menu itself.
- **The guest password** is typed in on the page and lives in a variable. Don't store it, send it or put it in a URL.
- **Looks on paper** are the `pk-<theme>` classes in `src/styles/print.css` and the line art in `src/lib/print-art.ts`. A
  new party look needs an entry in both. Art is SVG because printers drop CSS backgrounds.
- **Prep math** is in `src/lib/prep.ts`, on top of `planBatch`: ounces are added across drinks before rounding to bottles.
- Everything sits in the top 10.6 inches of the page, so a browser that adds its own margins still prints one page.

## Bottles and the shelf

Keep them on `/bottles/` (owner). Tap Empty, 1/4, 1/2, 3/4 or Full on a bottle; **Needs a look** shows the ones that are
not counted, not linked, or disagree with Bar Assistant. Bar Assistant still decides what is in stock: finishing a bottle
only asks whether to mark its ingredient out. `/shelf/` leaves out finished bottles and any with "Show it on the public
shelf page" off. Photos are shrunk to 1000 px in the browser before they are sent, and sit on a warm light with
`mix-blend-mode: multiply`, so a white background disappears.

## Shopping list

`/shopping/` (owner) is made for a phone at the store. Set **What to keep on hand** at the bottom (or on a bottle's own page) and a
bottle goes on the list when it drops below that; the open one counts until it is down to a quarter. **Got it** adds it to the
shelf and clears the line, and **Undo** takes that back for a day. A spirit, liqueur, wine or bitters we had no record of becomes a
new bottle, hidden from `/shelf/` until its brand and size are filled in. Best next bottle has an Add button on every suggestion.

A tap sends an id that is reused when it has to be sent again (`taps` in `src/scripts/shopping.ts`), so bad store wifi can't buy
a bottle twice. Section names are `SECTIONS` in `src/lib/shopping.ts`; the ids are in streeter-api's `src/shopping.ts`.

## Kiosk

A spare tablet guests order on without a phone. Sign in on it with the staff password, open `/kiosk/` (also under **Bar** on the
queue screen) and tap **Start the kiosk**. Guests add drinks, type a name and send; the bar calls the name. The queue marks those
rounds **Kiosk: call the name**.

- **The tablet is signed out.** It trades the staff login for a kiosk key (`src/lib/kiosk-api.ts`) that can send rounds and nothing
  else, for 18 hours. The menu is fetched without a login, so amounts never reach the tablet.
- **Leaving** takes the staff password (**Staff**, top right). Or switch it off from the queue screen: **Bar**, **Kiosk tablets**.
  Until then every page on the tablet leads back to the kiosk (`stayOnKiosk` in `src/scripts/app.ts`).
- **Nothing is kept.** An order lives in memory in `src/scripts/kiosk.ts` and is gone when it is sent, started over, or left alone
  for a minute (`IDLE_CLEAR_MS` in `src/lib/kiosk-order.ts`). Don't put any of it in `localStorage`.
- **A send without an answer** is tried again with the same `Idempotency-Key`, and the order can't be changed until the bar
  answers, so it can't arrive twice.
- **On the tablet:** auto-lock Never, a charger, and Guided Access on an iPad. Don't let it save the staff password.

## Party QR codes

Point the QR code at `https://streeter.cc/menu/?signin`. The password prompt opens straight away; the guest
types the party password once and can order all night (8 hour session). Never put a password in the URL.

## How it fits together

- `src/lib/api.ts`: the only place that calls the API. Handles network errors, 401 (signs out and asks to sign in
  again), 429 (rate limited) and server errors with friendly messages.
- `src/lib/session.ts`: the token and role in `localStorage`.
- `src/lib/orders.ts`: order dialog, My orders, polling, Ready notifications (`public/sw.js` exists only so
  notifications work on Android; it does not cache anything).
- `src/lib/queue-feed.ts`: the bar queue's data source. Polls `/queue` every 5 s today. **Phase 4 seam:** a
  WebSocket transport for `/api/v2/queue/ws` plugs in here without touching the queue page.
- `src/lib/batch.ts`: batch math (scaling, water, bottle and fruit counts, warnings). No DOM and no API calls, so
  other pages can import `planBatch()`. It works from ingredient names, so add a word to its lists if something is
  sorted wrong. `src/lib/batch-ui.ts` draws it on the cocktail page.
- Security: API data only reaches the page through `textContent` (never `innerHTML`); every page ships a strict
  Content Security Policy with no inline scripts (`security.csp` in `astro.config.mjs`).

## Fonts and images

- Headings use GinAndTonic (`public/fonts/`). The bundled file is the **personal use** build: its digits are a
  licence stamp, so digits are excluded with `unicode-range` and fall back to a serif. Buy the commercial licence
  (Mans Greback) if the site ever becomes commercial, and drop in the full font to get its numbers back.
- Body text is Inter (self-hosted from `@fontsource-variable/inter`).
- `mock/photos/` holds the old glass illustrations, recoloured for the dark theme (mock only; real photos come from
  Bar Assistant through the API); the mock serves them as
  cocktail photos at `/api/v2/photos/<slug>/<id>-<version>` (and `/thumb`), like the real API, and `glass-placeholder.webp`
  is the fallback when Bar Assistant has no photo. Cards use `thumb`, the detail page uses `image`, and the
  `placeholder` ThumbHash shows blurred until the photo loads.
