# Streeters, December 2026

[Streeters](https://streeter.cc) is the site for one home cocktail bar: see what is on tonight, look through every drink the
bar knows how to make, and order from your phone. Orders land in one queue made for an iPad behind the bar, and the
drinks come live from the bar's own recipe book, Bar Assistant. The new site replaced the old hand-written one on
2026-12-19, and most of what is below was added in the five days after that.

This page covers everything that was live on 2026-12-24 at 6:35 AM Detroit time (11:35 UTC). A second part, with later fixes,
gets added when it goes live. Tag: added when the release is complete.

- Hosting? Start with the [host guide](../host-guide/README.md).
- Want every single change? That is the [changelog](../../CHANGELOG.md).
- Curious about the API side? Read the
  [InventoryAPI release notes](https://github.com/Sticctape/InventoryAPI/blob/main/docs/release-notes/december-2026.md).

## For guests

- **Order from your phone.** Scan the card at the bar, type the party password, and send a round of up to six drinks. Each one
  can be "for" somebody, with a note. Nothing on the menu fits? Send one custom request and the bartender can ask you
  a question back. My tab shows where each drink is, right up to "Ready - come grab it". Nobody pays: the receipt is a joke.
- **Make it yours.** Many menu drinks can be less sweet, lighter or stronger, or made with a different spirit from the shelf.
- **Look around without a password.** Tonight's menu, the drink library with photos, and [the shelf](https://streeter.cc/shelf/)
  are open to anyone. Friends of the bar have their own password, which adds the full recipes.
- **Create a drink, or find one.** Describe what you feel like. Create builds one new drink on a real book recipe. Find pulls one
  to three straight from the bar's books, exactly as printed. Creations the owner likes end up in the
  [public gallery](https://streeter.cc/creations/).
- **Text a drink to a friend.** The link now shows that drink's own name and photo.
- **Say how it was.** Thumbs up or down on your past drinks feed the "Top rated" sort in the library.

## For the host

- **One queue for the whole night.** Rounds come in as tickets, and each drink goes from New to Making to Ready to Done (the
  button for that last step says "Picked up"). You can pause ordering, take a drink off for the night ("86"), ask a guest about
  their custom request, and undo a wrong tap.
- **Party menus.** Build a themed menu ahead of time and switch it on when people arrive. There are five looks: House, New Year's
  Eve, Tiki, Halloween and Winter. Each party has its own QR code.
- **Print pack.** Menu card, table tent and QR cards in the party's look, plus a prep sheet with the bottles, ounces and citrus
  for the whole menu.
- **Make a batch.** Scale one drink up to 200 of them, with the water, the fruit and the bottles worked out.
- **Bottles that count themselves down.** Link a bottle to its ingredient and tap how full it is. After that, marking a drink
  Ready takes its pour off, and the queue tells you when you are on the last one. Recount the next day to correct the guess.
- **A shopping list that fills itself.** Say how many of a bottle you want on hand and it shows up when you drop below that. "Got
  it" in the store puts it back on the shelf.
- **Best next bottle.** Which one bottle, pair or three would open up the most drinks. Friends and staff
  see a short "What to bring" list.
- **Your call on swaps.** Turn drink changes off for one drink, one bottle or the whole menu.
- **And the small stuff.** A drink of the week on the home page, a review board for guest creations, and nightly stats with a CSV
  export.

## Behind the scenes

- The site is plain files on Cloudflare, plus one small piece of code for link previews. The API is separate, and Bar Assistant
  itself stays private. Photos that were already copied to Cloudflare keep showing when the homelab is off.
- New-order alerts to the host's phone try the home connection first, then go direct, then retry for up to 30 minutes. An order
  never waits for its alert.
- Guests' thumbs go to Bar Assistant once a night as one "Guests" rating per drink, once a drink has votes from three guests.
- Bar Assistant, the orders database and the creator service are backed up every night, and a weekly check
  (first run due 2026-12-28) says when one of the home servers is behind on updates.
- The two old Workers that ran the bar before this are switched off. They get deleted on 2027-01-02 if nothing comes up.
- Every pull request on this repo now runs a type check, a build and the unit tests.

## Live since

Dates are UTC. In Detroit, Find went live on the evening of the 20th.

| Feature | Live since | Pull requests |
|---|---|---|
| New site: menu, library, drink pages, sign-in | 2026-12-19 | [2](https://github.com/Sticctape/sticctape.github.io/pull/2), [3](https://github.com/Sticctape/sticctape.github.io/pull/3) |
| Drink photos | 2026-12-19 | [4](https://github.com/Sticctape/sticctape.github.io/pull/4), [5](https://github.com/Sticctape/sticctape.github.io/pull/5) |
| Rounds, tabs, custom requests, the iPad queue, stats | 2026-12-20 | [6](https://github.com/Sticctape/sticctape.github.io/pull/6), [7](https://github.com/Sticctape/sticctape.github.io/pull/7) |
| Create a cocktail, the gallery, the review board | 2026-12-20 | [8](https://github.com/Sticctape/sticctape.github.io/pull/8), [9](https://github.com/Sticctape/sticctape.github.io/pull/9), [10](https://github.com/Sticctape/sticctape.github.io/pull/10) |
| Find a cocktail | 2026-12-21 | [11](https://github.com/Sticctape/sticctape.github.io/pull/11) |
| Sturdier new-order alerts | 2026-12-22 | [InventoryAPI 12](https://github.com/Sticctape/InventoryAPI/pull/12) |
| Party menus and QR codes | 2026-12-23 | [14](https://github.com/Sticctape/sticctape.github.io/pull/14) |
| Make a batch | 2026-12-23 | [13](https://github.com/Sticctape/sticctape.github.io/pull/13), [17](https://github.com/Sticctape/sticctape.github.io/pull/17) |
| Best next bottle, What to bring | 2026-12-23 | [15](https://github.com/Sticctape/sticctape.github.io/pull/15) |
| Bottles and the public shelf | 2026-12-23 | [16](https://github.com/Sticctape/sticctape.github.io/pull/16) |
| Print pack | 2026-12-23 | [19](https://github.com/Sticctape/sticctape.github.io/pull/19) |
| Drink of the week | 2026-12-23 | [18](https://github.com/Sticctape/sticctape.github.io/pull/18) |
| Shopping list | 2026-12-23 | [21](https://github.com/Sticctape/sticctape.github.io/pull/21) |
| Stock countdown, last pour, Recount | 2026-12-23 | [22](https://github.com/Sticctape/sticctape.github.io/pull/22) |
| Link previews | 2026-12-23 | [23](https://github.com/Sticctape/sticctape.github.io/pull/23) |
| Make it yours and Drink options | 2026-12-23 | [25](https://github.com/Sticctape/sticctape.github.io/pull/25) |
| A switch per bottle for swaps | 2026-12-24 | [28](https://github.com/Sticctape/sticctape.github.io/pull/28) |
| Guests' thumbs sent to Bar Assistant | switched on 2026-12-24 | [InventoryAPI 19](https://github.com/Sticctape/InventoryAPI/pull/19) |
| Now playing | in place since 2026-12-23, shows nothing yet | [24](https://github.com/Sticctape/sticctape.github.io/pull/24), [26](https://github.com/Sticctape/sticctape.github.io/pull/26) |

## Not switched on yet

- **Now playing.** The card and the owner page are there, but the Spotify app behind them is not set up, so nobody sees a song.
  Once it is, only signed-in people will.
- **Save to Bar Assistant.** The owner sees this button next to finished custom drinks on the bar queue, but its token is not set
  on the server, so it only says that saving is not set up yet.
- **The stock countdown needs a head start.** The 16 bottles copied from the old catalog came in without a level or an
  ingredient link. Whether that has been filled in since was not checked. A bottle is skipped until it has both, and it only
  lands on the shopping list by itself once it has a "Keep on hand" number.
- **Stock in Bar Assistant is still changed by hand.** When you finish or buy a bottle, the site reminds you and links to the
  right place. It does not change Bar Assistant for you, on purpose.
- **Not part of this release:** ordering from a shared kiosk tablet
  ([27](https://github.com/Sticctape/sticctape.github.io/pull/27)), removing the old Worker code
  ([20](https://github.com/Sticctape/sticctape.github.io/pull/20)), testing ordering end to end on every pull request
  ([29](https://github.com/Sticctape/sticctape.github.io/pull/29)) and a clearer message when a PIN is locked
  ([30](https://github.com/Sticctape/sticctape.github.io/pull/30)). All four pull requests are open.

## Known gaps

Worth knowing before a party. A practice round with the iPad and a couple of phones settles most of the first two.

- **Most of the signed-in pages have no record of being used on the live site.** What is on record is small: a few test orders
  and a few Create and Find runs. One of those orders, on 2026-12-21, went all the way from opening the bar to the receipt, but
  through the API and not by tapping the pages. The queue page itself, drink options, bottles, shopping list, best next bottle,
  drink of the week, party menus and the print pack were tested on local copies, nearly always with made-up data.
- **No real devices.** There is no recorded test on a real iPad or iPhone, or in Safari. The same goes for a real printer,
  scanning a printed QR code, and sending a drink link through real iMessage or Discord.
- **The nightly ratings had not run yet** when this was written. The first run is due 2026-12-25 at 5:43 AM Detroit (10:43 UTC).
- **"Turn on alerts" for guests has no recorded test on a real phone.** The push keys it needs on the server are
  set (checked 2026-12-24). On an iPhone the button only shows once the site is added to the Home Screen and opened from there.
  My tab updates by itself either way, as long as the page is open.
- **If Bar Assistant is unreachable,** the menu still loads from a saved copy, but a freshly opened page cannot tell that the bar is
  open, so it shows no order buttons. This comes from reading the code. It was not tried.
- **The home page does not follow a party switch by itself.** Anyone who already has it open sees the old menu there until they
  reload. The menu page and the queue do follow.
- **A new bottle from the shopping list stays off the public shelf** until you turn on "Show it on the public shelf page". The
  hint on the page only mentions the brand and size.
- **A guest with far too many wrong PINs is told to wait an hour** even when the lock lasts a day. They can
  start a new tab, and the owner can merge the old one into it on the Stats page.
- **The "About the bar" text on the home page is still placeholder copy.**
