# 2. Run the night

This chapter follows the night in order: get the iPad ready, open the bar, work the tickets, close the bar. If you have
never seen the site before, read it once from top to bottom, then keep the [cheat sheet](#cheat-sheet) next to the iPad.

How it works in short: guests open the menu on their phones and send a **round** of up to 6 drinks. Every round shows up
as a **ticket** on the iPad. You tap each drink through its steps, and the guest's phone follows along.

Everything from [Open the bar](#open-the-bar) to [Close the bar](#close-the-bar) happens on the iPad, on
`https://streeter.cc/queue/`, signed in with the staff or owner password. Where you need something else, the part says so.

In this chapter:

- [Get the iPad ready](#get-the-ipad-ready)
- [Open the bar](#open-the-bar)
- [Read a ticket](#read-a-ticket)
- [Make a drink: from New to Picked up](#make-a-drink-from-new-to-picked-up)
- [Several drinks at once](#several-drinks-at-once)
- [Custom requests](#custom-requests)
- [Decline or cancel a drink](#decline-or-cancel-a-drink)
- [86 a drink](#86-a-drink)
- [Drinks that are not on the menu](#drinks-that-are-not-on-the-menu)
- [Pause and resume](#pause-and-resume)
- [Bump a round to the top](#bump-a-round-to-the-top)
- [Undo and reopen](#undo-and-reopen)
- [Phone alerts when it gets busy](#phone-alerts-when-it-gets-busy)
- [The last-pour line](#the-last-pour-line)
- [Help a guest](#help-a-guest)
- [Close the bar](#close-the-bar)
- [Leave the iPad safe](#leave-the-ipad-safe)
- [Cheat sheet](#cheat-sheet)

## Get the iPad ready

**You need:** the iPad, its charger, and the staff password. The owner password works too, but the staff one is the
better pick for an iPad that sits on the bar, because it can not open the owner pages. Know the guest password too. Scanning
a card signs guests in without it, but somebody whose camera doesn't scan will ask you for it. Never give a guest the
staff password.
**Open:** `https://streeter.cc/queue/`
**When:** early on the day of the party, before the first guests come.

1. Plug the iPad in.
2. In the iPad's own settings, set Auto-Lock to Never. The queue asks the iPad to stay awake by itself, but do not count
   on that.
3. Turn the volume up.
4. Open `https://streeter.cc/queue/` in Safari. You should see **Bar staff only**. If you see the queue instead, you are
   still signed in from before. Unless you signed in earlier today, tap **Bar**, then **Sign out**, so that you can sign
   in fresh and the 24 hours start now.
5. Tap **Sign in**, type the password and tap **Sign in**. You should see **Signed in as bar staff.** or **Signed in as
   owner.**
6. Tap the big button at the bottom, **Tap to start the queue**. You should see **Queue started. New rounds will chime.**
   If the button is not there, the queue was already started on this page. Go on with the next step.
7. Look at the word near the top right. It should say **Live**. **Polling** is fine too: everything works, new rounds
   just show up a few seconds later. If it stays on **Reconnecting** or **Offline**, see
   [chapter 8](08-when-something-goes-wrong.md#the-queue-has-lost-its-connection).
8. Tap **Bar** at the top right, then **Test chime**. You should hear two soft bells.
9. Close the box with the x in its corner.
10. Sign in the phones you use for the bar too, and leave the iPad and the phones signed in for the night.

### Good to know

- A staff or owner sign-in lasts 24 hours from the moment you type the password. Using the queue does not make it longer.
  Sign in on the day itself, so it does not run out in the middle of the party.
- Why early: if somebody hammers the sign-in box with a script on the house Wi-Fi, signing in can be blocked for everybody
  in the house. Whoever is signed in already keeps working.
- After you reload the page, tap **Tap to start the queue** again. Browsers only allow sound after a tap.
- **Bar** on the queue opens the **Bar controls** box. Opening, closing, pausing, the 86 list and signing out are all in
  there. The switch for off-menu drinks is too. If you are signed in as bar staff, the other pages of the site have a **Bar** button too, but that one is only
  your account menu. If you can't find **Open the bar** or **Close the bar** after tapping **Bar**, you are not on the
  queue: tap **Bar queue** in that menu.
- The logo at the top left leaves the queue. If you tap it by accident, open `https://streeter.cc/queue/` again. Nothing
  is lost.
- You can add the page to the iPad's Home Screen from Safari's share menu. It shows up as **Bar Queue**.
- Two devices can run the queue at the same time. Both stay up to date.

## Open the bar

**You need:** the iPad, signed in on the queue.

1. If tonight is a party, switch its menu on first. That needs the owner password and is in
   [chapter 1](01-set-up-a-party.md#switch-it-on).
2. On the queue you should see **The bar is closed**. Tap **Open the bar**.
3. You should see **The bar is open. Guests can order.** and then **No drinks waiting**.
4. Check one phone: `https://streeter.cc/menu/` should now offer **Sign in to order**, or **Add to round** if that phone
   is signed in.

### Good to know

- Opening starts a new night. The 86 list and any pause from last time are cleared.
- Tapping **Open the bar** twice, or on two devices, does no harm.
- If you close the bar and open it again within a second, a second iPad can keep saying **The bar is closed** for a
  moment. It catches up by itself within about half a minute, or sooner if you reload the page there.
- If nothing happens for 4 hours, the bar closes itself. Any drinks still open are cancelled.

## Read a ticket

A new round chimes and shows a message such as **New round from Sam #K7QD: 2 drinks**. The new ticket stays lit up for a
few seconds. Bumped-up rounds are on top, then the oldest first.

On the ticket, from top to bottom:

| What you see | What it means |
| --- | --- |
| A name and a code, like **Sam #K7QD** | Whose tab it is. The code is there because two guests can have the same name. |
| **3 drinks tonight - round at 9:12 PM** | How many drinks that tab has ordered tonight, including the ones you still have to make, and when this round came in. Declined and cancelled drinks do not count. |
| **Bump up** | Moves the round to the top. |
| The drink's name | What to make. |
| **New**, **Making**, **Asked guest** or **Ready** | Where the drink is. |
| A timer | How long ago it was ordered. It turns amber at 8 minutes and red at 15. |
| **for Alex** | The drink is for somebody else on the same tab. |
| Bold lines such as **Less sweet**, **Stronger**, **Lighter**, or one bottle **instead of** another | Changes the guest picked. Make the drink that way. [Chapter 5](05-drink-options.md) explains them. |
| A box with text | A note from the guest. |
| **Custom** | Not on the menu. The request is under it. |
| **Avoid:** in red | An allergy or something they do not want. Read this before you pour. |
| **Off menu** | Not on tonight's menu, but the bar can make it. **More**, then **Recipe** shows how. See [Drinks that are not on the menu](#drinks-that-are-not-on-the-menu). |
| **86 tonight** | You put this drink on the 86 list after they ordered it. |

The numbers at the top of the page count your drinks: **new**, **asked**, **making** and **ready**.

## Make a drink: from New to Picked up

**You need:** the iPad, signed in, with the bar open.

1. A drink comes in as **New**. When you begin on it, tap **Start**. It changes to **Making**.
2. Make the drink.
3. Put it on the bar and tap **Ready**. It changes to **Ready**, and the guest's phone tells them to come and get it.
4. When they have taken it, tap **Picked up**. If there is more on the ticket, the drink moves to a small line at the
   bottom, such as **Negroni: Done**, with a **Reopen** button next to it for 10 minutes.
5. When every drink on the ticket is finished, the ticket says **Round done** and moves to **Finished tonight** at the
   bottom of the page.

### What you tap, what the guest sees

| You tap | On your ticket | On the guest's **My tab** page |
| --- | --- | --- |
| Nothing yet | **New** | **Received** |
| **Start** | **Making** | **In the works** |
| **Ready** | **Ready** | **Ready - come grab it** |
| **Picked up** | **Done** | **Enjoyed**, while the rest of the round is still on the way. After that the drink moves to their history, and the heading of the night counts it, for example **1 enjoyed**. |
| **Ask the guest** | **Asked guest** | **Bartender has a question**, with a box to answer |
| **Decline** | **Declined** | **Declined**, with your reason |
| **Cancel drink** | **Cancelled** | **Cancelled**, with **Cancelled by the bar** |

### Good to know

- The next button is locked for about a second after each tap, so a wet double tap does not skip a step.
- When another device changes a ticket, **Start**, **Ready**, **Picked up** and **Reopen** on that ticket turn grey for
  about a second, so your tap can not land on the wrong step. With several quick changes it can take up to three seconds.
- A drink that stays on **Ready** for 30 minutes finishes by itself.
- If nobody comes for a drink, tap **More** on it and then **No-show**.
- The guest's page updates by itself. If they tapped **Turn on alerts** on **My tab**, their phone also buzzes when the
  drink is ready, even with the page closed. On an iPhone that takes a few more steps: they set a PIN under **Tab Options**,
  add the site to their Home Screen, sign in there and open their tab with its code and PIN. **My tab** tells them so.
  Guests without alerts have to keep the page open, or you call their name.
- **Ready** is also the moment the drink's pours come off your bottle levels, if you keep count of bottles.

## Several drinks at once

When two or more drinks on one ticket are at the same step, one button appears that moves them all.

1. Tap **Start all 3** when you begin on the whole round. The number is the number of drinks.
2. Tap **All 3 ready** when they are on the bar.
3. Tap **All 3 picked up** when they are gone.

You can still tap single drinks. That is handy when one of them takes longer. If you tapped the big button by mistake,
**Undo** puts all of them back.

## Custom requests

A drink marked **Custom** is a guest asking for something that is not on the menu. You see what they picked:
**No alcohol** if they switched that on, a base spirit or **Bartender's choice**, a few taste words, how strong, what
they wrote, and what to **Avoid**. **No alcohol** is a small label like the others, not a red line, so look for it before
you pour.

### Make it and write down what it was

1. Read the request, and the red **Avoid:** line if there is one.
2. If something is not clear, ask first (next part). Otherwise tap **Start** and make it.
3. Tap **More** on the drink, then **What I made**.
4. Type in the box **Pick a bar cocktail or type a name**. If it is a drink from the library, pick it from the list, and
   the box says **Linked to the bar recipe.** If you made something up, type any name.
5. Tap **Save**. You should see **Saved:** and the name.
6. Tap **Ready**, then **Picked up**, like any other drink.

If you forgot, open **Finished tonight** at the bottom and tap **What I made** there. The drink only shows up there once the
whole round is done.

### Ask the guest a question

1. Tap **More** on the drink, then **Ask the guest**.
2. Tap one of the ready-made questions (**Substitute OK?**, **Sweeter or drier?**, **Shaken or stirred?**, **Come to the
   bar**), or type your own under **Question**.
3. Tap **Send question**. You should see **Question sent to** and their name. The drink now says **Asked guest** and
   **Waiting for the guest to reply.**
4. When they answer, the iPad gives one bell and shows the answer. The drink goes back to **New**, with the whole
   conversation on the ticket.
5. If they do not answer, go and ask them, or tap **Start anyway**.

### Good to know

- You can only ask questions about custom requests, not about drinks from the menu.
- A guest can have one custom request open at a time.
- What you type under **What I made** shows up in the guest's history. It also decides which pours come off your bottles:
  only a drink that is linked to a bar recipe counts.
- Signed in as the owner, you also see **Save to Bar Assistant** next to finished customs. It is meant to make a draft
  recipe for later, but it is not set up yet. For now it says **Saving to Bar Assistant is not set up yet: the API needs a
  BA write token.** That does not affect the night.

## Decline or cancel a drink

Use **Decline** when you can not or will not make it, because the guest gets to read why. Use **Cancel drink** when it was
a mistake or the guest told you they changed their mind.

**To decline:**

1. Tap **More** on the drink, then **Decline**.
2. Tap a reason (**Out of an ingredient**, **Just ran out**, **Bar is closing up**, **Come chat with us**), or type one
   under **Reason the guest will see**.
3. If nobody else should order it tonight, turn on **Also 86 this drink for tonight**.
4. Tap **Decline**.

**To cancel:**

1. Tap **More** on the drink, then **Cancel drink**.
2. A box asks **Cancel this drink?** Tap **Cancel drink**, or **Keep it** to go back.

### Good to know

- A drink that is **Ready** can not be cancelled, only declined or marked **No-show**.
- Guests can cancel their own drink until you tap **Start**. You then see a message that they cancelled it.
- Both can be undone. See [Undo and reopen](#undo-and-reopen). If you also put the drink on the 86 list, undoing the
  decline does not take it off again. Tap **86** and switch it off there.

## 86 a drink

"86" is bar talk for "we are out of it". The drink stays on the menu, marked **Out tonight**, and nobody can order it.

1. Tap **86** at the top of the queue. You should see the box **86 a drink**.
2. Type in **Find a drink**, or scroll.
3. Tap the drink to switch it on. It gets an **86** mark and jumps to the top of the list.
4. Tap **Done**. The number on the **86** button is how many drinks are out.

To bring a drink back, do the same and switch it off again.

### Good to know

- The quick way from a ticket: **More**, then **86 this drink**.
- Drinks that were already ordered are not touched. Make them, or decline them.
- Only this one drink is out. If you ran out of a bottle, 86 every drink that uses it.
- The list shows tonight's menu. To 86 a drink that is not on it, type its name in **Find a drink**. That works while
  off-menu drinks are switched on.
- If you keep your bottles in [Bottles and stock](03-bottles-and-stock.md), the owner can set a finished one to **Empty** there.
  Off-menu drinks that need it then stop right away. That takes the owner password and a bottle that is linked to its
  ingredient, with no spare and no second bottle left. Drinks on tonight's menu do not stop, so 86 those.
- Don't rename a drink in Bar Assistant during the night. If it was on the 86 list, guests can order it again under its new
  name.
- The list is cleared the next time you open the bar.
- The **86** and **Pause** buttons are only there while the bar is open. If you know before the party that something is
  out, tap **Open the bar** first and then 86 the drink right away.

## Drinks that are not on the menu

Guests can order any drink the bar can make, not just tonight's menu. The menu still comes first. Below it is a card,
**Everything we can make**, that opens the library. Every drink there with all its bottles in stock has **Add to round**.

You need nothing for this. It is on until somebody switches it off, and it stays the way you leave it, also on the next
night.

**To switch it off, or on again:**

1. On the queue, tap **Bar**.
2. Under **Off-menu drinks**, tap **Switch off**. You should see **Off: tonight's menu only**.
3. To switch it on again, tap **Switch on** in the same place.

**To see how a drink is made:** tap **More** on it, then **Recipe**. What the guest changed or wrote is on top. The queue keeps
running behind it, and if the drink is cancelled meanwhile, the box says so. Tap **Done** to go back.

### Good to know

- Switching it off does not touch drinks that are already on the queue.
- A phone that has the library open can show the old buttons for up to a minute. An order from it is refused, and the
  guest is told which drink it is.
- "Can make" comes from the stock in Bar Assistant, minus the bottles that are empty in
  [Bottles and stock](03-bottles-and-stock.md). It is only as good as those two. An empty bottle and a switch on the
  [Stock page](03-bottles-and-stock.md#mark-things-in-or-out-of-stock) count at once. A change in Bar Assistant itself takes about
  five minutes, and sometimes one more reload.
- When something runs out, staff can switch it out on the Stock page (**Stock** in the row of links at the top). That takes its
  drinks off the full list. It doesn't touch tonight's menu, so 86 those drinks as well.
- A general entry in Bar Assistant, such as **Gin**, counts as gone when the last gin on the Bottles page is empty, even if it is
  still in stock there. Opened a new one? Add it to the Bottles page, or tap its level there.
- A bottle is also empty when the countdown gets to zero, and that is an estimate. If guests can't order a drink you can still
  make, the owner taps the right level on the Bottles page and it is back.
- Limes, eggs and syrups are on the Stock page too, and only as right as somebody keeps them.
- Guests can leave a note, but **Make it yours** is only for tonight's menu.
- A [kiosk tablet](09-kiosk-tablet.md) only offers tonight's menu.

## Pause and resume

Pause when you are drowning, on a break, or at last call. Nobody can send a new round. Drinks already on the queue carry
on, and the guests see your message.

1. Tap **Pause** at the top.
2. Tap a message (**Back in 10**, **Last call**, **On a break**), or type your own under **Message for guests
   (optional)**.
3. Tap **Pause**. You should see **Ordering paused.** across the top.
4. When you are ready again, tap **Resume ordering**. You should see **Ordering is back on.**

A pause has no timer. **Back in 10** is only a message, so you have to resume by hand. Guests who were putting a round
together keep it on their phone and can send it once you resume.

## Bump a round to the top

1. Tap **Bump up** on the ticket. The button changes to **Priority on** and the ticket jumps to the top.
2. Tap **Priority on** to put it back in line.

The guest does not see this.

## Undo and reopen

**Right after a tap:** a small bar appears with what you just did and an **Undo** button. On an iPad it sits at the bottom
left, away from **Start** and **Ready**. On a phone it goes across the bottom. It stays for 10 seconds.

1. Tap **Undo**. The button is grey for the first second, so that a quick tap on a ticket does not hit it by accident. You
   should see **Undone:** and the step the drink is back on.

If you tap quickly, up to three of these bars stack up, one for each thing you did.

**A step back, any time before the drink is finished:**

1. Tap **More** on the drink.
2. Tap **Back to new** or **Back to making**.

**After a drink was finished, declined or cancelled:**

1. If another drink of the same round is still open, look at the bottom of its ticket. The drink has a small line there,
   such as **Negroni: Done**. Tap **Reopen** next to it.
2. If the whole round is done, scroll down, tap **Finished tonight**, find the drink and tap **Reopen** there.
3. A finished drink goes back to **Ready**. A declined or cancelled one goes back to **New**.

### Good to know

- **Reopen** is there for 10 minutes, and only while the bar is still open. After that, ask the guest to order it again.
- **Finished tonight** shows the last 30 rounds.
- **Undo** works for drink steps, **Bump up** and the 86 list. It does not work for a question you sent, a pause, or
  opening and closing the bar.
- If someone else changed the same drink on another device, you see **updated by someone else. Check it and try again.**
  Look at the drink and tap again.

## Phone alerts when it gets busy

This part is for whoever has the phone that gets an alert for new rounds. That is set up once, on the owner's phone.

**The queue always has every round, right away.** The phone is only an extra nudge. When it is busy, look at the iPad and
not at the phone.

On a normal night every round gives one alert called **New round**, with the guest's name, the tab code and the drinks. A
round with a custom request says **New round - custom request**. When a lot comes in at once, the site holds some alerts
back, so the phone doesn't buzz all night and the daily allowance of the alert service doesn't run out:

| What happens | What the phone does |
| --- | --- |
| One tab sends many rounds in a row | It buzzes for the first 3 in 10 minutes, and for at most 8 in an hour. |
| Everybody orders at once | It buzzes for the first 12 rounds in 5 minutes. |
| Lots of tabs that have not been served a drink yet | It buzzes for 36 of their rounds in an hour, and for 90 in a day. Once a guest has been served, this one no longer counts for them. |
| More than 165 alerts in 24 hours | At most one alert every 4.5 minutes. After 215, one an hour. Every alert then says so and ends with **Every order is in the queue.** |

A round that was held back is not forgotten. The next alert names it after **Also waiting:**, or you get one called **More
rounds waiting**, normally within about 5 minutes. Both give the guest's name and tab code, not the drinks. Look those up in
the queue. A round is left out once none of its drinks is on **New** anymore, because the bar already started them or the
guest cancelled.

### Good to know

- The 24 hours roll on, so a very busy evening can still slow the alerts down the next day.
- If an alert could not be sent, because the homelab or the internet was down, the round is named in **More rounds
  waiting** once alerts work again, for up to 6 hours.
- If the homelab answers very slowly, the same alert can arrive more than once. The round is still in the queue only once.
- No alerts at all? See [chapter 8](08-when-something-goes-wrong.md#no-phone-alert-for-a-new-round).

## The last-pour line

A line can appear at the top, such as **Last pour of Campari.** or **Rye should be empty.** It means that, going by the
drinks you marked **Ready**, there is one pour or less left (60 ml or under).

1. Look at the bottle.
2. If it really is empty, open the next one, or [86 the drinks](#86-a-drink) that need it.
3. Tap **Got it** to put the line away. It comes back when it has something new to say.

### Good to know

- It is an estimate. It never blocks a drink on tonight's menu. [Off-menu drinks](#drinks-that-are-not-on-the-menu) do stop
  when the last bottle they need gets to zero. If the bottle and the line disagree, believe the bottle, and have the owner
  tap the right level on the Bottles page.
- It only knows bottles that have a level and a linked ingredient. [Chapter 3](03-bottles-and-stock.md) explains how to
  set that up, and how to correct the levels the next day.
- It waits until you have not touched the screen for 3 seconds, so tickets do not move under your finger.

## Help a guest

### They ask how to order

**You need:** the guest's phone and a QR card. The bar has to be open.

1. Have them scan the QR card with their camera and open the link. They see tonight's menu and **Signed in as guest.**
2. If they can't scan, or the card is an old one that asks for a password: they open `https://streeter.cc/menu/`, tap
   **Sign in to order**, type the guest password and tap **Sign in**.
3. They tap **Add to round** on a drink.
4. They tap **Review and send** at the bottom, then **Send round of 1 to the bar**. The number is the number of drinks.
5. The first time, the site asks for a name. They type it under **Your name** and tap **Open my tab**. The PIN is
   optional. The round is then sent by itself.
6. They should see **Sent to the bar**.

If their phone can not reach the bar, it gives up after 15 seconds and says **We could not reach the bar. Your round is
saved - tap Try again. It will not be sent twice.** That is true, so they can tap **Try again** as often as they like. If
it was opening the tab that took so long, an empty second tab with the same name can be left behind. It does no harm, and
the owner can delete it on `https://streeter.cc/stats/` under **Tabs**.

### They can not create or find a drink

A new guest can see **New guests have used up today's tries. Once the bar has made you a drink, you get your own.** or **The
creator is busy with new guests.** on the pages where they look up or make up a cocktail. All guests who have not had a
drink yet share one set of tries. The second message goes away by itself after a few minutes. If they do not want to wait,
or if they see the first one:

1. Have them order a drink from the menu, and make it.
2. Tap **Ready** on it. From then on they have their own tries.

### They do not have a phone, or the battery is dead

**You need:** your own phone, signed in. Any of the passwords works, the staff one too.

1. Open `https://streeter.cc/menu/` and tap **Add to round** on their drink.
2. Tap **Review and send**.
3. Type their name in the **For** box next to the drink.
4. Tap **Send round of 1 to the bar**. The first time, the site asks you to start a tab. Type your own name there, not the
   guest's, and tap **Open my tab**. The round is then sent by itself.
5. On the ticket you see your name at the top, and **for** and their name at the drink.

### Their tab is gone from their phone, or they have a new phone

A tab is a guest's list of drinks. It lives on the phone it was started on. If they set a PIN, they can open it again
themselves.

**You need:** the guest's phone, signed in with the guest password.

1. On their phone, open `https://streeter.cc/orders/`. This is the **My tab** page.
2. Tap **Open an existing tab**.
3. Type the **Tab code** (four characters, like K7QD) and the **PIN**. If they do not know the code, look at one of their
   tickets, or open **Finished tonight** at the bottom of the queue. It is next to their name on every drink. The owner
   can also find it on `https://streeter.cc/stats/` under **Tabs**.
4. Tap **Open my tab**. You should see **Welcome back** and their name.

**If they never set a PIN, or forgot it,** they start a new tab and the owner moves the old one into it. If you only have
the staff password, do steps 1 and 2, and write down their name and the new code. They can order on the new tab right
away. The owner can do the rest later, even the next day.

**You need:** the guest's phone, and from step 3 on the owner password on your own phone or laptop.

1. Let the guest start a new tab. On **My tab** they tap **Start a tab**, type their name and tap **Open my tab**.
2. Have them open **Tab Options** on that page and read you the new code.
3. On your device, open `https://streeter.cc/stats/` and find the **Tabs** heading.
4. Search for the guest's name and find the row of the **old** tab. Check the code.
5. Tap **Merge** on the old tab.
6. In the box **Merge tab**, search for the **new** tab and tap it. Read the line under it: it says which tab moves into
   which.
7. Tap **Merge**. You should see a message that starts with **Merged**.
8. The guest's phone now shows their old drinks too. Ask them to set a PIN: **My tab**, **Tab Options**, **Set PIN**.

Get the direction right. The old tab is deleted, and a merge can not be undone. Drinks the guest created or looked up with
**Find** do not move along. Only what they ordered does.

If the old phone was **lost or stolen**, read
[the guest lost their phone](08-when-something-goes-wrong.md#a-guest-lost-their-phone) first, because a merge has a catch
there.

### They typed the wrong PIN too often, can not sign in, or can not order

- Wrong PIN: the message on their phone says how long it is locked. For one tab that is an hour. If it says **Too many wrong
  PINs from this network**, PINs are off on the house Wi-Fi for up to a day. The steps are in
  [chapter 8](08-when-something-goes-wrong.md#a-guest-is-locked-out-of-their-tab).
- [They can not sign in](08-when-something-goes-wrong.md#a-guest-cant-sign-in).
- [They can not order](08-when-something-goes-wrong.md#a-guest-cant-order).

## Close the bar

**You need:** the iPad, signed in on the queue.

1. For last call, tap **Pause**, then **Last call**, then **Pause**. Finish the tickets that are left.
2. Tap **Bar**, then **Close the bar**.
3. If no drinks are open, a box asks **Close the bar?** Tap **Close the bar**.
4. If drinks are still open, the box tells you how many and gives you three buttons:
   - **Complete all and close** - they were made and drunk. They go into the guests' history as enjoyed. This also counts
     drinks nobody started, and takes their pours off your bottles.
   - **Cancel all and close** - they were never made. Guests see **Bar closed**.
   - **Keep the bar open** - go back and finish them.

   Choose with care. Once the bar is closed, no drink of that night can be undone or reopened.
5. You should see **The bar is closed.**
6. If a party menu is on, you can leave it: a party with a date switches itself off the morning after its last day. To do it now, or for a
   party without a date, you need the owner password: [chapter 1](01-set-up-a-party.md#switch-it-off).

If you open the bar again later the same night, that counts as a new night. The 86 list starts empty.

## Leave the iPad safe

**You need:** the iPad.

1. On the queue, tap **Bar**, then **Sign out**.
2. If it asks **Also forget your tab on this phone?**, someone ordered from this iPad. Tap **Forget my tab**, unless it is
   your own tab and you want to keep it there. The box says if the tab has a PIN. Without a PIN the tab can't be opened
   again after you forget it.
3. You should see **Signed out.** and then **Bar staff only**.
4. Set Auto-Lock back to what it was in the iPad's settings, and lock the iPad.

If you skip this, anyone who picks up the iPad can work the queue until the sign-in runs out after 24 hours.

## Cheat sheet

Print this part and keep it next to the iPad. On a computer: select it, open the print box, and choose to print only the
selection.

**Start of the night** (`https://streeter.cc/queue/`, staff password)

1. Plug in, volume up, Auto-Lock on Never.
2. Sign in early, the bar's phones too, and stay signed in. Then **Tap to start the queue**.
3. **Bar**, then **Test chime**.
4. Party tonight? Owner switches it on at `https://streeter.cc/parties/`.
5. **Open the bar**.

**Every drink**

| Drink says | Tap | Then |
| --- | --- | --- |
| **New** | **Start** | make it |
| **Making** | **Ready** | the guest gets told |
| **Ready** | **Picked up** | done |

**When something comes up**

| I want to | Tap |
| --- | --- |
| Move a whole round at once | **Start all**, **All ready**, **All picked up** (with the number of drinks) |
| Fix a wrong tap | **Undo** at the bottom left, within 10 seconds |
| Go one step back | **More**, **Back to new** or **Back to making** |
| Bring back a finished drink | **Reopen** at the bottom of its ticket. Whole round done? **Finished tonight**, **Reopen**. Within 10 minutes and before you close the bar |
| Ask about a custom drink | **More**, **Ask the guest** |
| Write down what a custom was | **More**, **What I made** |
| Say no, with a reason | **More**, **Decline** |
| Drop a drink | **More**, **Cancel drink** |
| Mark a drink nobody came for | **More**, **No-show** |
| Take a drink off for tonight | **86**, tap the drink, **Done** |
| Only take orders from tonight's menu | **Bar**, **Off-menu drinks**, **Switch off** |
| See how a drink is made | **More**, **Recipe** |
| Get a breather | **Pause**, pick a message, **Pause** |
| Take orders again | **Resume ordering** |
| Do one round first | **Bump up** |
| Put away the last-pour line | **Got it** |

**Always read the red "Avoid:" line, and look for "No alcohol", before you pour.**

**The queue always has every round, even when the phone stays quiet.**

**The word at the top right:** **Live** or **Polling** is fine. **Reconnecting** or **Offline**: tap **Retry now** and
check the Wi-Fi.

**End of the night**

1. **Pause**, **Last call**, **Pause**. Finish the tickets.
2. **Bar**, **Close the bar**.
3. Party without a date? Owner switches it off at `https://streeter.cc/parties/`. One with a date goes off by itself.
4. **Bar**, **Sign out**.

## Not tried yet

These were tested with automated checks and in browsers on a computer, but never on the live site or a real device, as far
as the records show. As of 2026-12-28:

- Working the queue signed in on the live site, from opening to closing the bar.
- The queue in the real Safari browser, and on a real iPad held upright or sideways. That includes the place of the **Undo**
  bar.
- The phone alerts in a real rush. Holding alerts back was only tested on a computer.
- The chime on a real iPad. It is built to sound with the silent switch on, and it may stop music that plays from the same
  iPad.
- The iPad staying awake by itself. This is why the guide says to set Auto-Lock to Never. One of the project's own notes
  says a security setting on the site may block it.
- The queue catching up after the iPad was asleep for a while.
- Alerts on a real guest phone. The server side is set up (checked 2026-12-24), but there is no record of anyone seeing
  one arrive.
- **Save to Bar Assistant**. It can not work yet, because its token is not set on the server.
- Merging tabs on the live site.

---

Next: [3. Bottles and stock](03-bottles-and-stock.md) | [Back to the start of the guide](README.md)
