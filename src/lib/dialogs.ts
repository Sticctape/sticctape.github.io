// Native <dialog> gives us focus trapping, Escape to close and inert background for free.
// We add: return focus to the opener, close on backdrop click, and [data-close] buttons.

const openers = new WeakMap<HTMLDialogElement, HTMLElement | null>();

export function setupDialog(dialog: HTMLDialogElement) {
  if (dialog.dataset.ready) return;
  dialog.dataset.ready = '1';
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close('backdrop');
    if ((e.target as Element).closest('[data-close]')) dialog.close('dismiss');
  });
  dialog.addEventListener('close', () => {
    const opener = openers.get(dialog);
    if (opener && document.contains(opener)) opener.focus();
    document.documentElement.classList.remove('has-modal');
  });
}

export function openDialog(dialog: HTMLDialogElement, focus?: HTMLElement | null) {
  setupDialog(dialog);
  openers.set(dialog, document.activeElement as HTMLElement | null);
  if (!dialog.open) dialog.showModal();
  document.documentElement.classList.add('has-modal');
  // Focus the first useful field rather than the close button. Not when somebody got to a field before this did: what they
  // type next, Enter included, belongs there and not to a button.
  const start = document.activeElement;
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (now === start || !dialog.contains(now)) focus?.focus();
  });
}
