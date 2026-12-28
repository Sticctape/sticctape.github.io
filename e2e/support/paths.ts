// Where the two repositories are on disk. The tests live in the site repository and need a copy of the API next to it.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The site built for these tests (API at /api/v2 on the same address). Kept apart from `dist`, which is what gets deployed. */
export const DIST_DIR = join(SITE_DIR, 'dist-e2e');

const WRANGLER_FILES = ['wrangler.toml', 'wrangler.jsonc', 'wrangler.json'];

/** The Wrangler config file in a folder, or null. */
export function wranglerConfig(dir: string): string | null {
  for (const name of WRANGLER_FILES) if (existsSync(join(dir, name))) return join(dir, name);
  return null;
}

/**
 * The streeter-api checkout (the InventoryAPI repository). STREETER_API_DIR names it; without that, a folder next to
 * this repository is used. Throws with the fix when it is missing or has no packages installed.
 */
export function apiDir(): string {
  const named = process.env.STREETER_API_DIR;
  const tried = named ? [resolve(named)] : ['InventoryAPI', 'inventoryapi', 'streeter-api'].map(n => resolve(SITE_DIR, '..', n));
  const dir = tried.find(d => wranglerConfig(d) && existsSync(join(d, 'src', 'index.ts')));
  if (!dir) {
    throw new Error(
      `The end-to-end tests need the streeter-api code (the InventoryAPI repository). Looked in:\n  ${tried.join('\n  ')}\n` +
      'Clone it next to this repository, or set STREETER_API_DIR to where it is.',
    );
  }
  if (!existsSync(join(dir, 'node_modules', 'hono'))) {
    throw new Error(`streeter-api in ${dir} has no packages installed. Run "npm ci" in that folder first.`);
  }
  return dir;
}
