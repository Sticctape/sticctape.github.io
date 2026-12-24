# Changelog

Every change to [streeter.cc](https://streeter.cc), the site for Streeters, a home cocktail bar. This repo holds the
pages. The API behind them is its own repo, [InventoryAPI](https://github.com/Sticctape/InventoryAPI), with
[its own changelog](https://github.com/Sticctape/InventoryAPI/blob/main/CHANGELOG.md). The layout follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

- **Dates are UTC and mean the day a change went live.** Michigan is five hours behind in winter, so something dated
  2026-12-21 may have landed here on the evening of the 20th.
- **Changes are grouped by day, not by version number.** Everything from 2026-12-19 to 2026-12-24 is one release, "Streeters, December 2026". The
  readable version is in the [release notes](docs/release-notes/december-2026.md). Tag: added when the release is complete.
- **"Needs" at the end of a line** names the API change that has to be live first. A D1 migration is a database change.
- **Not in here, because they were still open on 2026-12-24:** pull request 20 (removes the old Worker code), pull request 27
  (a kiosk tablet for guests), pull request 29 (tests ordering end to end on every pull request) and pull request 30 (says how
  long a PIN lock really lasts).
- The hand-written site from before 2026-12-19 is kept under the tag
  [legacy-pages-2026-12](https://github.com/Sticctape/sticctape.github.io/tree/legacy-pages-2026-12). Its history is not listed.

## [Unreleased]

Empty. Nothing is waiting to go live.

## 2026-12-24

### Added

- **Bottles to swap in.** The Drink options page has a switch for each base spirit in stock, grouped by kind, so the host decides which bottles guests may swap into a drink and the good stuff can stay out of it. ([#28](https://github.com/Sticctape/sticctape.github.io/pull/28)) Needs [InventoryAPI 26](https://github.com/Sticctape/InventoryAPI/pull/26) with D1 migration 0015.

### Changed

- **The song card is for signed-in people only.** It disappears the moment you sign out and comes back after you sign in without a reload, so what is playing at the house is not public. The Now playing page calls itself "Owner tools" until the owner signs in. ([#26](https://github.com/Sticctape/sticctape.github.io/pull/26)) Goes with [InventoryAPI 24](https://github.com/Sticctape/InventoryAPI/pull/24).

## 2026-12-23

### Added

- **Party menus.** The owner builds a themed menu ahead of time at `/parties/` (name, dates, one of five looks, sections, drinks with a one-line blurb) and switches it on when the party starts, which makes it tonight's menu. Each party gets a QR code that opens its menu with the sign-in box up. Also fixes the "Request a custom drink" button being cut off on phones. ([#14](https://github.com/Sticctape/sticctape.github.io/pull/14)) Needs [InventoryAPI 11](https://github.com/Sticctape/InventoryAPI/pull/11) with D1 migration 0005.
- **Make a batch.** Friends, staff and the owner can scale a drink to anywhere from 1 to 200 on its own page and see ounces, milliliters, bottles to buy, fruit to juice, water to add, and what to bottle ahead, so nobody does party math on a napkin. The site also got its first unit tests and a GitHub check on every pull request. ([#13](https://github.com/Sticctape/sticctape.github.io/pull/13)) The water amounts need [InventoryAPI 10](https://github.com/Sticctape/InventoryAPI/pull/10).
- **Best next bottle.** `/next-bottle/` shows the owner which bottle, pair or next three would add the most drinks, with the drinks listed behind every number. Friends and staff get a short "What to bring" list instead. ([#15](https://github.com/Sticctape/sticctape.github.io/pull/15)) Needs [InventoryAPI 13](https://github.com/Sticctape/InventoryAPI/pull/13) with D1 migration 0013, plus the creator service for the bar book counts.
- **Bottles and the shelf.** `/shelf/` lets anyone look at the bottles behind the bar, with photos and no prices or levels. `/bottles/` is where the owner taps how full each one is, links it to its Bar Assistant ingredient, opens spares and adds photos. The menu row on phones now scrolls inside itself, so the extra link does not widen the page. ([#16](https://github.com/Sticctape/sticctape.github.io/pull/16)) Needs [InventoryAPI 14](https://github.com/Sticctape/InventoryAPI/pull/14) with D1 migration 0006.
- **Print pack.** `/print/` prints a menu card, a fold-in-half table tent and QR cards for a party or tonight's menu, in the party's look, plus a prep sheet for the owner that adds up the whole menu. Guest sheets never carry amounts, and the guest password is typed in at print time and never saved. ([#19](https://github.com/Sticctape/sticctape.github.io/pull/19))
- **Drink of the week.** One drink gets a spot near the top of the home page with its photo and a few words about it, and the owner lines them up ahead of time at `/featured/`. The spot hides itself when nothing is running. ([#18](https://github.com/Sticctape/sticctape.github.io/pull/18)) Needs [InventoryAPI 15](https://github.com/Sticctape/InventoryAPI/pull/15) with D1 migration 0011.
- **Shopping list.** `/shopping/` is made for a phone in the store. Bottles that drop below the number the owner wants on hand show up by themselves, anything else is added by hand, "Got it" puts a bottle back on the shelf and "Undo" takes that back. Best next bottle got a button that adds a suggestion to the list. ([#21](https://github.com/Sticctape/sticctape.github.io/pull/21)) Needs [InventoryAPI 17](https://github.com/Sticctape/InventoryAPI/pull/17) with D1 migration 0007.
- **Last pour and Recount.** The bar queue says "Last pour of ..." when an ingredient is nearly gone, so the bartender finds out before promising another one. The Bottles page got a Recount screen for checking the countdown's guesses after a party. ([#22](https://github.com/Sticctape/sticctape.github.io/pull/22)) Needs [InventoryAPI 18](https://github.com/Sticctape/InventoryAPI/pull/18) with D1 migration 0008.
- **Link previews.** A link to a drink now shows that drink's own name, a line about it and its photo when you text it, not the same generic picture every time. Amounts and method never go into a preview. If the lookup fails, the page opens as it always did. Also adds `npm run smoke`, a read-only check of the live previews. ([#23](https://github.com/Sticctape/sticctape.github.io/pull/23)) Reads drinks through the API, no API change needed.
- **Now playing.** A card with the song on the owner's Spotify, for the menu and the bar queue while the bar is open, and an owner page at `/now-playing/` to connect it. It shows nothing yet, because the Spotify app is not set up. ([#24](https://github.com/Sticctape/sticctape.github.io/pull/24)) Needs [InventoryAPI 20](https://github.com/Sticctape/InventoryAPI/pull/20) with D1 migration 0014.
- **Make it yours.** Guests can ask for a menu drink less sweet, lighter or stronger, or with another base spirit from the shelf. The change shows in bold on the bartender's ticket so it does not get missed, and the owner can switch it off per drink or for the whole menu at `/options/`. ([#25](https://github.com/Sticctape/sticctape.github.io/pull/25)) Needs [InventoryAPI 21](https://github.com/Sticctape/InventoryAPI/pull/21) with D1 migration 0009.

### Fixed

- **The batch calculator sorts the bar's own oddballs correctly.** Cola Spice Tea, Verdita, Vanilla Extract and Cream of Coconut landed in the wrong group, and "Topped", "Rinse" and "Rim" turned into made-up counts. Those now read "As needed". ([#17](https://github.com/Sticctape/sticctape.github.io/pull/17))

## 2026-12-21

### Added

- **Find a cocktail.** Say what you are in the mood for at `/find/` and get one to three drinks from the bar's books, exactly as printed. Create makes something new; Find is for when a classic will do. ([#11](https://github.com/Sticctape/sticctape.github.io/pull/11)) Needs [InventoryAPI 8](https://github.com/Sticctape/InventoryAPI/pull/8) and the creator service.

### Fixed

- **Long names wrap.** One very long word on a ticket could push the allergy box off the edge of the card on the iPad queue, and stretch My tab wider than the phone. Both wrap now. ([#12](https://github.com/Sticctape/sticctape.github.io/pull/12))

## 2026-12-20

### Added

- **Rounds, tabs and a real bar queue.** Guests open a tab in their own name, send up to six drinks at a time, one of which can be a custom request, and follow along on My tab, with history and a joke receipt. The bartender gets a touch-friendly queue made for an iPad. The owner gets nightly stats, a CSV export and tab management. ([#6](https://github.com/Sticctape/sticctape.github.io/pull/6)) Needs [InventoryAPI 4](https://github.com/Sticctape/InventoryAPI/pull/4) with D1 migration 0003.
- **Create a cocktail.** Describe a drink at `/create/` and get one new riff on a real book recipe. The owner approves it on `/review/` before it reaches the public gallery at `/creations/`, so nothing odd shows up there by itself. ([#8](https://github.com/Sticctape/sticctape.github.io/pull/8)) Needs [InventoryAPI 6](https://github.com/Sticctape/InventoryAPI/pull/6) and the creator service.

### Changed

- **The owner's model picker only lists models that are set up,** by a name a person can read, so you cannot pick one that is bound to fail. ([#10](https://github.com/Sticctape/sticctape.github.io/pull/10))

### Fixed

- **Progress on the Create page is always words.** The owner saw "[object Object]" where the steps should be. ([#9](https://github.com/Sticctape/sticctape.github.io/pull/9)) Goes with [InventoryAPI 7](https://github.com/Sticctape/InventoryAPI/pull/7), which makes the finished drink show up for the owner.

### Removed

- **The last pages of the old site are gone** and their addresses redirect. The same pull request steadied the new ones for a real night: the queue notices a dead connection and catches up by itself, a round sent on bad Wi-Fi is not sent twice, and signing out on a shared phone asks whether to forget the tab. ([#7](https://github.com/Sticctape/sticctape.github.io/pull/7)) Goes with [InventoryAPI 5](https://github.com/Sticctape/InventoryAPI/pull/5) and D1 migration 0004.

## 2026-12-19

### Added

- **The new site.** streeter.cc was rebuilt under the Streeters name with live data from Bar Assistant, so no drink is typed in by hand anymore: open or closed status, tonight's menu, a searchable library, a page per drink, ordering and a queue screen. It moved from GitHub Pages to a Cloudflare Worker. The ordering screens from this day were replaced the next. ([#2](https://github.com/Sticctape/sticctape.github.io/pull/2)) Needs [InventoryAPI 1](https://github.com/Sticctape/InventoryAPI/pull/1) with D1 migrations 0001 and 0002.
- **Real drink photos** on the cards and the drink pages, with a soft blur while they load and the glass drawing when there is no photo. ([#4](https://github.com/Sticctape/sticctape.github.io/pull/4)) Needs [InventoryAPI 2](https://github.com/Sticctape/InventoryAPI/pull/2).

### Changed

- **Drink pages load faster on a phone,** because phones get the small photo and not the full original. The site also only accepts photo addresses from its own API. ([#5](https://github.com/Sticctape/sticctape.github.io/pull/5))

### Fixed

- **Visitor statistics load.** The new site's own security rules were blocking Cloudflare Web Analytics and logging an error on every page. ([#3](https://github.com/Sticctape/sticctape.github.io/pull/3))

### Security

- **The old site got its sign-in holes closed before the move.** Logins are properly signed, ordering needs a sign-in, full recipes are no longer sent to every visitor, and text from Bar Assistant is escaped before it is shown. ([#1](https://github.com/Sticctape/sticctape.github.io/pull/1))
