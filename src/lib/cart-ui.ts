// The round (cart) drawer, the header / sticky cart buttons, and sending a round to the bar.
import { ApiError, friendlyError, getMenu } from './api';
import { barState, onBar, refreshBar } from './bar';
import { addCustomItem, addMenuItem, cartItems, clearCart, duplicateItem, hasCustomInCart, idempotencyKey, keepIdempotencyKey, MAX_ROUND, onCart, patchItem, removeItems, replaceCustom, replaceOptions, setUnsureSend, toNewItems, unsureSend, type CartItem, type UnsureSend } from './cart';
import { openCustomDialog } from './custom-dialog';
import { $, $$, h, PLACEHOLDER_IMG, toast } from './dom';
import { openDialog, setupDialog } from './dialogs';
import { getKioskKey } from './kiosk-api';
import { keepOffered, optionLines, type DrinkOptions, type Offer } from './options';
import { openOptionsDialog } from './options-dialog';
import { getTabKey, myRounds, placeRound } from './pos-api';
import { pushEnabled } from './push';
import { customSummary, tabCode } from './pos-ui';
import type { CustomSpec, Item, Round } from './pos-types';
import { canOrder, getSession, onSessionChange } from './session';
import { openSignIn } from './signin';
import { addRound, hasOpenCustom, onTab, tabMissing, tabState } from './tab';
import { openTabDialog } from './tab-dialog';
import type { Bar, MenuItem } from './types';

const MISSING_TAB = 'We could not find your tab on this phone. Start a new one, or open your old tab with its code and PIN. Your round is saved.';

/** Cart keys the server said are unavailable (86'd or off the menu) on the last send. */
let flagged = new Set<string>();
let sending = false;
let sent: Round | null = null;
/** The last send that failed: retrying the very same items must reuse its Idempotency-Key. */
let lastAttempt: { sig: string; key: string } | null = null;
const roundSig = (items: CartItem[]) => JSON.stringify([items.map(i => i.key), toNewItems(items)]);

const drawer = () => $<HTMLDialogElement>('#cart-drawer');
const isOut = (slug: string, bar: Bar | null = barState()) => !!bar?.eighty_six?.includes(slug);

// ---------------------------------------------------------------- entry points

function needSignIn(message: string, then: () => void) {
  if (canOrder(getSession()?.role)) return false;
  openSignIn({ message, then });
  return true;
}

/** "Add" on a menu card, the cocktail page or "Order again". */
export function addToRound(d: { slug: string; name: string; image?: string | null }, extra: { for_name?: string; notes?: string; options?: DrinkOptions | null } = {}) {
  if (needSignIn('Sign in to order. Type the guest password, or scan the card at the bar.', () => addToRound(d, extra))) return;
  const bar = barState();
  if (bar && !bar.open) return toast('The bar is closed right now. Ordering opens when the light comes on.', 'error');
  if (isOut(d.slug, bar)) return toast(`${d.name} is out tonight. Try something else.`, 'error');
  if (!addMenuItem(d, extra)) {
    toast(`A round is up to ${MAX_ROUND} drinks. Send this one, then start another.`, 'error');
    return openCart();
  }
  const n = cartItems().length;
  toast(`${d.name} added. ${n} in your round.`, 'success');
  bump();
}

/** How long a tap on "Make it yours" waits for the menu before it goes by what the page already has. */
const FRESH_OFFER_MS = 1500;
let tweakTaps = 0;
/** The drink whose tap is still waiting. */
let tweaking: string | null = null;

/** What the "Make it yours" button of a menu drink does. Undefined when nothing about the drink can be changed. */
export function tweakDrink(item: MenuItem | null) {
  const c = item?.cocktail;
  const offer = item?.options;
  if (!c || !offer) return undefined;
  return async (e?: Event) => {
    if (tweaking === c.slug) return; // already on its way: a second tap must not start the wait over
    if (cartItems().length >= MAX_ROUND) {
      toast(`A round is up to ${MAX_ROUND} drinks. Send this one, then start another.`, 'error');
      return openCart();
    }
    // The page may be hours old, and the owner can switch changes off or run out of a bottle at any time.
    const tap = ++tweakTaps;
    tweaking = c.slug;
    const btn = e?.currentTarget as HTMLElement | null | undefined;
    btn?.setAttribute('aria-disabled', 'true');
    const fresh = await Promise.race([loadOffers(), new Promise<false>(done => { setTimeout(done, FRESH_OFFER_MS, false); })]);
    btn?.removeAttribute('aria-disabled');
    if (tap !== tweakTaps) return; // another drink since: only the last tap opens
    tweaking = null;
    if ($('dialog[open]')) return; // the guest opened something else meanwhile
    const now = fresh ? offers.get(c.slug) : offer;
    if (!now) return toast(`${c.name} can't be changed right now. You can still add it as it is.`, 'error');
    openOptionsDialog({
      name: c.name, offer: now, then: options => addToRound({ slug: c.slug, name: c.name, image: c.thumb || c.image }, { options }),
    });
  };
}

