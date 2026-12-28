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
vi.mock('../src/lib/dom', () => ({ toast: () => {}, stateBlock: () => 'Owner only' }));
vi.mock('../src/lib/signin', () => ({ openSignIn: () => {} }));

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
const host = { childNodes: ['form'] as unknown[], replaceChildren(...n: unknown[]) { this.childNodes = n; } };
guardForm(host as unknown as Element, () => dirty, reset);

describe('an owner form with unsaved changes', () => {
  beforeEach(() => {
    stored.clear();
    setSession('owner', 't');
    dirty = true;
    host.childNodes = ['form'];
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
  it('is off the page while someone else is signed in, and comes back for the owner', async () => {
    sessionExpired();
    await Promise.resolve();
    expect(host.childNodes).toEqual(['form']);
    setSession('staff', 't2');
    setSession('customer', 't3');
    expect(host.childNodes).toEqual(['Owner only']);
    await signOut(); // the guest's own sign out: nothing to ask, and nothing of the owner's comes back
    expect(confirmAction).not.toHaveBeenCalled();
    expect(host.childNodes).toEqual(['Owner only']);
    setSession('owner', 't4');
    expect(host.childNodes).toEqual(['form']);
    expect(reset).not.toHaveBeenCalled();
  });
  it('the same when that happens in another tab', () => {
    otherTab({ role: 'staff', token: 't2', exp: null });
    expect(host.childNodes).toEqual(['Owner only']);
    otherTab({ role: 'owner', token: 't3', exp: null });
    expect(host.childNodes).toEqual(['form']);
    expect(reset).not.toHaveBeenCalled();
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
