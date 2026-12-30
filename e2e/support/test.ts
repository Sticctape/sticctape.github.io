// What every spec imports: `test` with a private Streeters stack per test, and helpers to open pages as a guest on a
// phone or a bartender on an iPad.
//
//   import { expect, test } from './support/test.ts';
//   test('guest orders a drink', async ({ stack, open }) => {
//     const phone = await open('/menu/', { as: 'customer', device: 'phone' });
//     ...
//   });
import { writeFileSync } from 'node:fs';
import { test as base, devices, expect, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test';
import { PASSWORDS, startStack, type Role, type Stack, type StackOptions } from './stack.ts';

export { expect };
export type { Page, Role, Stack, StackOptions };
export { CRON, PASSWORDS, SHELF_TOKEN } from './stack.ts';

export type Device = 'phone' | 'tablet' | 'tablet-portrait' | 'desktop';
// Phone and tablet are the party devices (iPhone, iPad). They run in Chromium with the device's size, touch and
// user agent, which is not Safari: see e2e/README.md for what that leaves to a real device.
const DEVICES: Record<Device, BrowserContextOptions> = {
  phone: { ...devices['iPhone 13'], deviceScaleFactor: 1 },
  tablet: { ...devices['iPad Pro 11 landscape'], deviceScaleFactor: 1 },
  'tablet-portrait': { ...devices['iPad Pro 11'], deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1280, height: 900 } },
};
const SESSION_KEY = 'streeters.session.v1';
const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)|^(data|blob|about):/;

export interface OpenOptions {
  /** Already signed in as this role (the login is put in the browser's storage, as if they had signed in before). */
  as?: Role;
  /** Default desktop. */
  device?: Device;
  /** Extra browser settings for this visitor. */
  context?: BrowserContextOptions;
  /** Open another page for the same visitor (same storage) instead of a new visitor. */
  sameVisitorAs?: Page;
}

/** Script errors, console errors and requests to outside addresses, from every page a test opened. */
export class Problems {
  private readonly seen: string[] = [];
  private readonly allowed: RegExp[] = [];

  add(text: string): void { this.seen.push(text); }
  /** Problems matching this are expected in this test (for example a request the test makes fail on purpose). */
  allow(pattern: RegExp): void { this.allowed.push(pattern); }
  get list(): string[] { return this.seen.filter(p => !this.allowed.some(a => a.test(p))); }
}

interface Fixtures {
  /** Settings for this test's stack. Change with `test.use({ stackOptions: { ... } })`. */
  stackOptions: StackOptions;
  stack: Stack;
  /** Open a page as a new visitor. Every page is watched, and the test fails if an error shows up on one. */
  open: (path: string, options?: OpenOptions) => Promise<Page>;
  problems: Problems;
}

const where = (page: Page) => { try { return new URL(page.url()).pathname; } catch { return page.url(); } };

export const test = base.extend<Fixtures>({
  stackOptions: [{}, { option: true }],

  stack: async ({ stackOptions }, use, testInfo) => {
    const stack = await startStack(stackOptions);
    try {
      await use(stack);
      expect.soft(stack.blockedRequests(), 'a Worker tried to reach an address outside this machine').toEqual([]);
    } finally {
      if (testInfo.status !== testInfo.expectedStatus) {
        const file = testInfo.outputPath('worker-logs.txt');
        writeFileSync(file, stack.logs() || '(nothing printed)');
        await testInfo.attach('worker-logs.txt', { path: file, contentType: 'text/plain' });
      }
      await stack.stop();
    }
  },

  problems: async ({}, use) => { // eslint-disable-line no-empty-pattern
    const problems = new Problems();
    await use(problems);
    expect.soft(problems.list, 'errors on a page (script errors, console errors, requests to outside addresses)').toEqual([]);
  },

  open: async ({ browser, stack, problems }, use) => {
    const contexts: BrowserContext[] = [];
    const watch = (page: Page) => {
      page.on('pageerror', err => problems.add(`script error on ${where(page)}: ${err.message}`));
      page.on('console', msg => {
        // A failed request prints this line by itself. The status is checked where it matters; the line says nothing.
        if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) problems.add(`console error on ${where(page)}: ${msg.text()}`);
      });
      page.on('request', req => { if (!LOCAL.test(req.url())) problems.add(`${where(page)} asked for an outside address: ${req.url()}`); });
      page.on('websocket', ws => { if (!LOCAL.test(ws.url())) problems.add(`${where(page)} opened a socket to an outside address: ${ws.url()}`); });
    };

    await use(async (to, options = {}) => {
      let context = options.sameVisitorAs?.context();
      if (!context) {
        const session = options.as ? JSON.stringify({ role: options.as, token: await stack.login(options.as), exp: null }) : null;
        context = await browser.newContext({
          baseURL: stack.url,
          ...DEVICES[options.device ?? 'desktop'],
          // The bar's own time zone. GitHub runs in UTC, where a date shown a day early at home would look right.
          timezoneId: 'America/Detroit',
          // A service worker would answer requests where the tests can't see them.
          serviceWorkers: 'block',
          storageState: session ? { cookies: [], origins: [{ origin: stack.url, localStorage: [{ name: SESSION_KEY, value: session }] }] } : undefined,
          ...options.context,
        });
        contexts.push(context);
      }
      const page = await context.newPage();
      watch(page);
      await page.goto(to);
      return page;
    });
    await Promise.all(contexts.map(c => c.close().catch(() => {})));
  },
});

/** Sign in through the site's own dialog, the way a person does. */
export async function signIn(page: Page, role: Role): Promise<void> {
  await page.getByRole('button', { name: /sign in/i }).first().click();
  await page.locator('#signin-password').fill(PASSWORDS[role]);
  await page.keyboard.press('Enter');
  await expect(page.locator('#signin-password')).toBeHidden();
}

/**
 * The page, and any dialog or drawer open on it, is no wider than the screen (nothing to scroll sideways).
 * Measured against clientWidth, not innerWidth: on a phone or tablet the browser makes innerWidth as wide as the page.
 */
export async function expectNoSidewaysScroll(page: Page, what = 'the page'): Promise<void> {
  const extra = () => page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    const inside = (el: Element) => el.scrollWidth - el.clientWidth;
    // A dialog scrolls inside itself, so the page doesn't get wider with it.
    const dialogs = [...document.querySelectorAll('dialog[open]')].flatMap(d => {
      const box = d.getBoundingClientRect();
      const scrollers = [...d.querySelectorAll('*')].filter(el => /auto|scroll/.test(getComputedStyle(el).overflowX));
      return [inside(d), ...scrollers.map(inside), Math.round(box.right - screen), Math.round(-box.left)];
    });
    return Math.max(inside(document.documentElement), ...dialogs);
  });
  // Asked again for a moment, because a drawer slides in from outside the screen.
  await expect.configure({ soft: true }).poll(extra, { message: `${what} scrolls sideways by this many pixels`, timeout: 3000 }).toBeLessThanOrEqual(0);
}

/** For a screen that has to fit as a whole. How many pixels don't is in the message. */
export async function expectNoScrollBar(page: Page, what: string): Promise<void> {
  const extra = () => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight);
  await expect.configure({ soft: true }).poll(extra, { message: `${what} is too tall by this many pixels`, timeout: 3000 }).toBeLessThanOrEqual(0);
}