/** What each drink on tonight's menu offers right now, for changing one that is already in the round. */
let offers = new Map<string, Offer>();
/** False when the menu could not be read. */
async function loadOffers() {
  try {
    const m = await getMenu();
    offers = new Map(m.categories.flatMap(c => c.items).flatMap(i => (i.slug && i.options ? [[i.slug, i.options]] : [])));
    return true;
  } catch {
    // The bar checks every option when the round is sent, so an older list does no harm.
    return false;
  }
}

/** Opens the custom builder (optionally pre-filled) and adds the result to the round. */
export function startCustom(spec?: CustomSpec, extra: { for_name?: string; notes?: string } = {}) {
  if (needSignIn('Sign in to order. Type the guest password, or scan the card at the bar.', () => startCustom(spec, extra))) return;
  const bar = barState();
  if (bar && !bar.open) return toast('The bar is closed right now. Custom requests open with the bar.', 'error');
  const why = customBlocked();
  if (why) {
    toast(why, 'error');
    return openCart();
  }
  if (cartItems().length >= MAX_ROUND) return toast(`A round is up to ${MAX_ROUND} drinks. Send this one first.`, 'error');
  openCustomDialog({
    spec,
    then: s => {
      addCustomItem(s, extra);
      openCart();
    },
  });
}

function customBlocked(): string | null {
  if (hasCustomInCart()) return 'One custom request per round. Edit the one in your round instead.';
  if (hasOpenCustom()) return 'Your custom request is still with the bartender. You can ask for another once it is done.';
  return null;
}

export function openCart() {
  const d = drawer();
  if (!d) return;
  sent = null;
  render();
  openDialog(d, cartItems().length ? null : $('[data-cart-custom]', d));
  renderBadges();
  void refreshBar();
  if (cartItems().some(i => i.type === 'menu')) void loadOffers().then(() => { if (d.open) render(); });
}

function bump() {
  for (const b of $$('[data-cart-count]')) {
    b.classList.remove('is-bumped');
    void b.offsetWidth; // restart the animation
    b.classList.add('is-bumped');
  }
}

// ---------------------------------------------------------------- rendering

function iconButton(label: string, path: string, onClick: () => void, cls = '') {
  return h('button', { class: `icon-btn icon-btn--sm ${cls}`, type: 'button', 'aria-label': label, onclick: onClick as EventListener },
    svg(path));
}
function svg(d: string) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}
const ICON = {
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
};

/** Everything a row shows except its two text fields. Same signature: the row stays, so nobody loses the box they type in. */
const isRowOut = (item: CartItem) => item.type === 'menu' && (isOut(item.slug) || flagged.has(item.key));
const rowSig = (item: CartItem) => JSON.stringify([{ ...item, for_name: '', notes: '' }, isRowOut(item), item.type === 'menu' && isOut(item.slug), item.type === 'menu' ? offers.get(item.slug) : null]);
const rows = new Map<string, { sig: string; el: HTMLLIElement; sync: (item: CartItem) => void; noteOpen: () => boolean }>();

/** The rows for these items, reusing the ones whose content did not change. */
function rowsFor(items: CartItem[]) {
  for (const key of rows.keys()) if (!items.some(i => i.key === key)) rows.delete(key);
  return items.map(item => {
    const sig = rowSig(item);
    const had = rows.get(item.key);
    if (had?.sig === sig) {
      had.sync(item);
      return had.el;
    }
    const made = row(item, had?.noteOpen());
    rows.set(item.key, { sig, ...made });
    return made.el;
  });
}

/** Puts `want` into the list without touching rows that are already in place: moving a focused field would blur it. */
function placeRows(list: HTMLElement, want: HTMLElement[]) {
  for (const el of [...list.children]) if (!want.includes(el as HTMLElement)) el.remove();
  want.forEach((el, n) => { if (list.children[n] !== el) list.insertBefore(el, list.children[n] ?? null); });
}

