// Small UI helpers shared by the bar queue and the owner pages.
import { ApiError, friendlyError } from './api';
import { $ } from './dom';
import { openDialog, setupDialog } from './dialogs';

/** Error text for staff: prefer the server's own message, even for 5xx (e.g. 503 not_configured). */
export function staffError(err: unknown): string {
  if (err instanceof ApiError) {
    const msg = typeof err.data.error === 'string' ? err.data.error : '';
    if (msg && err.kind !== 'network') return msg;
  }
  return friendlyError(err);
}

export const errCode = (err: unknown) => (err instanceof ApiError ? err.code : null);

/**
 * Promise-based confirm using #confirm-dialog (markup lives on the page). Resolves true on OK.
 * Falls back to window.confirm if the dialog isn't on the page.
 */
export function confirmAction(opts: { title: string; body: string; ok: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  const dialog = $<HTMLDialogElement>('#confirm-dialog');
  if (!dialog) return Promise.resolve(window.confirm(`${opts.title}\n\n${opts.body}`));
  setupDialog(dialog);
  const form = $<HTMLFormElement>('[data-confirm-form]', dialog)!;
  const okBtn = $<HTMLButtonElement>('[data-confirm-ok]', dialog)!;
  $('[data-confirm-title]', dialog)!.textContent = opts.title;
  $('[data-confirm-body]', dialog)!.textContent = opts.body;
  okBtn.textContent = opts.ok;
  const cancelBtn = $<HTMLButtonElement>('[data-confirm-cancel]', dialog);
  if (cancelBtn) cancelBtn.textContent = opts.cancel ?? 'Cancel';
  okBtn.className = `btn ${opts.danger ? 'btn--danger' : 'btn--primary'} q-btn-md`;
  return new Promise(resolve => {
    let ok = false;
    const onSubmit = (e: Event) => { e.preventDefault(); ok = true; dialog.close('ok'); };
    const onClose = () => {
      form.removeEventListener('submit', onSubmit);
      dialog.removeEventListener('close', onClose);
      resolve(ok);
    };
    form.addEventListener('submit', onSubmit);
    dialog.addEventListener('close', onClose);
    openDialog(dialog, okBtn);
  });
}

/** "12:04 AM" in the device's locale. */
export const clock = (iso: string | number) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

/** Trigger a download of an object URL (blob:). Assigned as a property, since h() only allows http(s) hrefs. */
export function downloadObjectUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
