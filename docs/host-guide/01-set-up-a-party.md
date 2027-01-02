# 1. Set up a party

A party is a menu you build ahead of time, with its own name, look and QR code. You switch it on for the night, and
guests see and order from it instead of your usual menu. When it is over, your usual menu comes back.

Your usual menu is the seasonal menu that is on. If none is, it is the regular menu from Bar Assistant. You build seasonal
menus on the same page and in the same way. What is different about them is under [Seasonal menus](#seasonal-menus).

This chapter goes from nothing to a live party menu. The running example is a New Year's Eve party.

In this chapter:

- [Build the menu](#build-the-menu)
- [Preview it](#preview-it)
- [Get the QR code](#get-the-qr-code)
- [Switch it on](#switch-it-on)
- [Change it while it is on](#change-it-while-it-is-on)
- [Switch it off](#switch-it-off)
- [Delete a party](#delete-a-party)
- [Seasonal menus](#seasonal-menus)
- [What guests see, and what happens to your usual menu](#what-guests-see-and-what-happens-to-your-usual-menu)
- [Day before checklist](#day-before-checklist)

## Build the menu

**You need:** the owner password, and any device. A laptop or an iPad is easier than a phone.
**Open:** `https://streeter.cc/parties/`

### Sign in and start

1. Open `https://streeter.cc/parties/`. If you see **Owner only**, tap **Sign in**, type the owner password in the
   **Password** box and tap **Sign in**. You should see the message **Signed in as owner.**
2. You should now see the heading **Menus**. Below it is what is on tonight, then **Seasonal menus**, then **Parties**. If
   this is your first party, it says **No parties yet**.
3. Tap **New party**. You should see an empty form with the title **New party**. At the top, under **What is it for?**,
   **A party** is already picked.

### Fill in the details

4. **Name**: type `New Year's Eve`. Leave the year out. The big heading font has no numbers in it, so `2026` would show
   up in a different typeface in the middle of your title. The page does not stop you, it just looks off.
5. **Link**: this fills itself in from the name. For the example it becomes `new-years-eve`. It is the end of the address
   in the QR code. Leave it alone unless you want something shorter.
6. **Tagline**: one line under the name, for example `One more round before midnight`. You can leave it empty.
7. **Date**: pick 2026-12-31. The party switches itself off the morning after its last day, so get this one right. See
   [Switch it off](#switch-it-off).
8. **Last day (optional)**: leave it empty for one night. Everything until 6 AM still counts as that night, so a party that
   runs past midnight does not need a second day. Guests see **Thursday, December 31**. If you pick 2027-01-01, they see
   **Dec 31 - Jan 1**, and the party's menu also stays up for the whole of January 1.
9. **Look**: tap one of **House**, **Spring**, **Summer**, **Fall**, **Winter**, **New Year's Eve**, **Tiki** or
   **Halloween**. For the example, tap **New Year's Eve**.
10. **Let guests preview it before it is on**: leave this off for now. [Preview it](#preview-it) explains what it does.

### Add the drinks

11. Scroll down to the **Menu** heading. It shows **0 of 40 drinks** and one section called **On the menu**.
12. Tap into the section name to change it if you like, for example to `Bubbles`.
13. Tap **Add drinks**. A box opens with the name of the section in its title.
14. Type part of a drink's name in **Search the library**. Turn on **In stock only** if you only want drinks you have the
    bottles for.
15. Tap **Add** next to each drink you want. The button changes to **Added**. Tap **Show more** if the list is long.
16. Tap **Done**. The drinks are now in the section.
17. Under a drink you can fill in **One line for the menu (optional)**. Guests see it on the menu above the ingredients.
    Leave it empty and the menu only says what is in the drink.
18. Use the up and down arrows to change the order. The small x takes a drink off.
19. Tap **Add section** for another group, name it, and repeat steps 13 to 18.
20. Tap **Create menu**. The button says **Saving...**, then you should see the message **Saved**. The title at the top
    changes to **New Year's Eve**. With a slow connection this can take up to a minute. Leave the page open until then.

The party now exists, but guests can not see it. Later changes work the same way: open the party from the list, change it,
tap **Save**. The page says **Unsaved changes** until you do.

### If it complains

| The page says | Do this |
| --- | --- |
| **Give the menu a name.** | Fill in **Name**. |
| **Every section needs a name.** | Name the empty section, or tap **Remove** on it. |
| **Another menu already uses that link** | Change the **Link** box to something else. |
| **The link can only use lowercase letters, numbers and single hyphens** | Change the **Link** box, for example to `nye-party`. |
| **The last day must be on or after the first day** | Fix the two dates. |
| **Can't reach the cocktail library, so new drinks can't be added right now. Nothing was saved.** | The Bar Assistant server is not answering. Try again in a few minutes. See [chapter 8](08-when-something-goes-wrong.md#bar-assistant-or-the-homelab-is-down). |
| **This menu was changed somewhere else. Reload it and try again.** | The party is open in another tab or on another device. Tap **Reload (drops your changes)** and do your last change again. |
| **We could not reach the bar. Check your connection and try again.** | Nobody can say if it was saved. For a new party, open `https://streeter.cc/parties/` in a second tab first and look at the list. If the party is there, carry on with that one. If you save again without looking, you can end up with the same party twice. For a party that was already in the list, just tap **Save** again. If it then says the party was changed somewhere else, your first try probably did go through: tap **Reload (drops your changes)** and check. |
| **Your session has ended. Please sign in again.** | Sign in as owner right there, then save. Your changes are still on the page. Do not reload it before that. |
| **Leave without saving?** | Tap **Keep editing** to stay, or **Leave** to throw the changes away. |
| **Sign out without saving?** | You tapped **Sign out** with unsaved changes. Tap **Keep editing** to go back and save, or **Sign out** to throw them away. |

### Good to know

- A menu holds up to 40 drinks in up to 10 sections. A drink can only be on it once.
- **Out of stock** next to a drink is a warning for you. The drink stays on the menu and guests can order it.
- **Not in the library anymore** means the drink was deleted from the recipe library. Guests do not see it.
- Guests see the dates on the menu. The dates also switch a party off by themselves, but never on.
- Drinks come from the recipe library in Bar Assistant. A drink that is not in there has to be added there first.
- If somebody signs in on your device with another password while you have unsaved changes, the page says **Owner only**
  and **Sign in with the owner password to get back to your unsaved changes.** Do that on the same page and your form
  comes back.

## Preview it

**You need:** the owner password (staff works too, if you send them the address you see after tapping **Preview**.
The one from the **QR code** box signs them in as a guest).
**Open:** `https://streeter.cc/parties/`

1. Find the party in the list and tap **Preview**.
2. You should see the menu the way guests will: the party name, the tagline, the date and the look, with your sections
   and drinks. At the top it says **Just a preview for now. You can order from this menu once the party starts.**
3. Read every drink name and every line you wrote. Use your phone for this, since that is what guests use.
4. Go back to the party, fix what is wrong, and tap **Save**.

You can open the preview while the party is hidden. Guests can not. If you want to send the menu around before the
party:

1. Open the party and turn on **Let guests preview it before it is on**.
2. Tap **Save**. In the list, the badge changes from **Hidden** to **Guests can preview**.
3. Send people the link from the **QR code** box (next section). They can read the menu, but not order from it.

The menu page shows names and ingredient names to everybody, you included, plus the line you wrote for a drink. The
library description is on the drink's own page, which opens when you tap the drink. Only an allergy note in it, like
"Contains egg and dairy.", is on the menu as well, and on the drink's cards on the home page and in the library. Start the
note with the word **Contains** or **Allergens**, or the site does not pick it up.

Amounts and the method are on the drink's own page too. You see them there because you are signed in as the owner. Bar staff
and friends of the bar see them too. Someone with the guest password never does.

To see the real guest view, turn on **Let guests preview it before it is on**, tap **Save**, and open the link in a private
browser window. It signs you in as a guest there. While the party is hidden, that window only says
**This menu isn't up**.

## Get the QR code

**You need:** the owner password.
**Open:** `https://streeter.cc/parties/`

1. Find the party and tap **QR code**. A box opens with the party's name, the code, and the address under it. For the
   example that is `https://streeter.cc/menu/?m=new-years-eve&signin#g=` and a long code after it.
2. Tap **Copy link** to send the address to someone. You should see **Link copied**. The link signs people in as a guest just
   like the code does, so only send it to people you want as guests.
3. Tap **Download PNG** to get the code as a picture. For the example the file is called `new-years-eve-qr.png`.
4. For cards, a table tent or a big sign, close the box and tap **Print** instead.
   [Chapter 6](06-print-the-pack.md) covers that page.

### Good to know

- The code opens this menu and signs whoever scans it in as a guest, for 8 hours. They don't have to type anything.
- The password itself is never in the code. How to switch the sign-in off, or make a new code when an old one got around, is in
  [chapter 6](06-print-the-pack.md#scanning-signs-guests-in).
- While the party is hidden, anyone who scans the code sees **This menu isn't up**. The **QR code** box warns you
  about that. It starts working the moment you switch the party on or allow previews.
- Do not change the **Link** after you print. The page warns you: **Changing this breaks QR codes you already printed.**
- **The handmade wooden menu from New Year's Eve** has the code of the menu **New Years Party** on it. That one code opens
  whatever is on tonight, also when New Years Party is off, changed or deleted. To let guests preview New Years Party itself,
  send them the address you see after tapping **Preview**, not the link from the **QR code** box. Easier is a new party with a
  link of its own.
- The code for tonight's menu is a different one, without `m=` in the address. That one always opens whatever is
  on tonight, party or not.

## Switch it on

**You need:** the owner password. Your phone is fine.
**Open:** `https://streeter.cc/parties/`

1. Find the party and tap **Switch on**. The button is grey while the party has no drinks.
2. A box asks **Make this tonight's menu?** Read what is under it. It tells you when the party switches itself off, if it
   replaces another party, which menu is back after it, and which drinks are not in stock according to Bar Assistant.
3. Tap **Switch on**. You should see **New Year's Eve is tonight's menu.** and the badge **Tonight's menu**.
4. Check it on a phone: open `https://streeter.cc/menu/`. You should see the party.

**This does not open the bar.** Guests can read the menu, but they can not order until someone opens the bar on the
queue. That is the first thing in [chapter 2](02-run-the-night.md#open-the-bar).

### Good to know

- The first time a party is on, open `https://streeter.cc/options/` right away and switch off every drink guests should not
  change. That page only shows the party's drinks while the party is on. See [chapter 5](05-drink-options.md#the-switches).
- Only one party can be on. Switching one on switches the other one off. Your seasonal menu stays on underneath, with the
  badge **On after the party**.
- If you tap **Switch on** inside a party with unsaved changes, it saves them first.
- It does not matter if you open the bar first or switch the party on first.

## Change it while it is on

**You need:** the owner password.
**Open:** `https://streeter.cc/parties/`

1. Open the party, make your change and tap **Save**.
2. You should see **Saved. Guests see it within half a minute.** Menus that are already open reload by themselves.

If you only ran out of something for tonight, leave the party alone and use the 86 list on the queue. It is faster and it
clears itself for the next night. See [chapter 2](02-run-the-night.md#86-a-drink).

You can not take the last drink off a party that is on. The page says **A menu that is on needs at least one drink. Switch it
off first.**

## Switch it off

A party with a date does this by itself. From 6 AM the morning after its last day it goes off as soon as the bar is closed,
and your usual menu is back. For the example that is January 1, or January 2 if you filled in 2027-01-01 as the last day.
The list says so while the party is on: **Switches itself off on Jan 1 after 6 AM, once the bar is closed.**

To do it yourself, at the end of the night for example:

**You need:** the owner password.
**Open:** `https://streeter.cc/parties/`

1. Find the party with the **Tonight's menu** badge and tap **Switch off**.
2. A box asks **Switch it off?** and names the menu that takes over. Tap **Switch off**.
3. You should see **New Year's Eve is off. Winter is back.**, with the name of your own seasonal menu. If no seasonal menu
   is on, it says **Bar Assistant's regular menu is back.**
4. Check `https://streeter.cc/menu/`. You should see that menu.

### Good to know

- Two kinds of parties stay on until you switch them off: one without a date, and one you switched on after its date had
  passed. For the second kind the list says **The date has passed, but this is still tonight's menu. Switch it off when
  you're done.**
- While the bar is open, a party never goes off by itself, however late it gets. If nobody closes the bar, it closes itself
  after 4 hours in which nothing happens, and the party can go off then.
- Drinks that guests already ordered stay in the queue.
- Switching the party off does not close the bar, and closing the bar does not switch the party off right away. So close the
  bar at the end of the night, and switch off a party without a date yourself.
- The party is kept. You can switch it on again next year, or change it and use it for something else.

## Delete a party

**You need:** the owner password.
**Open:** `https://streeter.cc/parties/`

1. Switch the party off first. A party that is on can not be deleted.
2. Open the party and tap **Delete** at the bottom.
3. A box asks **Delete New Year's Eve?** and says **The menu and its QR code stop working. This can't be undone.** Tap
   **Delete**.

## Seasonal menus

A seasonal menu is what guests see on every night without a party. It stays on until you switch to another one. You can
build all four seasons ahead of time and change between them with two taps.

**You need:** the owner password.
**Open:** `https://streeter.cc/parties/`

### Build one

1. Tap **New seasonal menu**. You should see an empty form with the title **New seasonal menu**. Under **What is it for?**,
   **A season** is already picked.
2. Fill in the name, the tagline and the look, and add the drinks. All of it works the way it does for a party, see
   [Build the menu](#build-the-menu). There is no date.
3. Tap **Create menu**. It is hidden until you switch it on.

### Switch one on, or change to another

1. Tap **Switch on** on the season you want.
2. A box asks **Make this tonight's menu?** If another season is on, it says which one this replaces. Tap **Switch on**.
3. You should see **Winter is tonight's menu.**, with the name of yours. The season that was on goes off by itself. It is
   kept, so you can bring it back next year.

If a party is on, the box asks **Switch it on for after the party?** instead. Guests stay on the party's menu, and the season
gets the badge **On after the party**.

### Good to know

- The line at the top of the page says what is on, for example **Tonight's menu: New Year's Eve. Winter is back after it.**
- Seasons never switch by themselves. You pick the day.
- If you switch the season off without switching another one on, guests see the menu from Bar Assistant.
- For QR cards that stay out all year, print the ones for **Tonight's menu**. Their code opens whatever is on, and they don't
  carry the season's name. See [chapter 6](06-print-the-pack.md#which-menu-does-the-code-open).
- To turn a party into a seasonal menu, or the other way around, open it, change **What is it for?** and tap **Save**. It has
  to be off for that. Its link and QR code stay the same.
- Menus made before seasonal menus existed are parties.

## What guests see, and what happens to your usual menu

| When | Someone scans the party's QR code | Someone opens the menu page without the code |
| --- | --- | --- |
| The party is **Hidden** | **This menu isn't up**, with a button **See tonight's menu** | Your usual menu |
| **Guests can preview** | The party menu, to read only, with **Just a preview for now.** at the top | Your usual menu |
| **Tonight's menu**, bar closed | The party menu with **Closed.** at the top. No order buttons. | The same |
| **Tonight's menu**, bar open | The party menu. After signing in they get **Add to round** on every drink, and at the bottom **Request a custom drink** and **See everything we can make** (when [off-menu drinks](02-run-the-night.md#drinks-that-are-not-on-the-menu) are on). | The same |
| Switched off again | Same as **Hidden** or **Guests can preview**, whichever you had set. If its date has passed, the top says **This party is over.** | Your usual menu |

A seasonal menu's own QR code works the same way, with one other text: on a night when that season is not on, guests who may
look at it see **Not on tonight. Have a look around, and order from tonight's menu.**

What happens to your usual menu:

- It is not changed and not deleted. A seasonal menu waits on the **Menus** page while the party is on, the regular one waits
  in Bar Assistant.
- While a party is on, guests see the party menu, and can send custom requests. Drinks from your usual menu can still be
  ordered as [off-menu drinks](02-run-the-night.md#drinks-that-are-not-on-the-menu), as long as the bar can make them.
- With off-menu drinks switched off, only the party menu counts. Someone who still has a regular drink in their round then
  gets a message that it **just ran out or came off the menu**, with a button to remove it and send the rest.
- The front page shows the party's name, its tagline and its first four drinks. It keeps the normal look of the site.
  Someone who already has it open sees the change by itself within about a minute.
- If Bar Assistant is slow to answer, an older version of the menu from Bar Assistant can show for about 30 seconds. Party
  and seasonal menus do not have that problem.

## Day before checklist

Do the practice run on the real iPad, and with a real phone that is not signed in as the owner. If you only have your own
phone for it, sign out there first.

### Menu and paper

**You need:** the owner password.

1. Open `https://streeter.cc/parties/` and tap **Preview** on the party. Read the whole menu once more.
2. Open the party and look for **Out of stock** next to a drink. Buy the bottle, or take the drink off. This only knows the
   stock in Bar Assistant, so go through the [Stock page](03-bottles-and-stock.md#mark-things-in-or-out-of-stock) first.
3. Print the cards, the menu and the prep sheet. See [chapter 6](06-print-the-pack.md).
4. Check that the cards say **No password needed**, and that the guest password on them is spelled right. The print page does
   not check the password for you.

### The iPad

**You need:** the real iPad, its charger, and the staff password (the owner password works too).

5. Plug the iPad in where it will stand on the night.
6. In the iPad's own settings, set Auto-Lock to Never and turn the volume up.
7. Open `https://streeter.cc/queue/` and sign in.
8. Tap **Tap to start the queue** at the bottom. You should see **Queue started. New rounds will chime.**
9. Tap **Bar**, then **Test chime**. You should hear two soft bells. Close the box.

### Practice run: one order, start to finish

**You need:** the owner password on your own phone or laptop, the iPad from the last part, a second phone for the guest,
and the guest password.

10. On your own device, open `https://streeter.cc/parties/` and switch the party on. Then open
    `https://streeter.cc/options/` and switch off every drink guests should not change. That page only shows the party's
    drinks while the party is on. The switches are remembered, so you don't have to do it again on the night. See
    [chapter 5](05-drink-options.md#the-switches).
11. On the iPad, tap **Open the bar**. You should see **The bar is open. Guests can order.**
12. On the guest phone, scan a printed QR card with the camera and open the link. You should see the party menu and
    **Signed in as guest.** Nobody has to type anything.
13. Sign that phone out (**Guest**, then **Sign out**), tap **Sign in to order**, type the guest password from the card and
    tap **Sign in**. You should see **Signed in as guest.** again. That way you know that the password on the paper is right.
14. Tap **Add to round** on a drink, then tap **Review and send** at the bottom.
15. Tap **Send round of 1 to the bar**.
16. The phone asks for a tab. Type `Practice` in **Your name**, leave the PIN empty, and tap **Open my tab**. You should
    see **Sent to the bar**. Tap **Follow it on My tab**.
17. The iPad should chime and show **New round from Practice**. If you use the phone alert for new rounds, your own phone
    should buzz too, with the title **New round**.
18. On the iPad tap **Start**. The guest phone should change to **In the works**.
19. Tap **Ready**. The guest phone should say **Ready - come grab it**, and chime.
20. Tap **Picked up**. The guest phone should say **Nothing on the way**.
21. If any step did not do what it says here, look it up in [chapter 8](08-when-something-goes-wrong.md).

### Clean up

22. Only if you keep count of your bottles, and only within 10 minutes and before you close the bar: the practice drink
    took its pour off the bottles. To put it back, open **Finished tonight** on the iPad, tap **Reopen**, then **More** and
    **Back to making**, then **More** and **Cancel drink**, and confirm.
23. On the iPad tap **Bar**, then **Close the bar**, and confirm.
24. On your own device, switch the party off. If you leave it on, everybody who opens the site sees it already. It does not
    go off by itself before the date.
25. To keep the practice run out of your stats, open `https://streeter.cc/stats/` with the owner password. Under
    **Nights**, tap the practice night. Check the date and the times, then tap **Delete night** and **Delete forever**. Then
    search for `Practice` under **Tabs** and tap **Delete**, then **Delete forever**. Make sure it is the practice tab.
    Neither can be undone.

### On the day itself

26. Early in the day, before the first guests come: on the iPad's queue tap **Bar**, then **Sign out**, and sign in again. A
    staff or owner sign-in lasts 24 hours from the moment you typed the password, so yesterday's may run out in the middle
    of the party. If the iPad already says **Bar staff only**, just sign in.
27. Do the same on the phones you use for the bar, and leave the iPad and the phones signed in. If somebody hammers the
    sign-in box with a script on the house Wi-Fi, signing in can be blocked for everybody in the house. Whoever is signed
    in already keeps working.
28. Switch the party on, then go to [chapter 2](02-run-the-night.md).

### The day after

29. If you gave the party a date and closed the bar, there is nothing to do: it switches itself off the morning after its last
    day. Open `https://streeter.cc/menu/` after that to see that your usual menu is back.

## Not tried yet

The people who built this tested it with automated checks and in browsers on a computer. As of 2026-12-28 these things
were never tried on the live site or a real device, as far as the records show. The practice run above covers most of them.

- Building a party or a seasonal menu and switching it on and off, signed in, on the live site.
- A party that switches itself off on the live site. That can only be seen the morning after a real one.
- Scanning a printed QR card with a real phone.
- An order from a real iPhone, worked on the real iPad.
- How the party looks on a real iPhone or iPad, and in the real Safari browser.
- Open menus and an open front page on guest phones changing over by themselves when you switch a party on or off.

---

Next: [2. Run the night](02-run-the-night.md) | [Back to the start of the guide](README.md)
