# 9. Kiosk tablet

A spare tablet by the bar that guests order on without a phone and without a password. They pick drinks, type a name, and send. You call the name when the drinks are ready. You don't need a kiosk to run a party: phones work the same with or without it.

You need: the tablet, its charger, and the bar staff or owner password. Guests get to see the kiosk and nothing else. With a [PIN](#open-the-queue-on-the-same-tablet) you can swap the same tablet to the bar queue and back.

## Get the tablet ready

On an iPad:

1. Plug it in and connect it to the Wi-Fi.
2. Open the iPad's **Settings**, then **Display & Brightness**, then **Auto-Lock**, and choose **Never**.
3. In **Settings**, open **Accessibility**, then **Guided Access**, and turn it on. Set a passcode for it that guests won't guess. Guided Access keeps guests from leaving the page.

On another tablet: set the screen timeout as long as it goes, and use its screen pinning if it has it.

## Start the kiosk

A kiosk without a PIN stays on for 18 hours, so start it on the day of the party. One with a PIN stays set up until you switch it off, or until nobody has used it for 90 days.

1. On the tablet, open https://streeter.cc/kiosk/.
2. Tap **Staff sign in** and type the bar staff password. If the browser offers to save the password, say no. A saved password would let any guest into the queue.
3. If you want to open the bar queue on this tablet too, choose a **PIN for the bar queue**: 4 digits, and not something like 1111 or 1234.
4. Tap **Start the kiosk**. You should see the menu, with "What are you drinking?" or the name of the party or season on top.
5. On an iPad, press the top button (or the Home button) three times and tap **Start** to lock it to this page.

Starting the kiosk signs you out on that tablet. That is meant to be: guests can send orders on it and nothing else. The bar still has to be opened on the queue, otherwise the tablet says "The bar is closed."

## Open the queue on the same tablet

1. Tap **Staff** at the top right and type the PIN. The queue opens and works like on any other screen, without the owner's pages.
2. Tap **Lock** at the top right when you're done. The tablet is back on the menu.

It also locks by itself: after 15 minutes without a touch, or when the page is reloaded. The PIN works on this tablet only, so nobody can use it from their phone.

- **No PIN yet?** Tap **Staff**, then **Open the bar queue**. Type the staff password once and choose a PIN.
- **Forgot the PIN?** Tap **Staff**, then **Forgot the PIN?**. Type the staff password and choose a new one.
- **A guest is guessing.** After 5 wrong tries the tablet waits a minute. After 20 in a row the PIN is off, and the tablet asks for the staff password and a new PIN. Guests can keep ordering.

## On the kitchen panel

The wall panel in the kitchen has a **Bar** button with two screens: **Order a drink** is the kiosk, **Bar queue** is the queue. Set it up once:

1. Tap **Bar**, then **Staff sign in**, and type the bar staff password.
2. Choose a **PIN for the bar queue** and tap **Start the kiosk**. Do it in one go: signed in but not started, the page still links to the queue.

From then on, **Bar queue** only asks for the PIN. It locks as soon as you go to another screen. The panel stays set up when it restarts. It has no speaker, so new rounds don't chime on it.

## What guests do

1. Tap **Add** on a drink, or **Make it yours** to change it. Up to six drinks in one order.
2. Tap **Review and send**.
3. Type a name under **Name to call out**. A note or an allergy is optional, and it goes on every drink of the order.
4. Tap **Send to the bar**. The screen says thanks, then clears for the next guest after about 8 seconds.

If somebody walks away in the middle of an order, the screen asks **Still there?** and clears itself one minute after the last tap.

Things a kiosk can't do: drinks that are not on tonight's menu, custom requests, a tab with a PIN, "your drink is ready" alerts, thumbs. For those, guests use their phone or ask at the bar.

## What you see on the queue

- The ticket says **Kiosk: call the name**. Nobody gets an alert on a phone, so call it out.
- Every order is a tab of its own. A guest who orders twice shows up twice.
- Pausing, closing and **86** work like always. The tablet follows within about 15 seconds.
- Banning a tab does not stop that person from ordering at the kiosk again. Pause the bar or switch the kiosk off.

## Switch it off

From the queue: tap **Bar**, go to **Kiosk tablets**, tap **Switch off**, and **Switch off** again in the box. The tablet says "This kiosk is off" shortly after. Orders already sent stay in the queue.

Or on the tablet itself: end Guided Access (press the button three times, type its passcode, tap **End**) and tap **Staff** at the top right. With a PIN, open the queue and do the same there: its row says **This tablet**. Without one, type the staff password and tap **Switch the kiosk off**.

If the staff password changes, every PIN stops working, and the tablet asks for the new password and a new PIN. Guests can still order on it. To end that too, switch the kiosk off.

## When the tablet says something

| On the tablet | What it means | What to do |
|---|---|---|
| "No connection. We can't reach the bar from here right now." | The Wi-Fi or the site is gone | Check the Wi-Fi. It comes back by itself |
| "We couldn't reach the bar" and **Try again** | One order got no answer | Tap **Try again**. It is never sent twice |
| "Check with the bartender" | A guest gave up on an order that got no answer | Look at the queue. The order may or may not be there |
| The bar asks to give it a few minutes | More than 30 kiosk drinks would be waiting that nobody has started | Start on some drinks, or ignore it |
| "This kiosk is off" | Its 18 hours are over, or somebody switched it off | Start it again |
| "Too many wrong PINs" | Five wrong tries | Wait a minute, or tap **Forgot the PIN?** |
| "The PIN is off" | 20 wrong tries, or the staff password changed | Type the staff password and choose a new PIN |

One tablet can send six orders a minute, and at most five kiosks can be on at once.

## Not tried yet

The kiosk was built and tested with made-up data, in Chrome only. As of 2026-12-30 nobody has tried the PIN on a real tablet, or any of it in Safari. Try it once before you put it in front of guests: start it, send one drink with a made-up name, look at the ticket, and cancel the drink (**More**, then **Cancel drink**).

Back to [the start of the guide](README.md)
