# Streeters, December 2026

[Streeters](https://streeter.cc) is the site for one home cocktail bar: see what is on tonight, look through every drink the
bar knows how to make, and order from your phone. Orders land in one queue made for an iPad behind the bar, and the
drinks come live from the bar's own recipe book, Bar Assistant. The new site replaced the old hand-written one on
2026-12-19, and most of what is below was added in the days after that.

This page covers the whole release, up to and including its last step on 2026-12-28. What that step changed is in
[its own part](#the-last-step) below. Tag: `v2026.12.28`.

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
- New-order alerts to the host's phone try the home connection first, then go direct. If both fail, the round is named in a
  later alert, for up to 6 hours. In a rush several rounds share one alert. An order never waits for its alert.
- Guests' thumbs go to Bar Assistant once a night as one "Guests" rating per drink, once a drink has votes from three guests.
  When fewer than three are left, the rating goes away again.
- Bar Assistant, the orders database and the creator service are backed up every night, and a weekly check
  (first run due 2026-12-28) says when one of the home servers is behind on updates.
- The two old Workers that ran the bar before this are switched off. They get deleted on 2027-01-02 if nothing comes up.
- Every pull request on this repo now runs a type check, a build, the unit tests, and a set of browser tests that take an order
  from the guest's phone to the bar's queue.

## The last step

Live since 2026-12-28: first the creator service, then the API (version `016ac8ce-137d-4c2b-8940-4fd9e15761e0`), then the
site. There are hardly any new buttons in it. It fixes what a week of reviewing and trying to break things turned up, so that
a full house on New Year's Eve doesn't trip over it.

### What guests notice

- **Ordering keeps working when the home server is down.** A freshly opened page used to lose its order buttons then.
- **No more endless "Sending...".** After 15 seconds the phone says that it could not reach the bar and offers **Try again**. The
  round is saved, and it is never sent twice.
- **Typing a name for a drink** no longer gets scrambled while the page updates.
- **"Make it yours" is up to date,** also on a phone that has had the menu open for hours.
- **A shared phone is really clean after signing out.** The next guest no longer sees the last guest's drinks or name.
- **A phone that dies while sending a round** checks with the bar before it sends a changed one, and says which drinks did arrive.
- **"About the bar" on the home page** now says who runs it, and that you can ask for something that isn't on the menu.
- **Somebody else typing wrong PINs** no longer locks you out of your tab. If a PIN is locked, the message says for how long.
- **Create and Find are better at their job.** Find looks through more recipes and finds more. A drink without alcohol now has a
  few dashes of bitters in it at most. Allergies and "no ..." wishes in Create catch more, but that is **a help and not a
  guarantee**: read the recipe and the label yourself.
- **New guests share their tries on Create and Find** until the bar has made them a drink. After that they have their own.

### What the host notices

- **The phone slows down in a rush.** Rounds that didn't ring are named in the next alert, or in one called **More rounds
  waiting**, normally within 5 minutes. Every round is on the queue right away, so work from the queue on a busy night.
- **A long night doesn't use up the database any more,** or a lot less of it. Cloudflare's free plan has a daily limit, and ordering stops
  when it is reached. What to know for a very big party is under [known gaps](#known-gaps).
- **The queue is safer to tap.** The Undo bar no longer covers Start and Ready on an iPad, a finished drink can be reopened on its
  ticket for 10 minutes, and buttons pause for a moment when another device changes the same ticket.
- **Unsaved changes survive.** Signing out asks first on Party menus, Bottles and Drink of the week, and a sign-in that runs out no
  longer empties the form.
- **Small fixes on the owner pages:** the table tent warns when a party is still hidden, the shopping list lets you pick the
  section and catches up after bad store Wi-Fi, saving a bottle no longer brings back a spare you opened, and Best next bottle
  says when it has not read every recipe yet.
- **Best next bottle can suggest blanco tequila** from the bar books, and lime cordial counts once you own it.

### How to go back

This is a job for a computer that is signed in to Cloudflare. Going back takes away what the
site and the API brought in this part.

1. In the folder of this repo, run `npx wrangler deployments list`. Look for the version id that starts with `0a167a05` and copy
   the whole id.
2. Run `npx wrangler rollback <the whole id>`. That puts the site back to the version from before.
3. Do the same in the folder of [InventoryAPI](https://github.com/Sticctape/InventoryAPI), with the id that starts with
   `0b77efd1`. That puts the API back.
4. Leave D1 migration 0016 in place. The API from before runs fine with it.
5. Open `https://streeter.cc`, sign in and look at the menu and the queue.

The site and the API can go back one without the other. The creator service has its own way back, in the private runbook. **Nobody
has tried a rollback for real.** Guest ratings that were removed because they had too few votes left do not come back by themselves.

### What was tried, and what was not

All of it was tested on a computer, in Chromium with phone and iPad screen sizes, with stand-ins for Bar Assistant, the creator,
ntfy and Spotify. **Not tried by anyone when this was written:**

- the live site while signed in
- the real Safari browser, a real iPad or a real iPhone
- a real rush on the phone alerts. A made-up New Year's Eve with 40 guests and 181 rounds went well on a computer.
- going back with `wrangler rollback`
- Create and Find from the page itself since the update. On the server two drinks, one without alcohol, and one search ran with the
  real model right after the update, and all three came out right.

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
| Clearer PIN messages, and limits against abuse | 2026-12-28 | [30](https://github.com/Sticctape/sticctape.github.io/pull/30), [InventoryAPI 28](https://github.com/Sticctape/InventoryAPI/pull/28) |
| Fixes from the review of the week | 2026-12-28 | [32](https://github.com/Sticctape/sticctape.github.io/pull/32), [InventoryAPI 30](https://github.com/Sticctape/InventoryAPI/pull/30) |
| Better Create and Find, "no alcohol" | 2026-12-28 | in the creator service |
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
  ([27](https://github.com/Sticctape/sticctape.github.io/pull/27)) and removing the old Worker code
  ([20](https://github.com/Sticctape/sticctape.github.io/pull/20)). Both pull requests are still open.

## Known gaps

Worth knowing before a party. A practice round with the iPad and a couple of phones settles most of the first two.

- **Most of the signed-in pages have no record of being used on the live site.** What is on record is small: a few test orders
  and a few Create and Find runs. One of those orders, on 2026-12-21, went all the way from opening the bar to the receipt, but
  through the API and not by tapping the pages. The queue page itself, drink options, bottles, shopping list, best next bottle,
  drink of the week, party menus and the print pack were tested on local copies, nearly always with made-up data.
- **No real devices.** There is no recorded test on a real iPad or iPhone, or in Safari. The same goes for a real printer,
  scanning a printed QR code, and sending a drink link through real iMessage or Discord.
- **The nightly ratings have had nothing to do yet.** On 2026-12-28 the live site had no drinks with a thumb, so the first night that
  counts is the one after a party where three guests rated the same drink. A drink that is renamed in Bar Assistant starts over with its guest rating.
- **A very big party can still reach Cloudflare's daily database limit.** By estimate that takes about 200 rounds with two queue
  screens open in one day. Orders then stop until 7 PM Detroit time (8 PM in summer). A normal party stays well below it.
- **"Turn on alerts" for guests has no recorded test on a real phone.** The push keys it needs on the server are
  set (checked 2026-12-24). On an iPhone the button only shows once the site is added to the Home Screen and opened from there.
  My tab now tells them the steps, and it updates by itself either way, as long as the page is open.
- **If Bar Assistant is unreachable,** ordering, the menu and the queue keep working, but the Cocktails page and most drink
  pages do not. When the whole home server is off, Create, Find and the gallery stop too. The front page doesn't show that
  anything is wrong. This was tested on a computer. Nobody has switched the home server off on purpose to try it. If Bar Assistant is only slow, an older regular menu can show for about 30 seconds.
- **A new bottle from the shopping list stays off the public shelf** until you turn on "Show it on the public shelf page". The
  hint on the page only mentions the brand and size.
- **Don't rename a drink in Bar Assistant during a party.** If it was on the 86 list, guests can order it again under its new name.
- **Complete all and close** counts drinks that nobody started, and takes their pours off the bottles. **Cancel all and close**
  doesn't.
- **Things that can end up double.** The same phone alert can arrive twice when the home server is very slow. If opening a tab takes
  longer than 15 seconds and the guest tries again, an empty second tab can stay behind. A new bottle or party can be saved twice
  if the answer got lost and you save again. None of it loses an order.
- **A drink can still come twice** in one rare case: the round got no answer, the guest changed it, and the phone's clock is more than 2
  minutes fast.
- **`www.streeter.cc` shows "not found".** Only `streeter.cc` works. The QR cards and shared links use that one. The fix is a redirect
  in the Cloudflare dashboard.
- **Merging two tabs** leaves created drinks and searches with the old tab.
- **A bottle typed by brand alone on the shopping list** ("Cointreau", "Suze") lands under Mixers and gets no bottle record. Pick the
  section while you add it.
- **A bottle that is in Bar Assistant twice** only counts down when the bottle record is linked to the one that guests are offered.
- **Closing the bar and opening it again within a second** can leave "The bar is closed" on a second iPad until its next refresh.
- **Anyone can filter the library by glass and method,** also without a password, and so find out a drink's glass and method. The
  recipe itself stays hidden.
- **Some small buttons are 40 pixels tall.** 44 is easier to hit with a finger.
