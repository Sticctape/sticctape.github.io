# 8. When something goes wrong

Find your problem in the list, jump to it, and do the steps in order. Stop as soon as it works again.

Three things to know before you start:

- **A reload is safe on the iPad.** The orders are not stored on the iPad, so reloading the queue loses nothing. Tap
  **Tap to start the queue** again afterwards.
- **A reload is fine on a guest's phone too**, as long as it has internet. The round they were putting together stays on the
  phone.
- **You can always run the bar by voice.** Nothing on this site is needed to pour a drink.

Some fixes need a computer and commands. Those are in **the runbook**, a separate private document that Cody has. This
chapter tells you when you have reached that point.

## Find your problem

| What you see or hear | Go to |
| --- | --- |
| "The password does not work" | [A guest can't sign in](#a-guest-cant-sign-in) |
| "It won't open my tab" or "too many wrong PINs" | [A guest is locked out of their tab](#a-guest-is-locked-out-of-their-tab) |
| "I lost my phone" | [A guest lost their phone](#a-guest-lost-their-phone) |
| "I can't send my round" | [A guest can't order](#a-guest-cant-order) |
| The button stays on **Sending...** | [It hangs on "Sending..."](#it-hangs-on-sending) |
| "My phone did not tell me it was ready" | [A guest gets no alert](#a-guest-gets-no-alert) |
| Somebody is ordering nonsense | [A guest is misbehaving](#a-guest-is-misbehaving) |
| **Reconnecting**, **Offline** or **Polling** on the queue | [The queue has lost its connection](#the-queue-has-lost-its-connection) |
| New rounds come in without a sound | [No chime](#no-chime) |
| The iPad goes dark | [The iPad falls asleep](#the-ipad-falls-asleep) |
| Your phone does not buzz for every new round, or not at all | [No phone alert for a new round](#no-phone-alert-for-a-new-round) |
| The last-pour line or a bottle level is wrong | [The bottle countdown is wrong](#the-bottle-countdown-is-wrong) |
| A drink is not on the menu | [A drink is missing from the menu](#a-drink-is-missing-from-the-menu) |
| The party or season is on but guests see something else, or the other way around | [The wrong menu is showing](#the-wrong-menu-is-showing) |
| **Bar status unavailable right now** on the front page | [Bar status unavailable right now](#bar-status-unavailable-right-now) |
| Several things broke at once | [Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down) |
| **Create** or **Find** does nothing | [Create or Find does not answer](#create-or-find-does-not-answer) |
| "New guests have used up today's tries" | [Create or Find does not answer](#create-or-find-does-not-answer) |
| Paper comes out wrong | [Prints look wrong](#prints-look-wrong) |
| You want something gone for tonight | [Switch something off for the night](#switch-something-off-for-the-night) |

## A guest can't sign in

**You need:** the guest password, a QR card, and the guest's phone.

Scanning a QR card is the quickest way in: it signs the phone in without a password.

| The phone says | What it means | What to do |
| --- | --- | --- |
| **That password did not work. Try again.** | A typo, or an old password. | Steps 1 to 4 below. |
| **This card can't sign you in any more. Type the password, or ask at the bar.** | The card is from before somebody made a new code or changed the guest password, or signing in by scanning is switched off, for every card or only for the wooden menu. | Type the guest password. For the next guests, open the print page as the owner and tap **QR cards**: tap **Switch on** if the box says **Scanning asks for the password**. Tap **Switch on the wooden menu** if it was the wooden menu or a card from New Year's Eve 2026. Else print new cards. |
| **Enter the password.** | The box was empty. | Type it again. |
| **Too many attempts, try again in a minute** | There were more than 60 tries in a minute from your house. Everybody on your Wi-Fi counts together. Scans and typed passwords are counted apart. | Try the other way in, or wait one minute. If it keeps coming back, see the note below the steps. |
| **Your browser would not save the sign-in. Allow cookies for this site or free up some space, then try again.** | The password was right, but the browser refuses to keep it. That happens when the browser blocks cookies for this site or the phone is full. | Allow cookies for the site, or free up some space, then try again. |
| **... Reload this page or scan the card again.** | The card is fine, but signing in with it did not go through. The first half of the message says why. | Reload the page. It tries the same card again. |
| **We could not reach the bar. Check your connection and try again.** | The phone has no internet. | Check the Wi-Fi, or switch to mobile data. |
| **The bar is having trouble right now. Try again shortly.** | The site itself has a problem. | Try again after a minute. If it stays for everybody, use the runbook. |
| **Your session has ended. Please sign in again.** | The sign-in ran out. Guest sign-ins last 8 hours. | Sign in again. The tab and the round are still there. |

1. Type the password yourself on their phone. Capital letters matter. Spaces before and after it do not.
2. Try the same password on your own phone in a private browser window. If it works there, it was a typo.
3. Check the printed card. The print page prints whatever was typed in, also when it was wrong.
4. If the guest password does not work anywhere, it was changed. Setting a new one needs the runbook. For tonight you can
   order for them from your own phone:
   [They do not have a phone](02-run-the-night.md#they-do-not-have-a-phone-or-the-battery-is-dead).

Do not type the staff or owner password on a guest's phone. It stays signed in for 24 hours.

**"Too many attempts" that does not go away** means that something on your Wi-Fi keeps trying passwords. It blocks typing a
password for everybody in the house while it runs, also on the bar's iPad. Guests can still get in by scanning a card, and
whoever is signed in already keeps working. That is why the bar's iPad and phones should be signed in early and stay signed
in. Typing the password works over mobile data.

## A guest is locked out of their tab

This is about the 4 digit PIN that opens a tab on another phone. It is not the password. The message on the phone tells you
what is going on, so read it first:

| The phone says | What it means | What to do |
| --- | --- | --- |
| **That code and PIN do not match a tab. Check both and try again.** | Wrong code, wrong PIN, or the tab never had a PIN. | Check the code. It is on the guest's tickets. |
| **Too many wrong PINs for this tab. Try again in an hour or ask the bartender.** | This tab is locked for an hour. Either this phone typed 5 wrong PINs for it, or all phones together typed 10. | Steps 1, 2 and 4 below. |
| **Too many wrong PINs from this network. PINs are off here for up to a day: start a new tab, or ask the bartender.** | 100 wrong PINs came from your house within 24 hours, over all tabs together. | Steps 1, 3 and 4 below. |
| **Too many attempts, try again in a minute** | More than 6 tries in a minute from this phone, or more than 20 from your Wi-Fi. This is not a lock. | Wait one minute. |
| **This tab has been closed by the bar. Talk to the bartender.** | The tab was banned. | See [A guest is misbehaving](#a-guest-is-misbehaving). |
| **Your sign-in ended. Close this, scan the card at the bar again or sign in with the guest password, and try once more.** | The sign-in ran out in the meantime. | Do what it says. |

**What to do now:**

1. Do they still have the old phone? The tab still works there. A lock only stops opening it on a new phone. On the old
   phone they can open **My tab**, then **Tab Options**, and tap **Change PIN**. The old PIN is not asked for.
2. For the one-hour lock, wait the hour, then try again with the right PIN. If somebody else typed the wrong PINs, the owner
   of the tab does not have to wait: on their own phone it still works, until there are 10 wrong ones in total.
3. For the lock on your network, turn the Wi-Fi off on the phone and try again on mobile data. That counts as a different
   connection.
4. If they do not want to wait, or do not know the PIN: let them start a new tab and merge the old one into it.
   [Chapter 2 has the steps](02-run-the-night.md#their-tab-is-gone-from-their-phone-or-they-have-a-new-phone).

There is no button that lifts a lock or shows a PIN, not even for the owner. If it really has to be lifted, that needs the
runbook. Trying again while it is locked does not make it longer.

## A guest lost their phone

What is on the lost phone: their tab, with their name and the drinks they had. No payment details, because there are none.
Whoever has the phone can order on that tab until the sign-in runs out: 8 hours after a guest signed in, 7 days for a
friend of the bar.

**You need:** the guest's new or borrowed phone, and for steps 2 to 4 the owner password on your own device.

1. **They know their tab code and PIN:** on the other phone sign in, open `https://streeter.cc/orders/`, tap **Open an
   existing tab**, and type both. You can read the code on one of their tickets, or next
   to their name under **Finished tonight** on the queue. Done, unless the phone was stolen.
2. **The phone is just gone, dead or at home, and they have no PIN:** let them start a new tab and merge the old one into
   it. [The steps are in chapter 2](02-run-the-night.md#their-tab-is-gone-from-their-phone-or-they-have-a-new-phone).
3. **The phone was stolen, or you do not trust who has it: do not merge.** A merge also moves the old phone's access, so
   the old phone would open the new tab as well. Let them start a new tab, then open `https://streeter.cc/stats/`, find
   the **old** tab under **Tabs** and tap **Ban**, then **Ban tab**. The old phone can no longer order or see the tab. The
   old drinks stay on the old tab.
4. Look at the queue. If the old phone sent drinks that nobody wants, tap **More**, then **Cancel drink** on each.

Changing the PIN does not throw the old phone out.

## A guest can't order

| The phone says or shows | What it means | What to do |
| --- | --- | --- |
| **Closed.** on the menu, or **The bar is closed** | Nobody opened the bar, or it closed itself after 4 quiet hours. | On the queue tap **Open the bar**. If it is open and the phone still says closed after a minute, check the phone's internet and reload the page. |
| **Orders are paused.** | Somebody paused ordering. | On the queue tap **Resume ordering**. |
| **Just a preview for now.**, **Not on tonight.** or **This party is over.** | They are looking at a party or a season that is not on. | Tap **Tonight's menu** on their phone, or [switch it on](01-set-up-a-party.md#switch-it-on). |
| **Sign in to order** | They are not signed in. | Sign in with the guest password. |
| **Out tonight** | The drink is on the 86 list. | Pick another, or take it off the list on the queue under **86**. |
| A drink **just ran out or came off the menu** | It was put on the 86 list, or the menu changed. For a drink that is not on tonight's menu it can also be that [off-menu drinks](02-run-the-night.md#drinks-that-are-not-on-the-menu) were switched off, or that a bottle for it is empty. The message names the drink. | Tap **Remove it and send the rest**. |
| **Not on the shelf** in the library | The bar can't make it: something for it is out in Bar Assistant, or empty on the Bottles page. | Is the bottle there? Switch it in on the [Stock page](03-bottles-and-stock.md#mark-things-in-or-out-of-stock), or have the owner tap the right level on the Bottles page. |
| A drink **can't be changed like that anymore** | A bottle or change they picked is no longer offered, or you switched changes off. | Tap **Drop that change and send**, or pick another drink. |
| **One custom request at a time.** | Their last custom is not finished. | Finish it on the queue first. |
| **You already have 8 drinks on the way**, or a message that says how many more they can add for now | A tab can have 8 open drinks. | Mark the finished ones **Picked up**. |
| **A round is up to 6 drinks.** | The round is full. | Send it, then start another. |
| **Slow down - too many orders, try again in a minute** | More than 6 rounds in a minute from one tab. If a guest has not been served yet, it can also be more than 60 rounds in a minute from the whole house. | Wait a minute. |
| **We could not reach the bar. Your round is saved - tap Try again. It will not be sent twice.** | The phone got no answer. | Check the Wi-Fi, then tap **Try again**. More [below](#it-hangs-on-sending). |
| No **Add to round** button anywhere, and no message | The page could not find out if the bar is open. | Check the phone's internet and reload. Still the same? See [Bar status unavailable right now](#bar-status-unavailable-right-now). |

### It hangs on "Sending..."

This happens when the Wi-Fi is weak or the phone just changed networks.

1. Wait. After 15 seconds the phone gives up by itself and says **We could not reach the bar. Your round is saved - tap Try
   again. It will not be sent twice.**
2. Tap **Try again**. If the round did reach the bar the first time, you still get it only once.
   If the guest changed the round in between, the phone first checks whether the earlier one arrived. If it did, they read
   **Your earlier round did reach the bar after all**, with the names of those drinks. They should only send the rest if they
   want it on top.
3. Still nothing? Switch the phone from Wi-Fi to mobile data, or the other way around, and tap **Try again**.
4. If you are not sure, look at the queue. A round that is on there arrived.

Good to know:

- Closing the page is fine too, and so is an empty battery. The round stays on the phone, and so does the note that it was
  on its way.
- **We could not check whether your earlier round reached the bar** has a **Send anyway** button. Look at the queue before they
  tap it: if the drink is on there, sending it again makes it twice.
- A phone whose clock runs more than 2 minutes fast can miss that the first round arrived. Then a drink can come twice.
- Uploading a photo, saving a new party or bottle, and starting **Create** or **Find** may take up to 60 seconds before the
  page gives up.
- Opening a tab has no such safety net. If that took too long and the guest tried again, an empty second tab with the same
  name can be left behind. It does no harm. The owner can delete it under [Tabs](07-everyday-extras.md#tabs).
- A new party or bottle can be saved twice if the answer got lost and you save again. Look at the list first.

## A guest gets no alert

1. Ask if they had **My tab** open. With the page open, it chimes and shows a message when the drink is ready.
2. To get a buzz with the page closed, they have to tap **Turn on alerts** on **My tab** and allow it.
3. On an iPhone there is no such button at first. **My tab** says what to do instead, in this order:
   1. Set a PIN: **My tab**, then **Tab Options**, then **Set PIN**. Remember the tab code, which is on the same page.
   2. Add the site to the Home Screen: in Safari tap Share, then Add to Home Screen.
   3. Open it from the Home Screen and sign in there with the guest password.
   4. Tap **Open an existing tab** and type the code and the PIN.
   5. Tap **Turn on alerts** and allow it.

   That was not tried on a real iPhone. If it is too much hassle, just call their name.
4. If there is no **Turn on alerts** button, and the page does not say **Alerts are on for this phone.** either, their browser
   can not do it, or they blocked alerts for the site. Call their name instead.

## A guest is misbehaving

**You need:** the owner password, on any device.
**Open:** `https://streeter.cc/stats/`

Try the small tools first. **Decline** the drink with a reason, or talk to them. A ban is the next step:

1. Under **Tabs**, search for their name or the code from the ticket.
2. Check that it is the right person, then tap **Ban**.
3. A box says **They can still browse, but can't place rounds on this tab. Their open drinks are not touched. You can
   unban any time.** Tap **Ban tab**.
4. You should see that they are banned, and the mark **Banned** on the row.
5. Go to the queue. Drinks they already ordered are still there. Decline or cancel them one by one.

To take it back, tap **Unban** on the same row.

| A ban does | A ban does not |
| --- | --- |
| Stop new rounds from that tab | Cancel drinks that are already on the queue |
| Close **My tab** for them: no history, no cancelling, no answers to your questions | Sign them out, or stop them from reading the menu |
| Stop drink alerts to their phone | Stop **the person**. On another phone or browser, or after signing out and tapping **Forget my tab**, they can sign in again and start a new tab with a new name. |

To really keep somebody out, first tap **Switch off the wooden menu** on the print page, sheet **QR cards**, as the owner. The
[wooden menu](06-print-the-pack.md#the-handmade-wooden-menu) and the cards from New Year's Eve 2026 only stop signing people in
with that button. Then the guest password has to change and every guest has to be signed out. That needs the runbook.
All other QR cards stop signing people in at the same moment. Everybody else then signs in again with the new password, or scans a new card. A phone that still says **Guest** at the top has to
sign out first. Their tabs are still there.

Do not use **Delete** for this. It removes the tab with all its drinks from your stats for good.

## The queue has lost its connection

Look at the word at the top right of the queue.

| Word | What it means | What to do |
| --- | --- | --- |
| **Live** | All good. | Nothing. |
| **Connecting** | It just started. | Wait a few seconds. |
| **Polling** | It works, but it asks for news every 5 seconds instead of getting it at once. | Nothing. Rounds show up a few seconds later. |
| **Reconnecting** | The last try failed. | Wait a moment. It keeps trying by itself. |
| **Offline** | Three tries or more in a row failed. | Steps below. |

With the last two, a line at the top says when the last update was, and **Changes may not show yet.**

1. Tap **Retry now**.
2. Check the iPad's Wi-Fi. Open any other website on it.
3. If the Wi-Fi is down, connect the iPad to a phone's hotspot. The queue does not need to be on your home network.
4. If other websites work, reload the page and tap **Tap to start the queue** again.
5. If it still says **Cannot reach the queue**, open `https://streeter.cc/queue/` on your phone, over mobile data. If it
   works there, run the queue from your phone for now.
6. If it works nowhere, the site itself has a problem. Take orders by voice, and use the runbook.

**Taps you make while it is offline are not kept.** You see an error message, and the drink jumps back. Tap again when the
connection is back. Rounds that guests sent in the meantime show up by themselves.

## No chime

1. Look at the bottom of the queue. If you see **Tap to start the queue**, tap it. Browsers only allow sound after a tap,
   and you have to do this again after every reload.
2. Tap **Bar**, then **Test chime**.
3. Nothing? Turn the iPad's volume up while the page is open. Check that the sound is not going to a Bluetooth speaker or
   headphones.
4. Close the page, open it again, tap **Tap to start the queue** and test again.
5. Still nothing? Carry on without it. New rounds still show up, and the new ticket lights up. Keep the screen in sight,
   or run the queue on a second device for the sound.

### Good to know

- The page has to be open, in front, and awake. In another app or with the screen off, it does not chime.
- Rounds that were already there when you opened the page do not chime. Only new ones do.
- It is built to sound even with the iPad's silent switch on. That was never tried on a real iPad.

## The iPad falls asleep

1. In the iPad's own settings, set Auto-Lock to Never.
2. Plug it in. In low power mode an iPad may still go dark.
3. On the queue, tap **Bar** and look under **This device**:
   - **Screen stays awake**: the queue is holding the screen on.
   - **Screen may sleep (tap Start)**: tap anywhere on the page, then look again.
   - **Screen may sleep: set auto-lock to Never**: this browser can not do it. Step 1 is your fix.
4. After it did sleep: wake it up and look at the word at the top right. It should go back to **Live** by itself. If not,
   reload the page and tap **Tap to start the queue**.

If it says **Screen may sleep (tap Start)** no matter what you do, a security setting on the site is probably blocking it.
Changing that needs the runbook. Auto-Lock on Never works either way.

## No phone alert for a new round

This is the notification on the host's phone, from the ntfy app, with the title **New round** or **New round - custom
request**. It is an extra. **The queue never depends on it.** Every round is on the queue right away, also when the phone stays
quiet. On a busy night, work from the queue page.

### It buzzes for some rounds, but not for all

That is on purpose. In a rush the phone does not ring for every round, so that it does not buzz all night and the alert
service does not cut you off. Nothing is lost:

- A round that did not ring is named in the next alert, after **Also waiting:**, or in an alert called **More rounds waiting**.
  That normally comes within 5 minutes.
- Those give you the guest's name and tab code, not the drinks. Look at the queue for the drinks.
- A round is left out once none of its drinks is on New anymore. So is one that waited more than 6 hours.
- After 165 alerts in 24 hours, the phone rings at most once every 4.5 minutes. After 215 it is once an hour. The alert
  says so when that happens, for example **170 phone alerts in the last day, so now about one every 5 minutes. Every order is in
  the queue.**

The exact limits are in [chapter 2](02-run-the-night.md#phone-alerts-when-it-gets-busy).

### It does not buzz at all

1. Check that the round is really on the queue.
2. Open the ntfy app on your phone. If the alert is in there but the phone did not buzz, it is a phone setting: allow
   notifications for ntfy, and check Do Not Disturb or Focus.
3. If the alert is not in the app, wait five to ten minutes. When an alert could not be sent, the round is named in **More rounds
   waiting** as soon as alerts work again, up to 6 hours later.
4. Still nothing? Remove the subscription to the ntfy topic in the app and add it again. That fixed it once before. You
   need the exact name of the topic for that, so copy it before you remove anything, and keep it private.
5. If new rounds never arrive, use the runbook. Watch the queue on the iPad until then.

The same alert can arrive twice, mostly when the home server is slow. That is harmless. The round is on the queue only once.

## The bottle countdown is wrong

The levels are a guess from the recipes. Free pours, spills and tasting are not in it.

**Tonight:** tap **Got it** on the line and trust the bottle.

**The next day** (owner password, `https://streeter.cc/bottles/`):

1. Tap **Recount**.
2. Hold up each bottle. Tap **Looks right** if the guess is close, or tap how full it is.
3. What you tap always wins over the estimate.

| What is odd | Why |
| --- | --- |
| A bottle never goes down | It has no level yet, or is not linked to an ingredient. See [chapter 3](03-bottles-and-stock.md#first-time-setup-do-this-before-the-party). |
| A custom drink took nothing off | Customs only count when you picked a bar recipe under **What I made**. |
| It went down although you did not make the drink | It was marked **Ready**. **Undo**, or **More** and **Back to making**, puts it back. Or you closed the bar with **Complete all and close**. That counts every open drink as made, also the ones nobody started. **Cancel all and close** does not. |
| It did not move while the home server was down | It catches up by itself once the server is back, a few drinks every five minutes. It goes back 24 hours. |
| It never goes down although it is linked | The ingredient may be in Bar Assistant twice. Link the bottle to the one that your recipes and the swaps use. |
| Dashes and garnishes are not counted | They never are. |

You can not switch the countdown off for a night. It never blocks a drink on tonight's menu, so there you can ignore it.
[Off-menu drinks](02-run-the-night.md#drinks-that-are-not-on-the-menu) stop when it gets to zero for a bottle they need and there is no spare. If that bottle is not empty,
the owner taps the right level on the Bottles page.

## A drink is missing from the menu

1. Open `https://streeter.cc/parties/` with the owner password. Is there a badge **Tonight's menu**?
2. **Yes, a party or a seasonal menu has it.** Guests only see the drinks on that one. Open it, tap **Add drinks**, add the drink, and tap
   **Save**. If the drink is there but marked **Not in the library anymore**, it was deleted from Bar Assistant and guests
   do not see it.
3. **No.** Then the menu comes from Bar Assistant. A drink can be left out for two reasons: it is
   set there to follow your stock and Bar Assistant says you are out of something in it, or its menu category is switched
   off there. Fix it in Bar Assistant.
4. Wait two minutes, then reload the menu page. Changes in Bar Assistant take about that long.

Guests can still order it from **Everything we can make** below the menu, if the bar has the bottles and
[off-menu drinks](02-run-the-night.md#drinks-that-are-not-on-the-menu) are on.

If the drink is there but greyed out with **Out tonight**, it is on the 86 list. On the queue tap **86** and switch it off.

If the whole menu is empty and says **Nothing on the menu yet**, no menu has been set in Bar Assistant. If it says **Could
not load tonight's menu**, tap **Try again**, then see
[Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down).

## The wrong menu is showing

1. Open `https://streeter.cc/parties/` with the owner password. The line above the lists says what tonight's menu is, and the
   menu itself has the badge **Tonight's menu**.

| What you find | What to do |
| --- | --- |
| The wrong party has the badge | Tap **Switch on** on the right one. The other goes off by itself. |
| The wrong season has the badge | The same. If a party has the badge, the season you switch on comes after it. |
| An old party has the badge | Tap **Switch off**. A party goes off by itself only if it has a date, and only once the bar is closed. |
| A party went off too early | It switches off from 6 AM the morning after its last day, once the bar is closed. Open it, fix **Date** or **Last day (optional)**, and tap **Switch on**. |
| Nothing has the badge, but something should | Tap **Switch on**. |
| The right menu has the badge, one guest sees something else | They scanned an old card, or have an old page open. Let them open `https://streeter.cc/menu/`. |
| A guest sees **Just a preview for now.**, **Not on tonight.** or **This party is over.** | They are on a party or a season that is not on. Tap **Tonight's menu** on their phone. |
| A guest sees **This menu isn't up** | Their QR code is for a menu that is hidden or deleted, or its link was changed. Tap **See tonight's menu**. |
| The front page shows the old menu | Wait a minute. Both the front page and the menu page follow by themselves. If it still shows the old one, check that phone's internet and reload. |
| The menu from Bar Assistant looks like an older version | When Bar Assistant is slow, the site uses its saved copy for about 30 seconds. Reload after a minute. Party and seasonal menus do not have this. |

2. Check on a phone: open `https://streeter.cc/menu/` and look at the heading.

## Bar status unavailable right now

You see this on the front page when it could not find out whether the bar is open. **It no longer means that the homelab is
down.** The site answers this question from Cloudflare, without the server at home. So it is one of two things:

- That phone has no internet.
- The site's own server, or its database, is not answering. That is rare, and then the queue has trouble too.

While it lasts, a menu page that is opened fresh has no **Add to round** buttons, because it does not know that the bar is open.

1. Open any other website on the same phone. If that fails too, fix the Wi-Fi or switch to mobile data, and reload.
2. If other websites work, open `https://streeter.cc/` on a second phone, over mobile data. If it says there that the bar
   is open or closed, the problem is the first phone or your Wi-Fi.
3. If it says the same on both, look at the word at the top right of [the queue](#the-queue-has-lost-its-connection). Wait two
   minutes and try again.
4. If it stays, take orders by voice and use the runbook. Cloudflare itself could have a problem: look at
   `https://www.cloudflarestatus.com`.
5. On a very big night, also look for an email from Cloudflare about a daily limit. When the database is used up for the day,
   nothing with orders works on any phone until 7 PM Detroit time (8 PM in summer). Take orders by voice until then.

A front page that is already open keeps the last status it knew. Reload it before you trust it.

## Bar Assistant or the homelab is down

The site itself does not run in your house. The recipes (Bar Assistant) and the drink creator do. So when the home server
or your home internet is down, some things stop. **Ordering keeps working**, also on pages that are opened or reloaded while
it is down.

**How to tell:** the front page does not show it. It looks normal and says **The bar is open - ordering is live**. Look here
instead:

1. Open `https://streeter.cc/cocktails/`, on a phone that is signed in. (Without a sign-in there is no search.)
2. Type part of a drink's name in **Search by name**.
3. If it says **Could not load the library**, Bar Assistant is not answering. If you get drinks, it is fine. (Type something. In
   the first few minutes the plain list can still come from a short-lived copy.)

| Still works | Does not work |
| --- | --- |
| Signing in, and opening a tab | The **Cocktails** page: **Could not load the library** |
| Ordering from tonight's menu, also after a reload | Most drink pages: **Could not load this cocktail**. So guests can't pick an off-menu drink. One that is in their round already still goes through. |
| Reading the menu. It comes from a saved copy (up to 7 days old). A party or seasonal menu also has the recipes that were saved with it. | Adding new drinks to a party or seasonal menu |
| Custom requests | **Create**, **Find** and the gallery with created drinks, when the whole home server is down |
| The whole queue: tickets, 86, pause, opening and closing the bar | On the queue: **Recipe**, and finding a drink for the 86 list that is not on tonight's menu |
| Drink photos that were shown before | Linking a drink to a bar recipe under **What I made**. A typed name still works. |
| **My tab**, tabs, stats | **Save to Bar Assistant**. It is not set up yet anyway. |
| Switching a party or a season on and off. The stock warnings can be old, or the box says **Bar Assistant can't be reached, so stock was not checked.** | Up-to-date stock warnings. The **Stock** page shows what it knew last and can't change anything until Bar Assistant is back. |
| Alerts to your phone. If your home internet is down they take another way. | The bottle countdown. It catches up later by itself, for drinks from the last 24 hours. |

If the server is not off but only very slow, the first page can take about 6 seconds. After that the site uses the saved copies
right away for a while. A search or a drink page can take up to 15 seconds before it gives up.

**What to do now:**

1. Leave the bar open and keep going. Guests can order from tonight's menu as usual. Somebody who wants another drink can send
   a **Custom request**.
2. Is it your internet? Turn off the Wi-Fi on your phone and open the queue. If that works but the iPad says **Offline**,
   your home internet is down. Connect the iPad to a phone's hotspot.
3. If the internet is fine, check that the home server has power and is running.
4. If it has power and is still not answering, starting it again needs the runbook. If nobody who knows it is around, you
   can finish the night without it.
5. Afterwards, search on the **Cocktails** page again. When you get drinks, it is back.

Nobody has pulled the plug on purpose to try this. The table comes from the code and from tests on a computer, where Bar
Assistant was switched off or made to hang. One thing to know: a page can only come from a saved copy if somebody opened it
within the last 7 days while the server was up. So open the menu once on the day of the party.

## Create or Find does not answer

These two pages use a separate server at home. **They have nothing to do with ordering.** If they are down, guests can still
order from the menu and send a custom request.

| The page says | What it means | What to do |
| --- | --- | --- |
| **Sign in to create a drink** or **Sign in to search the books** | Not signed in. | Sign in. |
| **Start a tab first** | Party guests need a tab for this. | Tap **Start a tab**. |
| **Working on it**, or **In line** with a number | It is busy. A drink usually takes 30 to 90 seconds. | Wait. |
| **Still working** | It took longer than 4 minutes. | Leave it. A new drink shows up under **Your creations** on the **Create** page, a search under **Your searches** on the **Find** page. |
| **That one did not come together** | It could not finish this one. For a drink without alcohol it means that no draft came out without it. | Word it differently and try again. If every try ends like this, for everybody, the computer that runs the model is probably off. That needs the runbook. |
| **Too many requests, try again in a minute** | More than 4 starts in a minute by this guest. For guests who have not been served yet, it can also be more than 20 from the whole house. | Wait a minute. |
| **The creator is busy with new guests. Try again in a few minutes. Once the bar has made you a drink, you get your own tries.** | Guests who have not been served yet share their tries, and those are used up for the moment. | Tap **Ready** on their first drink, then have them try again. Or wait a few minutes. |
| **New guests have used up today's tries. Once the bar has made you a drink, you get your own.** | The same, but for the whole day. | Tap **Ready** on their first drink. From then on they have their own tries. |
| A message about a **daily limit** | This guest used up today's tries. | Try again tomorrow, or send a custom request to the bar. |
| **The bar is having trouble right now. Try again shortly.** | The creator server is off, full or not reachable. | Steps below. |

1. Wait two minutes and try again.
2. Sign in and search for a drink on the **Cocktails** page. If it says **Could not load the library**, the whole homelab is down. See
   [the part above](#bar-assistant-or-the-homelab-is-down).
3. If only Create and Find are down, starting that server again needs the runbook. It can wait until tomorrow.

How the shared tries work is in [chapter 7](07-everyday-extras.md#new-guests-share-their-tries).

A created drink that is not in the gallery is not a fault. The owner has to approve it first. See
[chapter 7](07-everyday-extras.md#the-review-board).

## Prints look wrong

**Open:** `https://streeter.cc/print/` with the staff or owner password.

First check the print box of your browser: **Letter paper, portrait, 100% scale**.

| What is wrong | What to do |
| --- | --- |
| Cut off, too small, or not in the middle | Set the paper to Letter and the scale to 100%. Turn off "fit to page". Other paper sizes were never tested. |
| The menu card comes out on more than one page | The menu is long. Turn off **Descriptions**, then **Ingredients**, until the note above the button is gone. |
| Half of the table tent is upside down | That is on purpose. Fold it in half along the marks and both sides read the right way up. |
| **This menu is too long for half a page. Use the menu card instead.** | Do that, or take some drinks off. |
| The numbers in the menu's name look different | The heading font has no numbers. Leave them out of the name. |
| The wrong menu is on the paper | Pick the right one in the **Menu** box. |
| You only see **Tonight's menu** to choose from | You are signed in as staff. Only the owner can pick another menu there. |
| **That menu is gone** | It was deleted, or its link changed. Tap **Use tonight's menu**. After that the owner can pick another one in the **Menu** box. |
| The password on the card is wrong | The page prints what you typed and does not check it. Type it again and print again. |
| "This menu is hidden, so the code opens nothing until you switch it on or let guests preview it." | A reminder for the owner, not a fault. Print it anyway. The code works once the menu is on. |
| The card says "Ask at the bar for the password" instead of "No password needed" | Signing in by scanning is switched off. As the owner, tap **Switch on** and print again. |
| "Could not get the sign-in code, so this QR code asks for the guest password. Reload the page before you print." | Do that. If it stays, print anyway, with the guest password on the cards. If more of the site is slow, see [Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down). |
| The QR code opens **This menu isn't up** | The menu is hidden. Switch it on, or turn on **Let guests preview it before it is on**. If its link was changed after printing, print new cards. |
| **Could not load the menu** | Tap **Try again**. If it stays, see [Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down). |
| It looks wrong from the iPad | Print from a computer, or save it as a PDF there first. |

Print one page and scan it with your phone before you print the rest. More in [chapter 6](06-print-the-pack.md).

## Switch something off for the night

| What you want gone | How | To bring it back |
| --- | --- | --- |
| All ordering, for a while | Queue: **Pause** | **Resume ordering** |
| All ordering, for good | Queue: **Bar**, then **Close the bar** | **Open the bar** |
| One drink | Queue: **86**, then tap the drink | Tap it again. It also clears the next time you open the bar. |
| The party or seasonal menu | `https://streeter.cc/parties/`: **Switch off** (owner) | **Switch on** |
| Drinks that are not on tonight's menu | Queue: **Bar**, then **Switch off** under **Off-menu drinks** | **Switch on** in the same place |
| Guests changing their drinks (less sweet, stronger, lighter, another bottle) | `https://streeter.cc/options/`: switch off **Guests can change their drinks** (owner). You can also do this for one drink or one bottle. More in [chapter 5](05-drink-options.md#switch-it-all-off-for-a-night). | Switch it on again |
| The drink of the week on the front page | `https://streeter.cc/featured/`: **Remove** in the row under **On the home page** (owner) | Queue it again. See [chapter 7](07-everyday-extras.md#drink-of-the-week). |
| The last-pour line | **Got it**. It has no switch. | It comes back by itself |
| Custom requests | There is no switch. **Decline** them, with a reason. | |
| Alerts to your phone | Mute ntfy on your phone. Switching them off for good needs the runbook. | Unmute it |
| **Create** and **Find** | Needs the runbook. There is no switch on the site. | The runbook |
| Everybody's sign-in | Needs the runbook. | Everybody signs in again |

## Before you reach for the runbook

Write these down first. They save a lot of time:

1. What the screen said, word for word. A screenshot is best.
2. The time it happened.
3. Which device, and whether it was on Wi-Fi or mobile data.
4. Whether it also happens on a second phone.
5. What still works: the front page, the menu, the queue.

## Not tried yet

This chapter was written from the code and from tests on a computer. As of 2026-12-28, these things were never seen on the
live site or a real device, as far as the records show:

- Anything on the live site while signed in, after the last update of 2026-12-28.
- The site in the real Safari browser, on a real iPad or on a real iPhone.
- The homelab being down during a party.
- The one-hour lock and the lock for the whole network, and getting past the second one with mobile data.
- A phone that hangs on **Sending...** on real, bad Wi-Fi.
- Banning a tab and merging tabs.
- The queue coming back after the iPad slept or lost its Wi-Fi.
- The chime with the silent switch on, and the iPad staying awake by itself.
- A real rush of orders on the phone alerts, **More rounds waiting** included. Normal alerts did reach the ntfy app before the
  update. Whether they pop up on the screen was not confirmed.
- The shared tries for new guests on **Create** and **Find**.
- Alerts to guests' phones. The server side is set up (checked 2026-12-24), but nobody has seen one arrive on a real phone.
- Printing from a real iPad or on a real printer.

---

Next: [Kiosk tablet](09-kiosk-tablet.md)
