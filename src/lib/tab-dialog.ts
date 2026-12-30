// "Start a tab" / "Open your tab" dialog: the first order asks for a name (and an optional PIN),
// a guest with a PIN can bring their tab to another phone with code + PIN.
import { ApiError, friendlyError } from './api';
import { $, toast } from './dom';
import { openDialog, setupDialog } from './dialogs';
import { createTab, getTabKey, recoverTab } from './pos-api';
import { tabCode } from './pos-ui';
import type { Tab } from './pos-types';
import { rememberName, rememberedName } from './session';
import { refreshTab, setTab, tabState } from './tab';

const SIGNED_OUT = 'Your sign-in ended. Close this, scan the card at the bar again or sign in with the guest password, and try once more.';

let pending: ((tab: Tab) => void) | null = null;

function els() {
  const dialog = $<HTMLDialogElement>('#tab-dialog')!;
  const create = $<HTMLFormElement>('[data-tab-create]', dialog)!;
  const recover = $<HTMLFormElement>('[data-tab-recover]', dialog)!;
  return {
    dialog, create, recover,
    name: $<HTMLInputElement>('#tab-name', dialog)!,
    pin: $<HTMLInputElement>('#tab-pin', dialog)!,
    code: $<HTMLInputElement>('#tab-code', dialog)!,
    rpin: $<HTMLInputElement>('#tab-recover-pin', dialog)!,
    notice: $<HTMLElement>('[data-tab-notice]', dialog)!,
    lede: $<HTMLElement>('[data-tab-lede]', dialog)!,
  };
}

function show(mode: 'create' | 'recover') {
  const e = els();
  e.create.hidden = mode !== 'create';
  e.recover.hidden = mode !== 'recover';
  for (const f of [e.create, e.recover]) $('[data-error]', f)!.textContent = '';
  requestAnimationFrame(() => (mode === 'create' ? (e.name.value ? e.pin : e.name) : e.code).focus());
}

/**
 * Opens the dialog. `then` runs with the tab once one is open on this device (e.g. to send the round).
 * `notice` explains why we are asking again (the old tab key was not recognised).
 */
export function openTabDialog(opts: { mode?: 'create' | 'recover'; notice?: string; then?: (tab: Tab) => void; lede?: string } = {}) {
  const e = els();
  pending = opts.then ?? null;
  e.notice.hidden = !opts.notice;
  e.notice.textContent = opts.notice ?? '';
  e.lede.textContent = opts.lede ?? 'Your tab keeps your drinks together tonight and next time. Nothing to pay - it is on the house.';
  // Every time: on a shared phone the fields still hold what the last guest typed. A tab that is still open here
  // ("Switch to another tab") means somebody else is about to type.
  e.name.value = getTabKey() ? '' : rememberedName();
  e.code.value = '';
  e.pin.value = '';
  e.rpin.value = '';
  openDialog(e.dialog);
  show(opts.mode ?? 'create');
}

const pinOk = (v: string) => /^\d{4}$/.test(v);

function busy(form: HTMLFormElement, on: boolean, label = 'Open my tab') {
  const b = $<HTMLButtonElement>('[data-submit]', form)!;
  b.disabled = on;
  b.textContent = on ? 'Opening...' : label;
}

function done(tab: Tab, message: string, isNew = false) {
  setTab(null); // the drinks of the tab that was open here before
  // Surely no rounds yet. A first round that gets no answer can then be told from an older one (settleUnsure).
  if (isNew) tabState().mine = { tab, open: [], history: [] };
  setTab(tab);
  const { dialog } = els();
  dialog.close('ok');
  toast(message, 'success');
  void refreshTab();
  const next = pending;
  pending = null;
  next?.(tab);
}

export function setupTabDialog() {
  const e = els();
  setupDialog(e.dialog);
  e.dialog.addEventListener('close', () => {
    if (e.dialog.returnValue !== 'ok') pending = null;
  });
  $('[data-show-recover]', e.dialog)!.addEventListener('click', () => show('recover'));
  $('[data-show-create]', e.dialog)!.addEventListener('click', () => show('create'));
  // Digits only in PIN boxes; upper-case codes as they are typed.
  for (const pin of [e.pin, e.rpin]) pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); });
  e.code.addEventListener('input', () => { e.code.value = e.code.value.toUpperCase().replace(/[^#A-Z0-9]/g, '').slice(0, 5); });

  e.create.addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = $('[data-error]', e.create)!;
    const name = e.name.value.replace(/\s+/g, ' ').trim().slice(0, 40);
    const pin = e.pin.value.trim();
    e.name.removeAttribute('aria-invalid');
    e.pin.removeAttribute('aria-invalid');
    if (!name) {
      err.textContent = 'Add your name so the bartender knows who to call.';
      e.name.setAttribute('aria-invalid', 'true');
      return e.name.focus();
    }
    if (pin && !pinOk(pin)) {
      err.textContent = 'A PIN is exactly 4 digits. Or leave it empty.';
      e.pin.setAttribute('aria-invalid', 'true');
      return e.pin.focus();
    }
    busy(e.create, true);
    err.textContent = '';
    try {
      const tab = await createTab(name, pin || undefined);
      rememberName(name);
      done(tab, `Tab open: ${tab.name} ${tabCode(tab.code)}`, true);
    } catch (x) {
      err.textContent = x instanceof ApiError && x.kind === 'unauthorized' ? SIGNED_OUT : friendlyError(x);
    } finally {
      busy(e.create, false);
    }
  });

  e.recover.addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = $('[data-error]', e.recover)!;
    const code = e.code.value.replace(/^#/, '').trim().toUpperCase();
    const pin = e.rpin.value.trim();
    e.code.removeAttribute('aria-invalid');
    e.rpin.removeAttribute('aria-invalid');
    if (!/^[A-Z2-9]{4}$/.test(code)) {
      err.textContent = 'Your tab code is 4 letters and numbers, like #K7QD.';
      e.code.setAttribute('aria-invalid', 'true');
      return e.code.focus();
    }
    if (!pinOk(pin)) {
      err.textContent = 'Enter the 4 digit PIN you set on your tab.';
      e.rpin.setAttribute('aria-invalid', 'true');
      return e.rpin.focus();
    }
    busy(e.recover, true);
    err.textContent = '';
    try {
      const tab = await recoverTab(code, pin);
      done(tab, `Welcome back, ${tab.name}. Your tab is open on this phone.`);
    } catch (x) {
      const c = x instanceof ApiError ? x.code : null;
      if (c === 'bad_pin') {
        err.textContent = 'That code and PIN do not match a tab. Check both and try again.';
        e.rpin.value = '';
        e.rpin.setAttribute('aria-invalid', 'true');
        e.rpin.focus();
      } else if (c === 'tab_banned') {
        err.textContent = 'This tab has been closed by the bar. Talk to the bartender.';
      } else if (x instanceof ApiError && x.kind === 'unauthorized') {
        err.textContent = SIGNED_OUT;
      } else {
        // "locked" too: the API says how long, an hour for one tab or up to a day for the whole network.
        err.textContent = friendlyError(x);
      }
    } finally {
      busy(e.recover, false);
    }
  });
}