let rowSeq = 0;
function row(item: CartItem, noteOpen = false) {
  const id = `ci-${++rowSeq}`;
  const out = isRowOut(item);
  const title = item.type === 'menu' ? item.name : 'Custom request';
  const li = h('li', { class: `cart-item${out ? ' is-out' : ''}${item.type === 'custom' ? ' cart-item--custom' : ''}`, 'data-key': item.key });

  const media = item.type === 'menu'
    ? h('img', { class: 'cart-item__img', src: item.image || PLACEHOLDER_IMG, alt: '', width: 48, height: 48, loading: 'lazy' })
    : h('span', { class: 'cart-item__img cart-item__img--custom', 'aria-hidden': 'true' }, svg('M8 3h8l-1 7a3 3 0 0 1-6 0L8 3ZM12 13v7M8 21h8'));
  if (media instanceof HTMLImageElement) media.addEventListener('error', () => { if (media.getAttribute('src') !== PLACEHOLDER_IMG) media.src = PLACEHOLDER_IMG; }, { once: true });

  const info = h('div', { class: 'cart-item__info' },
    h('strong', { class: 'cart-item__name', id }, title),
    item.type === 'custom' ? h('span', { class: 'cart-item__sub' }, customSummary(item.custom)) : null,
    item.type === 'menu' && item.options ? h('span', { class: 'cart-item__options' }, optionLines(item.options).join(', ')) : null,
    item.type === 'custom' && item.custom.description ? h('span', { class: 'cart-item__sub cart-item__quote' }, `"${item.custom.description}"`) : null,
    item.type === 'custom' && item.custom.avoid ? h('span', { class: 'cart-item__avoid' }, `Avoid: ${item.custom.avoid}`) : null,
    out ? h('span', { class: 'badge badge--out' }, flagged.has(item.key) && !isOut((item as { slug: string }).slug) ? 'Not available' : 'Out tonight') : null,
  );
  const removeLabel = (forName: string) => `Remove ${title}${forName ? ` for ${forName}` : ''}`;
  const remove = iconButton(removeLabel(item.for_name), ICON.trash, () => {
    flagged.delete(item.key);
    removeItems([item.key]);
    requestAnimationFrame(() => ($<HTMLElement>('.cart-item input', drawer()!) ?? $<HTMLElement>('[data-cart-custom]', drawer()!))?.focus());
  }, 'icon-btn--quiet');
  const actions = h('div', { class: 'cart-item__actions' },
    item.type === 'custom'
      ? iconButton('Edit custom request', ICON.edit, () => openCustomDialog({ spec: item.custom, editing: true, then: s => replaceCustom(item.key, s) }))
      : iconButton(`Add another ${item.name}`, ICON.plus, () => {
        if (!duplicateItem(item.key)) toast(`A round is up to ${MAX_ROUND} drinks.`, 'error');
        else requestAnimationFrame(() => {
          const now = cartItems();
          $<HTMLInputElement>(`[data-key="${now[now.findIndex(i => i.key === item.key) + 1]?.key}"] input`, drawer()!)?.focus();
        });
      }),
    remove,
  );

  const forInput = h('input', {
    class: 'input input--sm', id: `${id}-for`, type: 'text', maxlength: 40, autocomplete: 'off', autocapitalize: 'words',
    placeholder: 'Me', 'aria-describedby': id,
  });
  forInput.value = item.for_name;
  forInput.addEventListener('input', () => {
    patchItem(item.key, { for_name: forInput.value });
    remove.setAttribute('aria-label', removeLabel(forInput.value));
  });
  const note = h('textarea', { class: 'textarea textarea--sm', id: `${id}-note`, maxlength: 120, rows: 2, placeholder: item.type === 'custom' ? 'Anything else for the bartender' : 'No egg white, extra garnish...' });
  note.value = item.notes;
  note.addEventListener('input', () => patchItem(item.key, { notes: note.value }));
  const noteWrap = h('div', { class: 'field field--tight' }, h('label', { for: `${id}-note` }, 'Note'), note);
  noteWrap.hidden = !item.notes && !noteOpen;
  const noteBtn = h('button', { class: 'linkish', type: 'button', 'aria-expanded': String(!!item.notes), 'aria-controls': `${id}-note` }, item.notes ? 'Note' : 'Add a note');
  noteBtn.hidden = !noteWrap.hidden;
  noteBtn.addEventListener('click', () => {
    noteWrap.hidden = false;
    noteBtn.hidden = true;
    note.focus();
  });

  const offer = item.type === 'menu' ? offers.get(item.slug) : undefined;
  const tweak = item.type === 'menu' && offer ? h('button', {
    class: 'linkish', type: 'button', 'aria-label': `${item.options ? 'Change it' : 'Make it yours'}: ${item.name}`,
    onclick: (() => openOptionsDialog({ name: item.name, offer: offers.get(item.slug) ?? offer, chosen: item.options, editing: true, then: o => replaceOptions(item.key, o) })) as EventListener,
  }, item.options ? 'Change it' : 'Make it yours') : null;

  li.append(
    h('div', { class: 'cart-item__top' }, media, info, actions),
    h('div', { class: 'cart-item__fields' },
      h('div', { class: 'field field--tight field--inline' }, h('label', { for: `${id}-for` }, 'For'), forInput),
      tweak ?? '',
      noteBtn,
    ),
    noteWrap,
  );
  // The same drink edited somewhere else (another browser tab): take over its text. While typing here the two are always
  // equal, because every keystroke is stored at once, so the box being typed in is never touched.
  const sync = (now: CartItem) => {
    if (forInput.value !== now.for_name) {
      forInput.value = now.for_name;
      remove.setAttribute('aria-label', removeLabel(now.for_name));
    }
    if (note.value !== now.notes) {
      note.value = now.notes;
      if (now.notes) {
        noteWrap.hidden = false;
        noteBtn.hidden = true;
      }
    }
  };
  return { el: li, sync, noteOpen: () => !noteWrap.hidden };
}

