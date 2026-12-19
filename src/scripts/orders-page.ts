import { $ } from '../lib/dom';
import { refreshOrders, startPolling } from '../lib/orders';
import { toast } from '../lib/dom';

const cta = $('[data-notify]');
const btn = $<HTMLButtonElement>('[data-notify-btn]');
if (cta && btn && 'Notification' in window && Notification.permission === 'default') {
  cta.hidden = false;
  btn.addEventListener('click', async () => {
    const result = await Notification.requestPermission();
    cta.hidden = true;
    if (result === 'granted') {
      navigator.serviceWorker?.register('/sw.js').catch(() => {});
      toast('Alerts are on. Keep this page open in the background.', 'success');
    }
  });
}

refreshOrders().then(() => startPolling());
