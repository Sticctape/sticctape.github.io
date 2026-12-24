# 8. When something goes wrong

Find your problem in the list, jump to it, and do the steps in order. Stop as soon as it works again.

Three things to know before you start:

- **A reload is safe on the iPad.** The orders are not stored on the iPad, so reloading the queue loses nothing. Tap
  **Tap to start the queue** again afterwards.
- **A reload is not always safe on a guest's phone.** If you reload the front page and it says **Bar status unavailable
  right now**, tell guests to stay on the menu page they have open. [Here is why](#bar-status-unavailable-right-now).
- **You can always run the bar by voice.** Nothing on this site is needed to pour a drink.

Some fixes need a computer and commands. Those are in **the runbook**, a separate private document that Cody has. This
chapter tells you when you have reached that point.

## Find your problem

| What you see or hear | Go to |
| --- | --- |
| "The password does not work" | [A guest can't sign in](#a-guest-cant-sign-in) |
| "It won't open my tab" or "too many wrong tries" | [A guest is locked out of their tab](#a-guest-is-locked-out-of-their-tab) |
| "I lost my phone" | [A guest lost their phone](#a-guest-lost-their-phone) |
| "I can't send my round" | [A guest can't order](#a-guest-cant-order) |
| "My phone did not tell me it was ready" | [A guest gets no alert](#a-guest-gets-no-alert) |
| Somebody is ordering nonsense | [A guest is misbehaving](#a-guest-is-misbehaving) |
| **Reconnecting**, **Offline** or **Polling** on the queue | [The queue has lost its connection](#the-queue-has-lost-its-connection) |
| New rounds come in without a sound | [No chime](#no-chime) |
| The iPad goes dark | [The iPad falls asleep](#the-ipad-falls-asleep) |
| Your phone does not buzz for a new round | [No phone alert for a new round](#no-phone-alert-for-a-new-round) |
| The last-pour line or a bottle level is wrong | [The bottle countdown is wrong](#the-bottle-countdown-is-wrong) |
| A drink is not on the menu | [A drink is missing from the menu](#a-drink-is-missing-from-the-menu) |
| The party is on but guests see something else, or the other way around | [The wrong menu is showing](#the-wrong-menu-is-showing) |
| **Bar status unavailable right now** on the front page | [Bar status unavailable right now](#bar-status-unavailable-right-now) |
| Several things broke at once | [Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down) |
| **Create** or **Find** does nothing | [Create or Find does not answer](#create-or-find-does-not-answer) |
| Paper comes out wrong | [Prints look wrong](#prints-look-wrong) |
| You want something gone for tonight | [Switch something off for the night](#switch-something-off-for-the-night) |

## A guest can't sign in

**You need:** the guest password, and the guest's phone.

| The phone says | What it means | What to do |
| --- | --- | --- |
| **That password did not work. Try again.** | A typo, or an old password. | Steps 1 to 4 below. |
| **Enter the password.** | The box was empty. | Type it again. |
| **Too many attempts, try again in a minute** | There were more than 60 tries in a minute from your house. Everybody on your Wi-Fi counts together. | Wait one minute. |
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

## A guest is locked out of their tab

This is about the 4 digit PIN that opens a tab on another phone. It is not the password.

| The phone says | What it means |
| --- | --- |
| **That code and PIN do not match a tab. Check both and try again.** | Wrong code, wrong PIN, or the tab never had a PIN. |
| **Too many wrong tries for this tab. Wait an hour or ask the bartender.** | One of two locks is on. See below. |
| **This tab has been closed by the bar. Talk to the bartender.** | The tab was banned. See [A guest is misbehaving](#a-guest-is-misbehaving). |
| **Too many attempts, try again in a minute** | More than 20 tries in one minute from your Wi-Fi, all guests together. This is not a lock. Wait one minute. |

**The lock message can show the wrong waiting time.** There are two locks, and both show the same text:

- **The one-hour lock:** 5 wrong PINs for one tab within an hour. Waiting an hour helps.
- **The day-long lock:** 100 wrong PINs from one internet connection within 24 hours, over all tabs together. Your whole
  house counts as one. The page still says "Wait an hour", but it can take up to a day.

How to tell them apart: if only one tab is locked, it is the one-hour lock. If a second guest gets the message on their
first try, it is the day-long one.

**What to do now:**

1. Do they still have the old phone? The tab still works there. A lock only stops opening it on a new phone. On the old
   phone they can open **My tab**, then **Tab**, and tap **Change PIN**. The old PIN is not asked for.
2. For the one-hour lock, wait the hour, then try again with the right PIN.
3. For the day-long lock, turn the Wi-Fi off on the phone and try again on mobile data. That counts as a different
   connection.
4. If they do not want to wait, or do not know the PIN: let them start a new tab and merge the old one into it.
   [Chapter 2 has the steps](02-run-the-night.md#their-tab-is-gone-from-their-phone-or-they-have-a-new-phone).

There is no button that lifts a lock or shows a PIN, not even for the owner. Trying again while it is locked does not make
it longer.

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
| **Closed.** on the menu, or **The bar is closed** | Nobody opened the bar, or it closed itself after 4 quiet hours. | On the queue tap **Open the bar**. If it is open and the phone still says closed after a minute, see [Bar status unavailable right now](#bar-status-unavailable-right-now). |
| **Orders are paused.** | Somebody paused ordering. | On the queue tap **Resume ordering**. |
| **Just a preview for now.** | They are looking at a party that is not on. | Tap **Tonight's menu** on their phone, or [switch the party on](01-set-up-a-party.md#switch-it-on). |
| **Sign in to order** | They are not signed in. | Sign in with the guest password. |
| **Out tonight** | The drink is on the 86 list. | Pick another, or take it off the list on the queue under **86**. |
| A drink **just ran out or came off the menu** | It was put on the 86 list, or the menu changed. | Tap **Remove it and send the rest**. |
| **Drop that change and send** | A bottle or change they picked is no longer offered. | Tap it, or pick another drink. |
| **One custom request at a time.** | Their last custom is not finished. | Finish it on the queue first. |
| They have plenty on the way already | A tab can have 8 open drinks. | Mark the finished ones **Picked up**. |
| **A round is up to 6 drinks.** | The round is full. | Send it, then start another. |
| Too many orders, try again in a minute | More than 6 rounds in a minute from one tab. | Wait a minute. |
| **We could not reach the bar. Your round is saved - tap Try again. It will not be sent twice.** | The phone lost its connection. | Check the Wi-Fi, then tap **Try again**. |
| No **Add to round** button anywhere, and no message | The page could not find out if the bar is open. | See [Bar status unavailable right now](#bar-status-unavailable-right-now). |

## A guest gets no alert

1. Ask if they had **My tab** open. With the page open, it chimes and shows a message when the drink is ready.
2. To get a buzz with the page closed, they have to tap **Turn on alerts** on **My tab** and allow it.
3. On an iPhone they first have to add the site to the Home Screen (in Safari: Share, then Add to Home Screen) and open it
   from there. The Home Screen version may start signed out and without their tab. That was not tried on a real iPhone. To be
   safe, have them set a PIN first (**My tab**, then **Tab**, then **Set PIN**) and remember their tab code, which is on the
   same page. Then they can sign in there and tap **Open an existing tab**. If that is too much hassle, just call their name.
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

To really keep somebody out, the guest password has to change and every guest has to be signed out. That needs the runbook.
Everybody else then signs in again with the new password. Their tabs are still there.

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
request**. It is an extra. **The queue never depends on it.** If the round is on the queue, the order is fine.

1. Check that the round is really on the queue.
2. Open the ntfy app on your phone. If the alert is in there but the phone did not buzz, it is a phone setting: allow
   notifications for ntfy, and check Do Not Disturb or Focus.
3. If the alert is not in the app at all, wait. When sending fails, it is tried again every 5 minutes for up to half an
   hour. Late ones say how late they are, like **(5 min ago)**.
4. Still nothing? Remove the subscription to the ntfy topic in the app and add it again. That fixed it once before. You
   need the exact name of the topic for that, so copy it before you remove anything, and keep it private.
5. If new rounds never arrive, use the runbook. Watch the queue on the iPad until then.

The same alert can arrive twice. That is harmless.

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
| It went down although you did not make the drink | It was marked **Ready**. **Undo**, or **More** and **Back to making**, puts it back. |
| Dashes and garnishes are not counted | They never are. |

You can not switch the countdown off for a night. It never blocks a drink, so you can ignore it.

## A drink is missing from the menu

1. Open `https://streeter.cc/parties/` with the owner password. Is there a badge **Tonight's menu**?
2. **Yes, a party is on.** Guests only see that party's drinks. Open the party, tap **Add drinks**, add it, and tap
   **Save**. If the drink is there but marked **Not in the library anymore**, it was deleted from Bar Assistant and guests
   do not see it.
3. **No party is on.** The regular menu comes from Bar Assistant. A drink can be left out for two reasons: it is
   set there to follow your stock and Bar Assistant says you are out of something in it, or its menu category is switched
   off there. Fix it in Bar Assistant.
4. Wait two minutes, then reload the menu page. Changes in Bar Assistant take about that long.

If the drink is there but greyed out with **Out tonight**, it is on the 86 list. On the queue tap **86** and switch it off.

If the whole menu is empty and says **Nothing on the menu yet**, no menu has been set in Bar Assistant. If it says **Could
not load tonight's menu**, tap **Try again**, then see
[Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down).

## The wrong menu is showing

1. Open `https://streeter.cc/parties/` with the owner password and look for the badge **Tonight's menu**.

| What you find | What to do |
| --- | --- |
| The wrong party has the badge | Tap **Switch on** on the right one. The other goes off by itself. |
| An old party has the badge | Nobody switched it off. Tap **Switch off**. The dates do nothing by themselves. |
| No party has the badge, but one should | Tap **Switch on**. |
| The right party has the badge, one guest sees something else | They scanned an old card, or have an old page open. Let them open `https://streeter.cc/menu/`. |
| A guest sees **Just a preview for now.** | They are on a party that is not on. Tap **Tonight's menu** on their phone. |
| A guest sees **This party menu isn't up** | Their QR code is for a party that is hidden or deleted, or its link was changed. Tap **See tonight's menu**. |
| The front page shows the old party | Reload it. The menu page updates by itself, the front page does not. |

2. Check on a phone: open `https://streeter.cc/menu/` and look at the heading.

## Bar status unavailable right now

You see this on the front page when you open or reload it. The site asks the Bar Assistant server at home for the bar's
details, and it did not answer. Almost always it means that
[the homelab is down](#bar-assistant-or-the-homelab-is-down).

**This matters more than it looks.** A menu page that is opened while this is going on does not know that the bar is open,
so it shows the drinks **without any order buttons**. The bar itself is still open, and the queue still works.

| Guest's page | Can they order? |
| --- | --- |
| The menu was already open, and the bar was open too, before it happened | Yes, as before |
| The menu was opened or reloaded afterwards | They see the menu, but there is no **Add to round** |
| The menu was opened before you opened the bar, and still says **Closed.** | No. Reload that one page. It has no **Add to round** then either, but the way around in step 3 works. |

**An open page keeps showing the last thing it knew.** If you open, pause or close the bar, change the 86 list or switch a
party while this is going on, phones that already have the menu open do not show it. The bar still turns a round away when
it is closed or paused, or when a drink is out.

**What to do now:**

1. Tell guests: **do not reload, close or leave the menu page.** Every link on the site loads a new page. So after they
   send a round they should tap **Keep browsing**, not **Follow it on My tab**. The menu page also chimes and shows a
   message when their drink is ready.
2. If you have a menu page open on your own phone from before, keep it. You can order for others from it, with their name
   in the **For** box.
3. For a guest without order buttons, there is a way around:
   1. Check that they are signed in.
   2. Tap the glass icon at the top of the page. **Your round** opens.
   3. Tap **Custom request**.
   4. Type the name of the drink under **Anything else? (optional)**.
   5. Tap **Add to my round**, then **Send round of 1 to the bar**.
   6. On the iPad it comes in as **Custom**. A guest can have one of these open at a time.
4. Or take orders by voice until it is back.
5. Get the homelab back. See the next part.
6. To see if it is back, open `https://streeter.cc/` in a new browser tab, or reload it there. Do not trust a front page
   that was already open: it keeps showing the old status. When a fresh one says **The bar is open - ordering is live**,
   everybody can reload.

## Bar Assistant or the homelab is down

The site itself does not run in your house. The recipes (Bar Assistant) and the drink creator do. So when the home server
or your home internet is down, part of the site keeps going.

**How to tell:** reload the front page. It says **Bar status unavailable right now**. Searching the cocktail library fails
too. A party in the editor may say **Bar Assistant can't be reached**, but it can also look normal, because the site uses a
saved copy.

| Still works | Does not work |
| --- | --- |
| Signing in | **Add to round** on menu pages that are opened fresh. See the part above. |
| Ordering from a menu page that was already open while the bar was open | Searching the cocktail library. Drink pages may not open. |
| Reading the menu. It comes from a saved copy (up to 7 days old). A party also has the recipes that were saved with it. | Adding new drinks to a party |
| The whole queue: tickets, 86, pause, opening and closing the bar | Linking a drink to a bar recipe under **What I made**. A typed name still works. |
| **My tab**, tabs, stats | **Save to Bar Assistant**. It is not set up yet anyway. |
| Switching a party on and off. The stock warnings can be old, or the box says that stock was not checked. | **Create** and **Find** |
| Alerts to your phone. They take another way. | Up-to-date stock warnings |

**What to do now:**

1. Leave the bar open and keep going. Tell guests not to reload or leave the menu page.
2. Is it your internet? Turn off the Wi-Fi on your phone and open the queue. If that works but the iPad says **Offline**,
   your home internet is down. Connect the iPad to a phone's hotspot.
3. If the internet is fine, check that the home server has power and is running.
4. If it has power and is still not answering, starting it again needs the runbook. If nobody who knows it is around, you
   can finish the night without it.
5. Afterwards, reload `https://streeter.cc/` and check that it says that the bar is open or closed, and not **Bar status
   unavailable right now**.

This table comes from reading the code. Nobody has pulled the plug on purpose to try it.

## Create or Find does not answer

These two pages use a separate server at home. **They have nothing to do with ordering.** If they are down, guests can still
order from the menu and send a custom request.

| The page says | What it means | What to do |
| --- | --- | --- |
| **Sign in to create a drink** or **Sign in to search the books** | Not signed in. | Sign in. |
| **Start a tab first** | Party guests need a tab for this. | Tap **Start a tab**. |
| **Working on it**, or **In line** with a number | It is busy. A drink usually takes 30 to 90 seconds. | Wait. |
| **Still working** | It took longer than 4 minutes. | Leave it. A new drink shows up under **Your creations** on the **Create** page. A **Find** shows up under **Your searches** on the **Find** page, even though the page says "Your creations". |
| **That one did not come together** | It could not finish this one. | Word it differently and try again. |
| **Too many requests, try again in a minute** | Too many starts in a minute, by this guest or the whole house. | Wait a minute. |
| A message about a **daily limit** | This guest used up today's tries. | Try again tomorrow, or send a custom request to the bar. |
| **The bar is having trouble right now. Try again shortly.** | The creator server is off, full or not reachable. | Steps below. |

1. Wait two minutes and try again.
2. Reload the front page. If it says **Bar status unavailable right now**, the whole homelab is down. See
   [the part above](#bar-assistant-or-the-homelab-is-down).
3. If only Create and Find are down, starting that server again needs the runbook. It can wait until tomorrow.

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
| The numbers in the party's name look different | The heading font has no numbers. Leave them out of the name. |
| The wrong menu is on the paper | Pick the right one in the **Menu** box. |
| You only see **Tonight's menu** to choose from | You are signed in as staff. Only the owner can pick a party there. |
| **That party is gone** | It was deleted, or its link changed. Tap **Use tonight's menu**. After that the owner can pick another party in the **Menu** box. |
| The password on the card is wrong | The page prints what you typed and does not check it. Type it again and print again. |
| The QR code opens **This party menu isn't up** | The party is hidden. Switch it on, or turn on **Let guests preview it before the party**. If the party's link was changed after printing, print new cards. |
| **Could not load the menu** | Tap **Try again**. If it stays, see [Bar Assistant or the homelab is down](#bar-assistant-or-the-homelab-is-down). |
| It looks wrong from the iPad | Print from a computer, or save it as a PDF there first. |

Print one page and scan it with your phone before you print the rest. More in [chapter 6](06-print-the-pack.md).

## Switch something off for the night

| What you want gone | How | To bring it back |
| --- | --- | --- |
| All ordering, for a while | Queue: **Pause** | **Resume ordering** |
| All ordering, for good | Queue: **Bar**, then **Close the bar** | **Open the bar** |
| One drink | Queue: **86**, then tap the drink | Tap it again. It also clears the next time you open the bar. |
| The party menu | `https://streeter.cc/parties/`: **Switch off** (owner) | **Switch on** |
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

This chapter was written from the code and from tests on a computer. These things were never seen on the live site or a real
device, as far as the records show:

- The homelab being down during a party, and the custom request way around it.
- The one-hour and the day-long PIN lock, and getting past the second one with mobile data.
- Banning a tab and merging tabs.
- The queue coming back after the iPad slept or lost its Wi-Fi.
- The chime with the silent switch on, and the iPad staying awake by itself.
- Late phone alerts with the minutes in the title. Normal alerts did reach the ntfy app. Whether they pop up on the screen
  was not confirmed.
- Alerts to guests' phones. The server side is set up (checked 2026-12-24), but nobody has seen one arrive on a real phone.
- Printing from a real iPad or on a real printer.

---

Next: [Back to the start of the guide](README.md)