function notice(bar: Bar | null) {
  const tab = tabState();
  if (tab.problem === 'banned') return h('p', { class: 'notice notice--danger' }, 'This tab has been closed by the bar. Talk to the bartender.');
  if (bar && !bar.open) return h('p', { class: 'notice notice--warn' }, 'The bar is closed. Your round stays here until it opens.');
  if (bar?.paused) return h('p', { class: 'notice notice--warn' }, h('strong', {}, 'Orders are paused. '), bar.pause_message || 'The bartender is catching up. Your round stays here - send it in a few minutes.');
  return null;
}

function render() {
  const d = drawer();
  if (!d) return;
  const items = cartItems();
  const bar = barState();
  const tab = tabState();
  // Forget flags for items that left the round.
  flagged = new Set([...flagged].filter(k => items.some(i => i.key === k)));

  const tabLine = $('[data-cart-tab]', d)!;
  tabLine.textContent = tab.tab ? `On ${tab.tab.name}'s tab ${tabCode(tab.tab.code)}` : getTabKey() ? 'On your tab' : 'You will open a tab when you send';

  const sentBox = $('[data-cart-sent]', d)!;
  const list = $('[data-cart-list]', d)!;
  const empty = $('[data-cart-empty]', d)!;
  const more = $('.cart__more', d)!;
  const send = $<HTMLButtonElement>('[data-cart-send]', d)!;
  const err = $('[data-cart-error]', d)!;
  const noticeHost = $('[data-cart-notice]', d)!;

  if (sent) {
    sentBox.hidden = false;
    list.hidden = true;
    empty.hidden = true;
    more.hidden = true;
    noticeHost.replaceChildren();
    send.hidden = true;
    err.replaceChildren();
    return;
  }
  sentBox.hidden = true;
  list.hidden = false;
  more.hidden = false;
  send.hidden = false;
  noticeHost.replaceChildren(notice(bar) ?? '');

  // This runs on every poll. Only a row that really changed is made again; its focus goes to the new one.
  const active = document.activeElement as HTMLElement | null;
  const activeKey = active?.closest<HTMLElement>('[data-key]')?.dataset.key;
  placeRows(list, rowsFor(items));
  // Nothing in the round can change while it is on its way (inert, plus disabled controls for older Safari).
  list.inert = sending;
  list.setAttribute('aria-busy', sending ? 'true' : 'false');
  for (const c of $$<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement>('button, input, textarea', list)) c.disabled = sending;
  if (active && activeKey && !active.isConnected && d.open) {
    const again = $<HTMLElement>(`[data-key="${activeKey}"] ${active.tagName.toLowerCase()}`, list);
    again?.focus();
    if ((again instanceof HTMLInputElement || again instanceof HTMLTextAreaElement) && 'selectionStart' in active) {
      const { selectionStart, selectionEnd } = active as HTMLInputElement;
      again.setSelectionRange(selectionStart, selectionEnd);
    }
  }
  empty.hidden = items.length > 0;

  const customBtn = $<HTMLButtonElement>('[data-cart-custom]', d)!;
  const hint = $('[data-cart-custom-hint]', d)!;
  const why = customBlocked() ?? (items.length >= MAX_ROUND ? `A round is up to ${MAX_ROUND} drinks.` : null);
  customBtn.disabled = sending || !!why || !!(bar && !bar.open);
  hint.hidden = !why;
  hint.textContent = why ?? '';

  const n = items.length;
  const closed = !!(bar && !bar.open);
  const paused = !!bar?.paused;
  send.disabled = sending || !n || closed || tab.problem === 'banned';
  send.textContent = sending ? 'Sending...' : closed ? 'The bar is closed' : paused ? 'Try sending anyway' : n ? `Send round of ${n} to the bar` : 'Send to the bar';
  send.classList.toggle('btn--primary', !paused);
}

