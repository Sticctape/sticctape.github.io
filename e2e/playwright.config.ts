// End-to-end tests: a real browser against the real site and the real API, both running on this machine.
// See e2e/README.md. Run with `npm run e2e`.
import { defineConfig } from '@playwright/test';

const CI = !!process.env.CI;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: '../test-results',
  globalSetup: './global-setup.ts',
  // Every test starts its own copy of the site, the API and an empty database, so tests can run side by side.
  fullyParallel: true,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 2,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // One test is a whole evening at the bar, so it gets more time than a click.
  timeout: 120_000,
  // The pages look for news every 5 seconds, and 10 seconds after a look that failed.
  expect: { timeout: 20_000 },
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : [['list']],
  use: {
    actionTimeout: 8_000,
    navigationTimeout: 15_000,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    launchOptions: {
      // E2E_CHROMIUM: use a Chromium that is already on the machine instead of the one Playwright downloads.
      executablePath: process.env.E2E_CHROMIUM || undefined,
      // The browser can only find this machine: a page that asks for anything else fails instead of reaching it.
      // --no-proxy-server matters where HTTPS_PROXY is set: a proxy would look the address up itself.
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--no-proxy-server'],
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
