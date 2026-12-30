# 9. Kiosk tablet

A spare tablet by the bar that guests order on without a phone and without a password. They pick drinks, type a name, and send. You call the name when the drinks are ready. You don't need a kiosk to run a party: phones work the same with or without it.

You need: the tablet, its charger, and the bar staff or owner password. Don't use the iPad that runs the bar queue. A kiosk tablet can only show the kiosk, except the [kitchen panel](#on-the-kitchen-panel).

## Get the tablet ready

On an iPad:

1. Plug it in and connect it to the Wi-Fi.
2. Open the iPad's **Settings**, then **Display & Brightness**, then **Auto-Lock**, and choose **Never**.
3. In **Settings**, open **Accessibility**, then **Guided Access**, and turn it on. Set a passcode for it that guests won't guess. Guided Access keeps guests from leaving the page.

On another tablet: set the screen timeout as long as it goes, and use its screen pinning if it has it.

## Start the kiosk

Do this on the day of the party. A kiosk stays on for 18 hours, then it needs starting again.

1. On the tablet, open https://streeter.cc/kiosk/.
2. Tap **Staff sign in** and type the bar staff password. If the browser offers to save the password, say no. A saved password would let any guest leave the kiosk.
3. Tap **Start the kiosk**. You should see the menu, with "What are you drinking?" or the name of the party or season on top.
4. On an iPad, press the top button (or the Home button) three times and tap **Start** to lock it to this page.

Starting the kiosk signs you out on that tablet. That is meant to be: it can send orders and nothing else. The bar still has to be opened on the queue, otherwise the tablet says "The bar is closed."

## On the kitchen panel

The wall panel in the kitchen has a **Bar** button that shows the kiosk and the bar queue. It is the one tablet that can do both.

1. Tap **Bar**. Under **Order a drink**, sign in and tap **Start the kiosk**, like on any other tablet. Do both in one go: signed in but not started, the page still links to the queue.
2. Tap **Bar queue**. The first time, choose a 4-digit PIN. Then sign in with the bar staff password.
3. From then on, **Bar queue** only asks for the PIN. It locks as soon as you go to another screen, or when you tap **Lock**.

The queue's login ends when the panel's app reloads, and then it asks for the staff password again. The kiosk stays on. The panel has no speaker, so new rounds don't chime on it.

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

Or on the tablet: end Guided Access (press the button three times, type its passcode, tap **End**), tap **Staff** at the top right, type the staff password and tap **Switch it off**.

If the staff password changes, switch the kiosks off as well. A kiosk that is on keeps working until its 18 hours are over.

## When the tablet says something

| On the tablet | What it means | What to do |
|---|---|---|
| "No connection. We can't reach the bar from here right now." | The Wi-Fi or the site is gone | Check the Wi-Fi. It comes back by itself |
| "We couldn't reach the bar" and **Try again** | One order got no answer | Tap **Try again**. It is never sent twice |
| "Check with the bartender" | A guest gave up on an order that got no answer | Look at the queue. The order may or may not be there |
| The bar asks to give it a few minutes | More than 30 kiosk drinks would be waiting that nobody has started | Start on some drinks, or ignore it |
| "This kiosk is off" | Its 18 hours are over, or somebody switched it off | Start it again |

One tablet can send six orders a minute, and at most five kiosks can be on at once.

## Not tried yet

The kiosk was built and tested with made-up data, in Chrome only. As of 2026-12-28 nobody has used it on a real tablet or in Safari. Try it once before you put it in front of guests: start it, send one drink with a made-up name, look at the ticket, and cancel the drink (**More**, then **Cancel drink**).

Back to [the start of the guide](README.md)