function renderBadges() {
  const n = cartItems().length;
  for (const b of $$('[data-cart-count]')) {
    b.textContent = String(n);
    b.hidden = n === 0;
  }
  for (const btn of $$('[data-open-cart]')) {
    btn.setAttribute('aria-label', n ? `Your round, ${n} drink${n === 1 ? '' : 's'}` : 'Your round');
  }
  const bar = $('[data-cart-bar]');
  if (bar) {
    const show = n > 0 && !drawer()?.open;
    bar.hidden = !show;
    document.documentElement.classList.toggle('has-cartbar', show);
    $('[data-cart-bar-count]', bar)!.textContent = String(n);
    $('[data-cart-bar-label]', bar)!.textContent = n === 1 ? '1 drink in your round' : `${n} drinks in your round`;
  }
  // The header cart button only matters to people who can order (or who have a round waiting).
  const show = canOrder(getSession()?.role) || n > 0;
  for (const btn of $$('[data-cart-toggle]')) btn.hidden = !show;
}

function renderTabLink() {
  const t = tabState();
  const open = (t.mine?.open ?? []).flatMap(r => r.items).filter(i => ['received', 'needs_reply', 'making', 'ready'].includes(i.status));
  const ready = open.some(i => i.status === 'ready');
  const question = open.some(i => i.status === 'needs_reply');
  for (const a of $$('[data-tab-link]')) {
    a.hidden = !getTabKey() || !canOrder(getSession()?.role);
    a.classList.toggle('is-ready', ready);
    a.classList.toggle('is-question', question && !ready);
    a.setAttribute('aria-label', open.length ? `My tab, ${open.length} on the way${ready ? ', ready to grab' : question ? ', the bartender has a question' : ''}` : 'My tab');
  }
  for (const b of $$('[data-tab-count]')) {
    b.textContent = String(open.length);
    b.hidden = open.length === 0;
  }
}

// ---------------------------------------------------------------- sending

function problem(message: string, actions: { label: string; onClick: () => void; primary?: boolean }[] = []) {
  const err = $('[data-cart-error]', drawer()!)!;
  const text = h('p', {}, message);
  err.replaceChildren(
    text,
    actions.length ? h('div', { class: 'cart__problem-actions' }, ...actions.map(a => h('button', { class: `btn btn--sm${a.primary ? ' btn--primary' : ''}`, type: 'button', onclick: a.onClick as EventListener }, a.label))) : '',
  );
  return text;
}

