// Web Push for the guest's tab: "buzz me when it is ready", even with the page closed.
// The subscription is sent with X-Tab-Key so the API ties it to the tab (contract: POST /push/subscribe).
import { api, ApiError } from './api';
import { getTabKey } from './pos-api';

const BOUND = 'streeters.push.v1'; // { endpoint, tab } we last registered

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

function bound(): { endpoint: string; tab: string } | null {
  try { return JSON.parse(localStorage.getItem(BOUND) ?? 'null'); } catch { return null; }
}

export async function pushEnabled(): Promise<boolean> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return !!sub && bound()?.endpoint === sub.endpoint && bound()?.tab === getTabKey();
}

function keyBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

async function send(sub: PushSubscription) {
  const tab = getTabKey();
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON(), headers: tab ? { 'X-Tab-Key': tab } : {} });
  try { localStorage.setItem(BOUND, JSON.stringify({ endpoint: sub.endpoint, tab })); } catch { /* ignore */ }
}

/** Must be called from a tap (permission prompt). Resolves to a short message for the UI. */
export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const support = pushSupport();
  if (support === 'ios-home-screen') return { ok: false, message: 'On iPhone, add this site to your Home Screen (Share, then Add to Home Screen) and open it from there to get alerts.' };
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
    if (sub && (bound()?.endpoint !== sub.endpoint || bound()?.tab !== getTabKey())) await send(sub);
  } catch { /* best effort */ }
}
