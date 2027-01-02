# Changelog

Every change to [streeter.cc](https://streeter.cc), the site for Streeters, a home cocktail bar. This repo holds the
pages. The API behind them is its own repo, [InventoryAPI](https://github.com/Sticctape/InventoryAPI), with
[its own changelog](https://github.com/Sticctape/InventoryAPI/blob/main/CHANGELOG.md). The layout follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

- **Dates are UTC and mean the day a change went live.** Michigan is five hours behind in winter, so something dated
  2026-12-21 may have landed here on the evening of the 20th.
- **Changes are grouped by day, not by version number.** Everything from 2026-12-19 to 2026-12-28 is one release, "Streeters, December 2026". The
  readable version is in the [release notes](docs/release-notes/december-2026.md). Tag: `v2026.12.28`.
- **"Needs" at the end of a line** names the API change that has to be live first. A D1 migration is a database change.
- The hand-written site from before 2026-12-19 is kept under the tag
  [legacy-pages-2026-12](https://github.com/Sticctape/sticctape.github.io/tree/legacy-pages-2026-12). Its history is not listed.

## [Unreleased]

Empty. Everything merged so far is live.

## 2027-01-02

### Added

- **A receipt for the whole party.** Each night on the stats page has a **Party receipt**: every drink, every guest's total and what it all really cost to pour, to print or share. Names and costs can be switched off first. The note under it says which bottle prices are what was paid and which are guesses. ([#61](https://github.com/Sticctape/sticctape.github.io/pull/61)) Needs: [InventoryAPI 55](https://github.com/Sticctape/InventoryAPI/pull/55).

### Changed

- **The QR code on the wooden menu from New Year's Eve opens tonight's menu,** whatever is on. It was made for the New Years Party menu and would have said "This menu isn't up" once that one is switched off. The Menus page and the print page say so where it matters, and the party's own preview still shows the party. ([#63](https://github.com/Sticctape/sticctape.github.io/pull/63))
- **That code keeps signing guests in,** also after a new sign-in code or a new guest password, because the wooden menu can't be printed again. The cards from New Year's Eve have the same code, so they keep working too. The owner has a switch for it on the print page. ([#63](https://github.com/Sticctape/sticctape.github.io/pull/63)) Needs: [InventoryAPI 57](https://github.com/Sticctape/InventoryAPI/pull/57). Without it the code ends like on every other card.
- **The prices on receipts are real bar prices,** about five times what the pour costs. Guests see the price, never the cost. ([#61](https://github.com/Sticctape/sticctape.github.io/pull/61)) Needs: [InventoryAPI 55](https://github.com/Sticctape/InventoryAPI/pull/55).
- **A printed receipt keeps its barcode,** and the top of the name is no longer cut off. ([#61](https://github.com/Sticctape/sticctape.github.io/pull/61))

## 2026-12-31

### Added

- **Old nights can be deleted from the stats page.** Tick as many as you like, or tick every night with no drinks served in one go. A box says on which of them drinks were served before anything is gone. The night that is open can't be deleted. Tabs and bottle levels stay as they are. ([#58](https://github.com/Sticctape/sticctape.github.io/pull/58)) Needs: [InventoryAPI 52](https://github.com/Sticctape/InventoryAPI/pull/52).
- **The library can be sorted at random.** "Random" in the sorting menu shuffles every drink that fits the search and the filters. The order holds from page to page, so each drink comes up once, and going Back from a drink finds it as it was. **Shuffle again** above the drinks is a new shuffle, and so is reloading the page. ([#56](https://github.com/Sticctape/sticctape.github.io/pull/56)) Needs: [InventoryAPI 50](https://github.com/Sticctape/InventoryAPI/pull/50). Without it "Random" is a fixed order.

### Changed

- **The song now playing is switched on.** Spotify is connected, so signed-in people see the song while the bar is open. The site itself did not change. The host guide says when to renew it and what to check when no song shows. ([#57](https://github.com/Sticctape/sticctape.github.io/pull/57)) Needs: [InventoryAPI 51](https://github.com/Sticctape/InventoryAPI/pull/51), live the same day, or an API deploy takes the connection's Client ID away.

### Fixed

- **A box that opens leaves the focus where somebody types.** A moment after it opened it could take the focus to its first field or button, so Enter in the kiosk's staff box could press "Open the bar queue" instead of checking the password. Nobody got into the queue that way, it asks for the PIN or the staff password. ([#54](https://github.com/Sticctape/sticctape.github.io/pull/54))

## 2026-12-30

### Added

- **A kiosk tablet opens the bar queue with a PIN.** Staff choose four digits when they start the kiosk, or the first time they open the queue on it. From then on **Staff** and the PIN lead to the queue, on that tablet only, and **Lock** leads back to the menu. The queue also locks when the page is left, reloaded, or not touched for 15 minutes. A tablet with a PIN stays set up until it is switched off, so the staff password is typed once. ([#48](https://github.com/Sticctape/sticctape.github.io/pull/48)) Needs: [InventoryAPI 41](https://github.com/Sticctape/InventoryAPI/pull/41), with D1 migration 0020.
- **Scan a card and you are signed in.** The QR codes on the QR cards, the table tent and the Menus page sign a phone in as a guest, without the password. Someone who is already signed in stays signed in as who they are. The owner can switch it off on the print page, or make a new code, which ends every card from before. Cards printed before this keep opening the menu, but still ask for the password. ([#45](https://github.com/Sticctape/sticctape.github.io/pull/45)) Needs: [InventoryAPI 39](https://github.com/Sticctape/InventoryAPI/pull/39). Without it the codes are the same as before.
- **Stock, a page for what is there and what isn't.** Everything Bar Assistant knows is in one list with a big switch each, for staff and the owner, on a phone or a laptop. Bar Assistant has every change at once, and what is changed there shows here. The owner adds what is missing, with a photo if there is one: the site guesses what it is and what it counts as, and creates it in Bar Assistant too. ([#44](https://github.com/Sticctape/sticctape.github.io/pull/44)) Needs: [InventoryAPI 38](https://github.com/Sticctape/InventoryAPI/pull/38), with D1 migration 0019.
- **The allergy note is on the home page and library cards too.** Guests can add a drink from there, and on a phone those cards don't list the ingredients. ([#43](https://github.com/Sticctape/sticctape.github.io/pull/43))

### Changed

- **The library is for people who sign in.** A visitor who isn't signed in sees four drinks, a new pick every day, with no search or filters. Below them the page fades out and asks to sign in, and that opens the whole library on the spot. The guest password or a scan of the card is enough. Tonight's menu, the home page and links to one drink stay open to everybody. ([#51](https://github.com/Sticctape/sticctape.github.io/pull/51)) Needs: [InventoryAPI 43](https://github.com/Sticctape/InventoryAPI/pull/43). Without it everybody still sees everything.
- **The PIN screen fits on a small tablet without a scroll bar.** The words, the keys and the buttons under them sit closer together, and a wrong PIN shows in the line that was already there. The same goes for choosing a PIN, starting the kiosk, and a queue with nothing in it. ([#52](https://github.com/Sticctape/sticctape.github.io/pull/52))
- **The kitchen panel can show the kiosk and the bar queue.** Those two pages, and only those, may be shown inside the panel's own page. Every other page still refuses to be framed, and so do these two for anybody else. ([#47](https://github.com/Sticctape/sticctape.github.io/pull/47))
- **The guest password on the cards is optional.** Printed on them, it is now a second way in, for people who type the address or who put the site on their Home Screen. ([#45](https://github.com/Sticctape/sticctape.github.io/pull/45))
- **The shelf shows every bottle that is in stock,** also the ones without a record on the Bottles page, and the ones without alcohol. ([#44](https://github.com/Sticctape/sticctape.github.io/pull/44)) Needs: [InventoryAPI 38](https://github.com/Sticctape/InventoryAPI/pull/38).
- **Bar Assistant follows the Bottles page.** It is out when the last bottle of something is empty and back in when there is a new one, without a question. Only the countdown still asks, because it is a guess. ([#44](https://github.com/Sticctape/sticctape.github.io/pull/44)) Needs: [InventoryAPI 38](https://github.com/Sticctape/InventoryAPI/pull/38).
- **Menu cards only say what is in the drink.** The library description is on the drink's own page now, not on the menu or the kiosk. The line the owner writes for a drink on a seasonal or party menu still shows, and so does an allergy note from the description, like "Contains egg and dairy." ([#42](https://github.com/Sticctape/sticctape.github.io/pull/42))

### Fixed

- **www.streeter.cc leads to the site.** It was a "not found" page from the old GitHub site. Every address there now opens the same page on streeter.cc. A small Worker of its own does that, in `www-redirect/`, so a deploy of the site doesn't touch it. ([#50](https://github.com/Sticctape/sticctape.github.io/pull/50))
- The menu stays on the screen when a slow load from before the sign-in fails afterwards. The sign-in box closes by itself when somebody signed in from another tab. ([#45](https://github.com/Sticctape/sticctape.github.io/pull/45))
- Drop-down lists have their arrow again on every page. ([#44](https://github.com/Sticctape/sticctape.github.io/pull/44))

## 2026-12-29

### Added

- **Seasonal menus.** Party menus is now called "Menus" and has two lists. A seasonal menu stays on until the owner switches to another one. A party goes on top of it, and the season is back when the party is over. The page keeps its address, and so do all menus and their QR codes. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37)) Needs: [InventoryAPI 33](https://github.com/Sticctape/InventoryAPI/pull/33), with D1 migration 0017.
- **Looks for spring, summer and fall,** on the menu and on paper. Winter was already there. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37))
- **Guests can order any drink the bar can make.** Tonight's menu still comes first. Below it is a card, "Everything we can make", that opens the library, where every drink with all its bottles in stock has "Add to round". A drink's own page and "Order again" have it too. Staff switch it off and on in Bar controls on the queue, 86 and pause work for these drinks as well, and the kiosk keeps to the menu. ([#40](https://github.com/Sticctape/sticctape.github.io/pull/40)) Needs: [InventoryAPI 36](https://github.com/Sticctape/InventoryAPI/pull/36), with D1 migration 0018. Without it nothing changes.
- **Tickets on the queue say "Off menu"** for a drink that isn't on tonight's menu, and every drink has its recipe under "More". It opens on the queue itself, with what the guest changed or wrote on top. ([#40](https://github.com/Sticctape/sticctape.github.io/pull/40))
- The Menus page looks again when you come back to it, so it shows a party that ended by itself or a switch from another device. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37))

### Changed

- **A party with a date switches itself off** the morning after its last day, once the bar is closed. The page says when. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37)) Needs: [InventoryAPI 33](https://github.com/Sticctape/InventoryAPI/pull/33), with D1 migration 0017.
- QR cards for "Tonight's menu" leave out the name and look of the season, so they can stay on the bar all year. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37))
- A party's own link says "This party is over." once its date has passed. ([#37](https://github.com/Sticctape/sticctape.github.io/pull/37))
- **The shelf is for signed-in people now, the guest password is enough.** The Shelf link only shows once you are signed in, and `/shelf/` asks for the password. The bottles and their photos are locked in the API too, so this is more than a hidden link. On the Bottles page the switch is now called "Show it on the shelf page". ([#39](https://github.com/Sticctape/sticctape.github.io/pull/39)) Goes live before its API half, [InventoryAPI 35](https://github.com/Sticctape/InventoryAPI/pull/35).
- **The third part of My tab is now called "Tab Options" instead of "Tab".** It is where a guest changes the name on their tab, sets a PIN and finds the receipts. The iPhone alert tip uses the new name too. ([#35](https://github.com/Sticctape/sticctape.github.io/pull/35))

### Fixed

- **An old request with something to avoid, or without alcohol, has "Request again" on My tab.** When the bartender had linked it to a drink on tonight's menu it was "Order again", and that ordered the drink without the allergy note. ([#40](https://github.com/Sticctape/sticctape.github.io/pull/40))
- **"Order again" and "Request again" keep the note** the guest wrote with the drink. ([#40](https://github.com/Sticctape/sticctape.github.io/pull/40))
- The search on the 86 list finds a drink without its accents and apostrophes, and with the words in any order. ([#40](https://github.com/Sticctape/sticctape.github.io/pull/40))

## 2026-12-28, after the release

Went live later the same day. The tag `v2026.12.28` does not have it.

### Added

- **A kiosk: guests order on a shared tablet by the bar, without a phone.** Staff open `/kiosk/` on it and start it. Guests pick drinks, type a name and send, and the bar calls the name. The screen clears itself for the next guest, and the tablet can do nothing but order until someone leaves with the staff password or switches it off from the queue. ([#27](https://github.com/Sticctape/sticctape.github.io/pull/27)) Needs: [InventoryAPI 25](https://github.com/Sticctape/InventoryAPI/pull/25), with D1 migration 0010. How to use it: [host guide, chapter 9](docs/host-guide/09-kiosk-tablet.md).

### Removed

- The code of the two old Workers, `workers/streeter-pos/` and `cf-inventory-api/`, after the Workers and their data were deleted
  on 2026-12-28. The unused calls to the API's old `/orders` endpoints went with it. No page changes.
  ([#20](https://github.com/Sticctape/sticctape.github.io/pull/20))

## 2026-12-28

The last step of the release. To go back, the version before it is `0a167a05`. `npx wrangler deployments list` shows the one that is
live now.

### Added

- **Ordering is tested from the guest's phone to the bar's queue on every pull request.** A real browser uses the built site together with the real API, with stand-ins for Bar Assistant, the creator, ntfy and Spotify. `npm run e2e` runs the same tests by hand. Tests only, nothing was deployed for it. ([#29](https://github.com/Sticctape/sticctape.github.io/pull/29)) API half: [InventoryAPI 27](https://github.com/Sticctape/InventoryAPI/pull/27).
- **Reopen, right on the ticket.** A drink that was finished by mistake can be brought back on its ticket for 10 minutes, also while the rest of the round is still open. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Sign out asks first.** On Party menus, Bottles and Drink of the week it asks before it throws away unsaved changes. If the owner's sign-in runs out, or somebody else signs in, the form is kept and comes back for the owner. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Shopping list: pick the section** while adding something by hand. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Table tents warn when the party is still hidden,** as the QR cards already did. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))

### Changed

- **"About the bar" is real now.** The made-up text on the home page is gone. It says whose home bar this is, and that guests can ask for something that isn't on the menu. ([#31](https://github.com/Sticctape/sticctape.github.io/pull/31))
- **Nothing hangs on "Sending..." for minutes.** Requests now have a time limit: 15 seconds, 60 for photos, a new party, a new bottle and starting Create or Find, 45 for Best next bottle. Only the stats CSV download has none. A round that got no answer stays on the phone with a **Try again** button, and a retry never orders twice. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The Undo bar on the queue moved to the bottom left on an iPad,** so it no longer covers Start and Ready. It waits a moment before it takes a tap, so a quick second tap can't undo the last drink. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Buttons on a ticket pause for about a second when another device changes it,** so a tap can't land on the wrong step. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **"Make it yours" shows what a drink offers right now,** also on a phone that has had the menu open for hours. It says that the round is full before you pick anything. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The home page and My tab follow the bar.** The home page follows a party that is switched on or off while it is open, and My tab follows the bar when it opens or closes. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32)) Goes with [InventoryAPI 30](https://github.com/Sticctape/InventoryAPI/pull/30), which keeps the bar status working when Bar Assistant is down.
- **Best next bottle says when some recipes are still being read,** so a low count doesn't look final. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32)) Needs [InventoryAPI 30](https://github.com/Sticctape/InventoryAPI/pull/30).
- **Honest words about alerts.** "We will buzz this phone" only shows on phones that can be buzzed, and iPhones get the steps for it. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **A refused round says why.** It names the drinks that ran out, not their web address, and says when drink changes are switched off. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The Parties page says "The date has passed" from 6 AM,** not from midnight. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Create, Find and Review are no longer in the sitemap.** ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))

### Fixed

- **A locked PIN says how long the lock lasts.** The page always said to wait an hour, even when it could be a day. It now shows the message from the API. If the sign-in has ended by then, it says to sign in again. ([#30](https://github.com/Sticctape/sticctape.github.io/pull/30)) Goes with [InventoryAPI 28](https://github.com/Sticctape/InventoryAPI/pull/28) with D1 migration 0016, which has the new wording.
- **Signing out on a shared phone really clears the last guest's drinks from the page.** The box also says when a tab has no PIN and can't be opened again. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The next guest on a shared phone starts fresh.** "Start a tab" no longer has the last guest's name in it, and a tab that was taken off the phone can't come back through a slow answer. "Forget this phone" also clears a round that was not sent yet. ([#33](https://github.com/Sticctape/sticctape.github.io/pull/33))
- **A phone that dies while sending no longer orders the same drinks twice.** It notes the round before it leaves, and checks with the bar before it sends a changed one. If the first one did arrive, the message names its drinks. ([#33](https://github.com/Sticctape/sticctape.github.io/pull/33))
- **Typing a name in the round.** The "For" box no longer scrambles what you type when the page updates, an open note stays open, and a change made in a second browser tab shows up in the first. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Signing in says so when the browser refuses to store anything,** where it used to fail without a word. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Long names stay on the screen, the header fits on an upright iPad,** and "London Fog" no longer looks like it starts with a pound sign. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The box behind "More" on a queue ticket** no longer gets stuck with dead buttons. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Saving a bottle** no longer brings back a spare that was opened, or drops one that was bought, while the form was open. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **The shopping list after a lost connection.** It catches up by itself, says when a purchase did go through, counts a second "Only got 1", and puts a "keep on hand" number back when it could not be saved. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Drink options:** a bottle that is in Bar Assistant twice shows the same switch under both names right away. A hint on the Bottles page says that the shelf switch doesn't change the swaps. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32)) Needs [InventoryAPI 30](https://github.com/Sticctape/InventoryAPI/pull/30).
- **Drink pages** no longer fail when a description is cut in the middle of an emoji, and stay quick while the bar's server hangs. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))
- **Find says that its results are under "Your searches",** which is where they are. ([#32](https://github.com/Sticctape/sticctape.github.io/pull/32))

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