export async function sendRound() {
  const d = drawer();
  if (!d || sending) return;
  const items = cartItems();
  if (!items.length) return;
  if (needSignIn('Your sign-in ended. Sign in again to send your round - it is saved.', () => { openCart(); void sendRound(); })) return;
  if (!getTabKey()) {
    openTabDialog({
      notice: tabState().problem === 'missing' ? MISSING_TAB : undefined,
      then: () => { if (!d.open) openCart(); void sendRound(); },
    });
    return;
  }
  $('[data-cart-error]', d)!.replaceChildren();
  sending = true;
  render();
  // Freeze exactly what is being sent. Edits from another browser tab can still land while this is in flight;
  // they must neither change this request nor give a retry of it a new key.
  const sentItems = [...items];
  const sig = roundSig(sentItems);
  const key = lastAttempt?.sig === sig ? lastAttempt.key : idempotencyKey();
  // An earlier send got no answer and the round has changed since, so this one would go with a new key: the
  // server could no longer tell it is the same round. Check first whether that earlier one reached the bar.
  // Also when this one has other drinks: a guest who swapped a drink must hear that the first one is coming.
  const unsure = unsureSend();
  if (unsure && unsure.key !== key) {
    const settled = await settleUnsure(unsure);
    if (settled !== 'not_sent') {
      sending = false;
      render();
      return;
    }
  }
  // Noted before it leaves, not when it fails: the page can die while it is on its way (a reload, an empty battery)
  // and it may still arrive. A retry keeps the note of the first try, with its time and known rounds.
  if (unsure?.key !== key) setUnsureSend({ key, at: Date.now(), keys: sentItems.map(i => i.key), drinks: sentItems.map(drinkSig), known: knownRoundIds() });
  try {
    const round = await placeRound(toNewItems(sentItems), key);
    lastAttempt = null;
    setUnsureSend(null);
    // Only now is the key spent. Remove just what was sent: anything added meanwhile (another tab) stays.
    const sentKeys = sentItems.map(i => i.key);
    if (cartItems().every(i => sentKeys.includes(i.key))) clearCart();
    else removeItems(sentKeys);
    for (const k of sentKeys) flagged.delete(k);
    sent = round;
    addRound(round);
    showSent(round);
  } catch (err) {
    lastAttempt = { sig, key };
    if (roundSig(cartItems()) === sig) keepIdempotencyKey(key);
    // Any other refusal means the server has no round for this key (it would have replayed it). Never put the note
    // back here: the phone may have been forgotten meanwhile.
    if (err instanceof ApiError && !saysNothing(err) && unsureSend()?.key === key) setUnsureSend(null);
    handleSendError(err, sentItems);
  } finally {
    sending = false;
    render();
  }
}

/** No answer, or a refusal from before the API looked for the round (sign-in ended, tab unknown or closed): an earlier try may have landed. */
const saysNothing = (err: ApiError) => err.kind === 'network' || err.kind === 'server' || err.kind === 'unauthorized' || err.code === 'tab_banned';
const drinkSig = (i: CartItem) => (i.type === 'menu' ? `menu:${i.slug}` : 'custom');
const knownRoundIds = () => {
  const m = tabState().mine;
  return m ? [...m.open, ...m.history.flatMap(n => n.rounds)].map(r => r.id) : null;
};
const isComing = (i: Item) => i.status !== 'cancelled' && i.status !== 'declined';
/** Rounds can be stamped by the server a little before this device's clock says the send left. */
const CLOCK_SLACK_MS = 2 * 60 * 1000;

/**
 * Did the send that got no answer reach the bar? Looks for a round on the tab that is not one we knew of, was
 * created after that send left, has the same drinks, and was not cancelled or declined as a whole. If so it counts as
 * sent: its drinks leave the cart, it shows on My tab, and the guest is told before anything else goes out.
 */
async function settleUnsure(u: UnsureSend): Promise<'sent' | 'not_sent' | 'unknown'> {
  let rounds: Round[];
  try {
    const m = await myRounds();
    rounds = [...m.open, ...m.history.flatMap(n => n.rounds)];
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'server') {
      // The connection works and only this check fails, so the round may well get through: never a dead end.
      problem('We could not check whether your earlier round reached the bar. Try again in a moment. If you send this one anyway, a drink you already ordered could come twice.', [
        { label: 'Try again', primary: true, onClick: () => void sendRound() },
        { label: 'Send anyway', onClick: () => { setUnsureSend(null); void sendRound(); } },
      ]);
      return 'unknown';
    }
    if (err instanceof ApiError && err.kind === 'network') {
      problem('We still could not reach the bar. Your round is saved - tap Try again. It will not be sent twice.', [{ label: 'Try again', primary: true, onClick: () => void sendRound() }]);
      return 'unknown';
    }
    if (err instanceof ApiError && saysNothing(err)) {
      handleSendError(err, cartItems()); // sign in or open a tab first, then this check runs again
      return 'unknown';
    }
    setUnsureSend(null);
    return 'not_sent';
  }
  const want = [...u.drinks].sort().join();
  // Without a list of rounds known before the send, an older identical round could be mistaken for it, so
  // only rounds stamped after the send left count (no clock slack). Wrongly dropping an unsent drink is
  // worse than the rare double round a fast device clock could cause here.
  const known = new Set(u.known ?? []);
  const since = u.known ? u.at - CLOCK_SLACK_MS : u.at;
  const landed = rounds.find(r => !known.has(r.id)
    && Date.parse(r.created_at) >= since
    && r.items.some(isComing)
    && r.items.map(i => (i.type === 'menu' ? `menu:${i.cocktail_slug}` : 'custom')).sort().join() === want);
  setUnsureSend(null);
  if (!landed) return 'not_sent';
  lastAttempt = null;
  const keys = u.keys.filter(k => cartItems().some(i => i.key === k));
  if (keys.length) removeItems(keys);
  for (const k of u.keys) flagged.delete(k);
  addRound(landed);
  if (!cartItems().length) {
    sent = landed;
    showSent(landed);
  } else {
    const names = landed.items.filter(isComing).map(i => (i.type === 'menu' ? i.cocktail_name : 'your custom request')).join(', ');
    problem(`Your earlier round did reach the bar after all: ${names}. Send what is in this one only if you want it on top of that.`);
  }
  return 'sent';
}

