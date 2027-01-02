// The code in the QR codes that signs a guest in. Contract: InventoryAPI README, "Guest sign-in code".
import { site } from '../content/site';
import { api } from './api';
import type { Role } from './types';

/**
 * `code` is null while signing in by scanning is switched off. `keepsake` is the switch of the code on the wooden menu (KEEPSAKES
 * in party.ts), which a new code or a new guest password leaves alone. Not there when the API has no such code.
 */
export interface GuestLink { on: boolean; code: string | null; keepsake?: boolean }

export const getGuestLink = (signal?: AbortSignal) => api<GuestLink>('/guest-link', { signal });
export const switchGuestLink = (on: boolean) => api<GuestLink>('/guest-link', { method: 'POST', body: { on } });
export const switchKeepsake = (keepsake: boolean) => api<GuestLink>('/guest-link', { method: 'POST', body: { keepsake } });
export const newGuestCode = () => api<GuestLink>('/guest-link', { method: 'POST', body: { renew: true } });
export const loginWithCode = (code: string) =>
  api<{ role: Role; token: string }>('/login/link', { method: 'POST', body: { code }, auth: false, timeoutMs: 8000 });

/**
 * What a QR code points at: tonight's menu, or the menu with this slug. Browsers keep what is behind the # to themselves, so
 * the code is in no server's logs. Without a code, or once it is switched off, `signin` opens the password box.
 */
export const menuLink = (slug: string | null, code?: string | null) =>
  `${site.url}/menu/?${slug ? `m=${encodeURIComponent(slug)}&` : ''}signin${code ? `#g=${code}` : ''}`;

const KEPT = 'streeters.guestCode';

/**
 * The code this page was opened with. Takes it out of the address bar, so it is not shared or bookmarked by accident. This
 * tab keeps it until it worked or was refused (dropGuestCode): on bad Wi-Fi a reload or the next page tries it again.
 */
export function takeGuestCode(): string | null {
  if (location.hash.startsWith('#g=')) {
    const code = location.hash.slice(3);
    history.replaceState(history.state, '', location.pathname + location.search);
    try { sessionStorage.setItem(KEPT, code); } catch { /* storage is blocked: then it has this one try */ }
    return code;
  }
  try { return sessionStorage.getItem(KEPT); } catch { return null; }
}

/** Once somebody is signed in it has to go: it must not sign in the next person who picks up the phone. */
export function dropGuestCode() {
  try { sessionStorage.removeItem(KEPT); } catch { /* storage is blocked, so there is nothing in it */ }
}
