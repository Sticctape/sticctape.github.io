// Runs once before the tests: checks the API code is there and builds the site the way the tests need it.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DIST_DIR, SITE_DIR, apiDir } from './support/paths.ts';

export default function globalSetup(): void {
  const api = apiDir(); // throws with the fix when the API checkout is missing
  console.log(`[e2e] streeter-api from ${api}`);
  if (process.env.E2E_SKIP_BUILD && existsSync(join(DIST_DIR, 'index.html'))) {
    console.log('[e2e] E2E_SKIP_BUILD is set: using the site already in dist-e2e');
    return;
  }
  // PUBLIC_API_BASE=/api/v2: the pages call the API on the address they were loaded from, which here is the local
  // stack. (The deployed build names https://streeter.cc/api/v2, the same thing seen from production.)
  console.log('[e2e] building the site into dist-e2e');
  execFileSync(process.execPath, [join(SITE_DIR, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', 'dist-e2e'], {
    cwd: SITE_DIR,
    env: { ...process.env, PUBLIC_API_BASE: '/api/v2', ASTRO_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