/** The drinks a refusal is about: their cart keys and names. */
function refusedDrinks(err: ApiError, items: CartItem[]) {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  return {
    keys: list(err.data.items).flatMap(n => (typeof n === 'number' && items[n] ? [items[n].key] : [])),
    names: list(err.data.names).filter((n): n is string => typeof n === 'string'),
  };
}

function handleSendError(err: unknown, items: CartItem[]) {
  if (!(err instanceof ApiError)) return problem(friendlyError(err), [{ label: 'Try again', onClick: () => void sendRound(), primary: true }]);
  const code = err.code;
  switch (code) {
    case 'tab_required':
      tabMissing();
      openTabDialog({
        notice: MISSING_TAB,
        then: () => { openCart(); void sendRound(); },
      });
      return problem('Open a tab to send your round.');
    case 'tab_banned':
      tabState().problem = 'banned';
      return problem('This tab has been closed by the bar. Talk to the bartender.');
    case 'closed':
      void refreshBar();
      return problem('The bar just closed. Your round stays here for next time.');
    case 'paused': {
      void refreshBar();
      const msg = typeof err.data.message === 'string' && err.data.message ? err.data.message : null;
      return problem(`Orders are paused${msg ? `: ${msg}` : ' for a moment'}. Your round is saved - try again in a few minutes.`, [{ label: 'Try again', onClick: () => void sendRound() }]);
    }
    case 'unavailable': {
      const { keys, names } = refusedDrinks(err, items);
      for (const k of keys) flagged.add(k);
      void refreshBar();
      render();
      // A drink that left the menu has no name on the bar's side any more, only here.
      const known = items.flatMap(i => (keys.includes(i.key) && i.type === 'menu' ? [i.name] : []));
      const what = [...new Set(known.length ? known : names)].join(', ') || 'Some drinks';
      const rest = items.length - keys.length;
      return problem(`${what} just ran out or came off the menu.`, rest > 0
        ? [{ label: `Remove ${keys.length === 1 ? 'it' : 'them'} and send the rest`, primary: true, onClick: () => { removeItems(keys); void sendRound(); } }]
        : [{ label: `Remove ${keys.length === 1 ? 'it' : 'them'}`, onClick: () => removeItems(keys) }]);
    }
    case 'option_unavailable': {
      const { keys, names } = refusedDrinks(err, items);
      const what = [...new Set(names)].join(', ') || 'One of your drinks';
      const drop = async () => {
        await fresh;
        for (const i of cartItems()) {
          if (i.type !== 'menu' || !i.options || !keys.includes(i.key)) continue;
          const kept = keepOffered(i.options, offers.get(i.slug));
          // The menu can lag a few seconds behind: when it still shows everything, let go of all of it.
          replaceOptions(i.key, optionLines(kept).join() === optionLines(i.options).join() ? null : kept);
        }
        void sendRound();
      };
      const text = problem(`${what} can't be changed like that anymore. The bar may have just run out of something.`, [
        { label: 'Drop that change and send', primary: true, onClick: () => void drop() },
      ]);
      const fresh = loadOffers().then(ok => {
        if (drawer()?.open) render(); // so "Change it" only shows what is left
        // Nothing at all left to change: that is the owner's switch, not an empty bottle.
        if (ok && items.every(i => i.type !== 'menu' || !keys.includes(i.key) || !offers.has(i.slug))) text.textContent = `${what} can't be changed like that anymore. Changes are switched off right now.`;
      });
      return;
    }
    case 'custom_limit': {
      const custom = items.filter(i => i.type === 'custom').map(i => i.key);
      const rest = items.length - custom.length;
      return problem('One custom request at a time. The bartender is still working on your last one.', rest > 0
        ? [{ label: 'Remove the custom and send the rest', primary: true, onClick: () => { removeItems(custom); void sendRound(); } }]
        : []);
    }
    case 'too_many_open':
      return problem(err.message || 'You have plenty on the way. Grab those first, then send this round.', [{ label: 'See My tab', onClick: () => location.assign('/orders/') }]);
    case 'conflict': // something changed on the bar's side mid-send; the same send again is safe
      return problem(err.message || 'Something changed, please try again.', [{ label: 'Try again', primary: true, onClick: () => void sendRound() }]);
    case 'rate_limited':
      return problem(err.message || 'Easy there - too many rounds at once. Try again in a minute.', [{ label: 'Try again', onClick: () => void sendRound() }]);
    case 'bad_request': // the API's code for a 400 (validation)
    case 'invalid':
      return problem(err.message || 'Something in this round was not right. Check the names and notes.');
  }
  if (err.kind === 'unauthorized') {
    openSignIn({ message: 'Your sign-in ended. Sign in again to send your round - it is saved.', then: () => { openCart(); void sendRound(); } });
    return problem('Sign in again to send your round.');
  }
  if (err.kind === 'network' || err.kind === 'server') {
    // Same key on retry, so a round that did reach the bar is not made twice.
    return problem('We could not reach the bar. Your round is saved - tap Try again. It will not be sent twice.', [{ label: 'Try again', primary: true, onClick: () => void sendRound() }]);
  }
  return problem(err.message || friendlyError(err));
}

