// Web Push for the guest's tab: "buzz me when it is ready", even with the page closed.
// The subscription is sent with X-Tab-Key so the API ties it to the tab (contract: POST /push/subscribe).
import { api, ApiError } from './api';
import { getTabKey } from './pos-api';

const BOUND = 'streeters.push.v1'; // { endpoint, tab: short hash of the tab key } we last registered

export type PushSupport = 'ok' | 'ios-home-screen' | 'unsupported' | 'denied';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function pushSupport(): PushSupport {
  const has = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // iPhone Safari only offers Web Push to sites added to the Home Screen (iOS 16.4+).
  if (isIos() && !standalone()) return 'ios-home-screen';
  if (!has || !window.isSecureContext) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

/** Not a secret-keeping hash, just enough to tell "same tab key" without storing the key twice (FNV-1a). */
function keyHash(key: string | null): string {
  if (!key) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return `h${(h >>> 0).toString(36)}`;
}

function bound(): { endpoint: string; tab: string } | null {
  try {
    const b = JSON.parse(localStorage.getItem(BOUND) ?? 'null') as { endpoint?: unknown; tab?: unknown } | null;
    if (!b || typeof b.endpoint !== 'string') return null;
    let tab = typeof b.tab === 'string' ? b.tab : '';
    // Older builds stored the raw tab key here: replace it with its hash.
    if (tab && !/^h[0-9a-z]{1,7}$/.test(tab)) {
      tab = keyHash(tab);
      localStorage.setItem(BOUND, JSON.stringify({ endpoint: b.endpoint, tab }));
    }
    return { endpoint: b.endpoint, tab };
  } catch { return null; }
}
// Scrub a raw tab key left by an older build as soon as this module loads.
bound();

const boundTo = (sub: PushSubscription) => { const b = bound(); return !!b && b.endpoint === sub.endpoint && b.tab === keyHash(getTabKey()); };

export async function pushEnabled(): Promise<boolean> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return !!sub && boundTo(sub);
}

let keyCheck: Promise<boolean> | null = null;
/** False when the API answers 503 on GET /push/key (alerts not configured), so the page can hide the button. */
export function pushConfigured(): Promise<boolean> {
  keyCheck ??= api<{ key: string }>('/push/key')
    .then(r => typeof r?.key === 'string' && r.key.length > 0)
    .catch(err => {
      if (err instanceof ApiError && err.status === 503) return false;
      keyCheck = null; // network blip: ask again next time, show the button meanwhile
      return true;
    });
  return keyCheck;
}

/** The push endpoint this browser is subscribed with, if any (sent along when forgetting this phone). */
export async function currentPushEndpoint(): Promise<string | undefined> {
  try {
    if (!('serviceWorker' in navigator)) return undefined;
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager?.getSubscription())?.endpoint ?? undefined;
  } catch { return undefined; }
}

/** Forget this phone: unsubscribe the browser and drop our record of it. Best effort. */
export async function dropPush() {
  try { localStorage.removeItem(BOUND); } catch { /* ignore */ }
  try {
    if (!('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager?.getSubscription())?.unsubscribe();
  } catch { /* ignore */ }
}

function keyBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

async function send(sub: PushSubscription) {
  const tab = getTabKey();
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON(), headers: tab ? { 'X-Tab-Key': tab } : {} });
  try { localStorage.setItem(BOUND, JSON.stringify({ endpoint: sub.endpoint, tab: keyHash(tab) })); } catch { /* ignore */ }
}

/** Must be called from a tap (permission prompt). Resolves to a short message for the UI. */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const support = pushSupport();
  if (support === 'ios-home-screen') return { ok: false, message: 'On iPhone, alerts need this site on your Home Screen (Share, then Add to Home Screen). Set a PIN first: you sign in again there and open your tab with its code and PIN.' };
  if (support === 'unsupported') return { ok: false, message: 'This browser cannot do alerts. Keep this page open and it will chime when your drink is ready.' };
  if (support === 'denied') return { ok: false, message: 'Alerts are blocked for this site. Turn them on in your browser settings.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'No alerts then. Keep this page open and it will chime when your drink is ready.' };
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await api<{ key: string }>('/push/key');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    }
    await send(sub);
    return { ok: true, message: 'Alerts are on. We will buzz this phone when your drink is ready.' };
  } catch (err) {
    if (err instanceof ApiError && err.status === 503) return { ok: false, message: 'The bar has not switched alerts on yet. Keep this page open and it will chime instead.' };
    return { ok: false, message: 'Could not turn on alerts here. Keep this page open and it will chime when your drink is ready.' };
  }
}

/** After the tab changes on this device (new tab, recovered), point the existing subscription at it. */
export async function rebindPush() {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted' || !getTabKey()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub && !boundTo(sub)) await send(sub);
  } catch { /* best effort */ }
}
