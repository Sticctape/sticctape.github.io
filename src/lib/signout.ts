// Signing out, and forgetting the guest's tab on this device.
// A phone or the bar iPad can be shared: a guest tab left behind after sign out would let the next person see
// (and order on) it, and keep buzzing the old owner's alerts. So sign out asks, whenever a tab is on this device.
import { clearCart } from './cart';
import { toast } from './dom';
import { forgetThisDevice, getTabKey } from './pos-api';
import { currentPushEndpoint, dropPush } from './push';
import { confirmAction } from './queue-ui';
import { clearSession, getSession } from './session';
import { setTab, tabState } from './tab';

/**
 * Forget the tab on this device: tell the API (drops the key and this phone's alerts there), then locally the
 * tab key, the cached tab, the remembered name and the push binding; with `round`, the unsent round too.
 * Needs the session still in place (the API call is signed in).
 */
export async function forgetTabHere(opts: { round?: boolean } = {}) {
  const endpoint = await currentPushEndpoint();
  try {
    await forgetThisDevice(endpoint);
  } catch { /* forgetThisDevice clears the key locally either way */ }
  await dropPush();
  if (opts.round) clearCart();
  setTab(null);
}

let busy = false;
/** The Sign out buttons (header menu, bar queue controls, owner page). */
export async function signOut() {
  if (busy) return;
  busy = true;
  try {
    if (getTabKey() && getSession()) {
      const forget = await confirmAction({
        title: 'Also forget your tab on this phone?',
        body: `Shared phone or iPad? Forget it, so the next person cannot see or order on your tab, and alerts stop coming here. ${tabState().tab?.has_pin
          ? 'Your tab stays on the bar\'s side: open it again with its code and PIN.'
          : 'Your tab has no PIN, so you could not open it again. To keep it, set a PIN on My tab first.'}`,
        ok: 'Forget my tab',
        cancel: 'Keep it here',
        danger: true,
      });
      if (forget) await forgetTabHere({ round: true });
    }
    clearSession();
    toast('Signed out.');
  } finally {
    busy = false;
  }
}