function showSent(round: Round) {
  const d = drawer()!;
  const box = $('[data-cart-sent]', d)!;
  const n = round.items.length;
  // Only promise a buzz on a phone that has alerts on.
  const news = h('p', { class: 'muted' }, 'Keep My tab open: it chimes when your drink is ready. You can turn on alerts there too.');
  void pushEnabled().then(on => { if (on) news.textContent = 'We will buzz this phone when it is ready. Keep My tab open to watch it move.'; });
  box.replaceChildren(
    h('p', { class: 'eyebrow' }, 'Sent to the bar'),
    h('h3', { class: 'cart__sent-title' }, n === 1 ? 'Your drink is in the queue' : `Your round of ${n} is in the queue`),
    h('ul', { class: 'cart__sent-list' }, ...round.items.map(i => h('li', {},
      h('span', {}, i.type === 'custom' ? 'Custom request' : i.cocktail_name),
      i.for_name ? h('span', { class: 'muted' }, ` for ${i.for_name}`) : null,
      i.options ? h('span', { class: 'cart__sent-options' }, optionLines(i.options).join(', ')) : null))),
    news,
    h('div', { class: 'cart__sent-actions' },
      h('a', { class: 'btn btn--primary btn--block', href: '/orders/' }, 'Follow it on My tab'),
      h('button', { class: 'btn btn--ghost btn--block', type: 'button', 'data-close': true }, 'Keep browsing')),
  );
  render();
  box.focus();
}

// ---------------------------------------------------------------- setup

export function setupCart() {
  const d = drawer();
  if (d) {
    setupDialog(d);
    $('[data-cart-send]', d)!.addEventListener('click', () => void sendRound());
    $('[data-cart-custom]', d)!.addEventListener('click', () => startCustom());
    d.addEventListener('close', () => {
      sent = null;
      renderBadges();
    });
  }
  for (const b of $$('[data-open-cart]')) b.addEventListener('click', openCart);
  onCart(() => {
    if (sent && cartItems().length) sent = null;
    // Nothing left that a message could be about, and the phone may go to the next guest.
    if (d && !sending && !cartItems().length) $('[data-cart-error]', d)!.replaceChildren();
    if (d?.open) render();
    renderBadges();
  });
  onTab(() => {
    renderTabLink();
    if (d?.open) render();
  });
  onBar(() => {
    if (d?.open) render();
  });
  onSessionChange(() => {
    renderBadges();
    renderTabLink();
  });
  renderBadges();
  renderTabLink();
  // /menu/?cart opens the round straight away (used by "Order again" links and the service worker).
  if (new URLSearchParams(location.search).has('cart') && !getKioskKey()) openCart();
}
