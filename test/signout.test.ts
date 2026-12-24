import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'streeters.session.v1';
const stored = new Map<string, string>();
const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
vi.stubGlobal('window', win);
vi.stubGlobal('document', new EventTarget());
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
});
const confirmAction = vi.fn<(opts: { title: string }) => Promise<boolean>>();
vi.mock('../src/lib/queue-ui', () => ({ confirmAction }));
vi.mock('../src/lib/dom', () => ({ toast: () => {} }));

const { getSession, sessionExpired, setSession } = await import('../src/lib/session');
const { guardForm, signOut } = await import('../src/lib/signout');

/** What the browser fires here when another tab changes the login. */
const otherTab = (next: object | null) => {
  if (next) stored.set(KEY, JSON.stringify(next));
  else stored.delete(KEY);
  win.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
};

let dirty = false;
const reset = vi.fn(() => { dirty = false; });
guardForm(() => dirty, reset);

describe('an owner form with unsaved changes', () => {
  beforeEach(() => {
    stored.clear();
    setSession('owner', 't');
    dirty = true;
    reset.mockClear();
    confirmAction.mockReset();
  });

  it('stays when the login runs out, and when the owner signs in again', async () => {
    sessionExpired();
    await Promise.resolve();
    setSession('owner', 't2');
    expect(reset).not.toHaveBeenCalled();
  });
  it('stays when the login ends in another tab: nobody was asked here', () => {
    otherTab(null);
    expect(reset).not.toHaveBeenCalled();
  });
  it('goes when someone else signs in after that', async () => {
    sessionExpired();
    await Promise.resolve();
    setSession('staff', 't2');
    expect(reset).toHaveBeenCalledOnce();
  });
  it('goes when someone else signs in in another tab', () => {
    otherTab({ role: 'staff', token: 't2', exp: null });
    expect(reset).toHaveBeenCalledOnce();
  });
  it('Sign out asks first, and Keep editing keeps the login too', async () => {
    confirmAction.mockResolvedValue(false);
    await signOut();
    expect(confirmAction).toHaveBeenCalledOnce();
    expect(getSession()?.role).toBe('owner');
    expect(reset).not.toHaveBeenCalled();
    confirmAction.mockResolvedValue(true);
    await signOut();
    expect(getSession()).toBeNull();
    expect(reset).toHaveBeenCalledOnce();
  });
  it('Sign out does not ask when everything is saved', async () => {
    dirty = false;
    await signOut();
    expect(confirmAction).not.toHaveBeenCalled();
    expect(getSession()).toBeNull();
    expect(reset).toHaveBeenCalledOnce();
  });
});
