import { ApiError, friendlyError, login } from './api';
import { $ } from './dom';
import { openDialog, setupDialog } from './dialogs';
import { dropGuestCode, loginWithCode } from './guest-link';
import { getSession, onSessionChange, ROLE_LABEL, setSession, StorageBlocked } from './session';
import { toast } from './dom';
import type { Role } from './types';

let pending: ((role: Role) => void) | null = null;

function els() {
  const dialog = $<HTMLDialogElement>('#signin-dialog')!;
  const form = $<HTMLFormElement>('[data-signin-form]', dialog)!;
  const input = $<HTMLInputElement>('#signin-password', dialog)!;
  const error = $<HTMLElement>('[data-error]', dialog)!;
  const submit = $<HTMLButtonElement>('button[type="submit"]', dialog)!;
  return { dialog, form, input, error, submit };
}

/** Opens the sign-in dialog. `then` runs after a successful sign in (e.g. to resume an order). */
export function openSignIn(opts: { message?: string; then?: (role: Role) => void } = {}) {
  const { dialog, input, error } = els();
  pending = opts.then ?? null;
  error.textContent = opts.message ?? '';
  input.value = '';
  input.removeAttribute('aria-invalid');
  openDialog(dialog, input);
}

function signedIn({ role, token }: { role: Role; token: string }) {
  setSession(role, token); // closes the box too, see setupSignIn
  toast(`Signed in as ${ROLE_LABEL[role].toLowerCase()}.`, 'success');
  const next = pending;
  pending = null;
  next?.(role);
}

const problem = (err: unknown) => (err instanceof StorageBlocked
  ? 'Your browser would not save the sign-in. Allow cookies for this site or free up some space, then try again.' : friendlyError(err));

/** One more try when the connection drops: phones do that for a moment while they join the Wi-Fi. */
const tryCode = (code: string) => loginWithCode(code).catch(async err => {
  if (!(err instanceof ApiError) || err.kind !== 'network') throw err;
  await new Promise(done => setTimeout(done, 1500));
  return loginWithCode(code);
});

/**
 * Signs in with the code from a scanned card. When that fails the password box opens and says why, but only where the card
 * leads (`asked`). A page that tries a code again which didn't get through before keeps quiet about it.
 */
export async function signInWithCode(code: string, asked: boolean) {
  const slow = asked ? setTimeout(() => toast('Signing you in...'), 700) : undefined;
  try {
    const login = await tryCode(code);
    // Somebody typed a password in the meantime: that one counts.
    if (!getSession()) signedIn(login);
  } catch (err) {
    if (getSession()) return;
    const refused = err instanceof ApiError && (err.kind === 'forbidden' || err.kind === 'not_found');
    if (refused) dropGuestCode();
    if (!asked) return;
    const message = refused ? 'This card can\'t sign you in any more. Type the password, or ask at the bar.'
      : err instanceof StorageBlocked ? problem(err) : `${problem(err).replace(/\.$/, '')}. Reload this page or scan the card again.`;
    const { dialog, error } = els();
    if (dialog.open) error.textContent = message; // keep what is being typed
    else openSignIn({ message });
  } finally {
    clearTimeout(slow);
  }
}

export function setupSignIn() {
  const { dialog, form, input, error, submit } = els();
  setupDialog(dialog);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const password = input.value.trim();
    if (!password) {
      error.textContent = 'Enter the password.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Checking...';
    error.textContent = '';
    try {
      signedIn(await login(password));
    } catch (err) {
      input.setAttribute('aria-invalid', 'true');
      error.textContent = err instanceof ApiError && err.kind === 'unauthorized' ? 'That password did not work. Try again.' : problem(err);
      input.select();
    } finally {
      submit.disabled = false;
      submit.textContent = 'Sign in';
    }
  });
  dialog.addEventListener('close', () => { pending = null; });
  // Also when it happened in another tab, like the one the camera opened after a scan.
  onSessionChange(s => {
    if (!s) return;
    dropGuestCode();
    if (dialog.open) dialog.close();
  });
}
