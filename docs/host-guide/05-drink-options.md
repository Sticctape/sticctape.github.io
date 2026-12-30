# 5. Drink options

Guests can change a drink from tonight's menu before they order it: less sweet, lighter, stronger, or with another spirit
from your shelf. On the site this is called **Make it yours**. It is on for every drink until you switch something off, so
look at the switches once before the party, and again right after you switch a party or seasonal menu on.

## What guests can change

You need: a phone signed in with any of the site's passwords (the guest password is fine), and the bar has to be open.
Open: [streeter.cc/menu/](https://streeter.cc/menu/)

1. Find a drink and tap **Make it yours**, next to **Add to round**. The site asks the bar what is allowed right now, which can take a second or two. Then a sheet opens with the drink's name at the top.
2. Pick what to change. There are up to three groups, and you can pick one thing in each:
   - **Sweetness**: "As made" or "Less sweet"
   - **Strength**: "Lighter", "As made" or "Stronger"
   - **Swap the ...** (the spirit in the recipe, like "Swap the Rye"): "Keep it", or one of the bottles listed
3. Tap **Add to my round**. You should see the message "... added. 1 in your round."
4. Open **Your round** (the glass icon at the top). The changes are listed under the drink. Tap **Change it** to pick again, then **Save changes**.
5. Send the round as usual with **Send round of 1 to the bar**.

### Good to know

- A group only shows when it makes sense. "Less sweet" needs something sweet in the recipe. An alcohol-free drink never gets strength or a swap.
- No **Make it yours** button? Then the guest isn't signed in, the bar is closed, the drink is out tonight, there is nothing to change on it, or you switched it off.
- Custom requests don't have it. The guest writes what they want instead.
- If the button is there but nothing can be changed anymore, the guest sees "... can't be changed right now. You can still add it as it is."
- A round holds up to 6 drinks. With 6 in it, the guest sees "A round is up to 6 drinks. Send this one, then start another." and their round opens.
- If a bottle runs out or you flip a switch while a guest is still choosing, nothing gets sent. The guest sees "... can't be changed like that anymore. The bar may have just run out of something." and a button **Drop that change and send**. **Change it** in the round then only shows what is left.

## What the bartender sees

You need: the staff or owner password. Open: [streeter.cc/queue/](https://streeter.cc/queue/)

1. Look under the drink's name on the ticket. Every change is its own bold label on a gold background: **Less sweet**, **Lighter**, **Stronger**, or for a swap something like **Del Maguey Vida instead of Rye**.
2. Make the drink that way. The ticket doesn't say how much less sweet or how much stronger. That is your call.
3. Tap **Start** and **Ready** as usual.

The alert on the owner's phone has the changes too, in brackets after the drink, like "Final Ward (less sweet, stronger)".

### Good to know

- With a swap, **Ready** takes the pour off the bottle the guest picked, not the one in the recipe. That bottle needs a level and a linked ingredient on the Bottles page ([chapter 3](03-bottles-and-stock.md)). Without them, that pour isn't counted at all.
- Less sweet, lighter and stronger are counted as if you made the normal recipe. A recount after the party evens that out.

## The switches

You need: the owner password.
Open: [streeter.cc/options/](https://streeter.cc/options/), or sign in, tap **Owner** at the top right, then **Drink options**.

1. At the top is **Guests can change their drinks**. This one switch covers the whole menu.
2. Below it are the drinks of tonight's menu. Each has a line that says what guests can change, like "Less sweet, lighter, stronger; swap Rye for ...", and a switch at the right end of the row. Turn it off for a drink that should stay as it is. The page only knows the menu that is on right now, so the drinks of a party or season you haven't switched on yet are missing here. Open it again right after you [switch it on](01-set-up-a-party.md#switch-it-on).
3. At the bottom is **Bottles to swap in**, grouped by kind. Turn off every bottle you don't want poured into someone's sour. You can do this any time, also before the menu is switched on.
4. Every switch saves the moment you flip it. After you flip a bottle, the drinks above update, so you can see what each one offers now. If saving fails, the switch jumps back and a message says why.

If Bar Assistant has the same bottle twice, with the same words in another order, switching one off switches off both. You can turn the other one back on by itself. From then on each of the two has its own switch.

### Which switch wins

A change is only offered when every switch in its way is on.

| Switch | When it is off | Beats |
|---|---|---|
| **Guests can change their drinks** | No drink offers anything. The list of drinks goes dim | Everything below. The other switches keep their settings for when you turn it back on |
| The switch of one drink | That drink has no **Make it yours** at all | The bottles. It doesn't matter which bottles are on |
| The switch of one bottle | That bottle is not offered in any drink. Everything else about the drinks still works | Nothing. Turning a bottle on doesn't bring back a drink that is off |

### Which bottles start switched off

Any bottle with one of these in its name: "Overproof", "Ardbeg", "Mead Cask" or "Hibiki". You can turn them on.

**Every other bottle in that list starts switched on**, including the expensive ones and any new spirit you mark in stock in Bar Assistant.
Go through the list before the party and turn off what you want to keep back.

### Good to know

- A drink that says "Nothing to change on this one." has no switch.
- A drink keeps its switch. If it comes back on another menu, it is still set the way you left it.
- Your switches count right away for new orders. **Make it yours** asks the bar when a guest taps it, so they see what is allowed now, even on a menu they opened an hour ago. If the bar doesn't answer within a second or two, they get what the page already had. The bar still refuses a change you switched off.
- What you mark in or out on the [Stock page](03-bottles-and-stock.md) counts right away. When you change it in Bar Assistant itself, it can take about five minutes to show here. A linked bottle you set to **Empty** on the Bottles page drops out right away too, unless there is a spare or a second bottle of it. If Bar Assistant has it twice under two names, both drop out.

## How the ten swaps are picked

You don't have to do anything here. This explains why a bottle shows up on a drink, or doesn't.

1. The site looks for the spirit with the biggest pour in the recipe. That is the one a guest can swap.
2. It takes the spirits you have in stock and leaves out:
   - bottles you switched off, and bottles that are finished
   - the same kind of spirit. A rye drink never offers another rye
   - anything already in the drink
   - flavored spirits (cherry, honey, coconut, coffee and so on), liqueurs, wines and bitters
3. It keeps at most two bottles of each kind, the first two by name in the alphabet.
4. Every kind gets one bottle before any kind gets a second. At ten bottles it stops.
5. Close relatives are listed first. For a whiskey drink that is the other whiskeys, for tequila it is mezcal.

So a bottle can be switched on and still not show on a drink. If you want a third bourbon to show, turn off one of the
first two and the next one takes its place.

If a spirit is missing under **Bottles to swap in**, one of these is the reason:

- Bar Assistant has it as out of stock.
- All bottles of it are finished on the Bottles page.
- It is a flavored one.
- It is a general entry like "Gin", and you have a real gin in stock. Then the real one is listed instead.
- Nothing in Bar Assistant, not its name and not the group it is in, says whether it is a gin, a rum, a bourbon and so on.

## Switch it all off for a night

For when the bar gets too busy for special wishes.

You need: the owner password. It works from a phone in the middle of the party.
Open: [streeter.cc/options/](https://streeter.cc/options/)

1. Turn off **Guests can change their drinks**. The list of drinks goes dim. That is all.
2. Guests can still order every drink the normal way, and drinks already in the queue keep their labels. Make those as asked.
3. A guest who still had **Make it yours** open, or has a changed drink in their round, sees "... can't be changed like that anymore. Changes are switched off right now." when they send. They tap **Drop that change and send** and get the drink the normal way.
4. To bring it back, turn the switch on again. All drinks and bottles are the way you left them.

## Not tried yet

These parts were built and tested with made-up data. As of 2026-12-28:

- Nobody has ordered a changed drink on the live site, or flipped a switch on the live Drink options page. Do one practice round before the party: open the bar, order something with a change, look at the ticket, then cancel the drink (**More**, then **Cancel drink**) and close the bar again (**Bar**, then **Close the bar**).
- None of it was tried on a real iPhone or iPad, or in the real Safari browser.
- The list of real bottles under **Bottles to swap in** was not checked against the real shelf. Look for bottles that are missing or under the wrong kind.
- The alert with changes in it was not checked on a real phone.
- The limits (ten bottles, two of a kind) are defaults the owner hasn't confirmed yet. Changing them takes a small code change.

Next: [6. Print the pack](06-print-the-pack.md)
