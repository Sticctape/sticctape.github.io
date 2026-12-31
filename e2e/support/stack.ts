// One complete, private copy of Streeters for a test: the real site Worker and the real streeter-api Worker, started
// by Wrangler's test harness on one local address (like production, where the API is /api/v2 on the same domain),
// with stand-ins for everything outside (Bar Assistant, the creator, ntfy, Spotify).
//
// Nothing here can reach the live site or a real service:
//   - every address the API is given points at a stand-in on 127.0.0.1;
//   - both Workers run behind a small entry file (written below) that refuses any request to another host;
//   - the Wrangler config is built in a temporary folder, so a developer's own .dev.vars or .env is never read.
// Each stack has its own empty database, cache and rate limits, and is thrown away when the test ends.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestHarness } from 'wrangler';
import { FakeBarAssistant, type BarAssistantOptions } from './fakes/bar-assistant.ts';
import { CREATOR_TOKEN, FakeCreator } from './fakes/creator.ts';
import { FakeNtfy } from './fakes/ntfy.ts';
import { FakeSpotify, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } from './fakes/spotify.ts';
import { DIST_DIR, SITE_DIR, apiDir, wranglerConfig } from './paths.ts';

// Without this, the local runtime asks Cloudflare where the "visitor" is on every start.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= 'false';
// Wrangler prints a few lines for every start; only its errors are worth reading here.
process.env.WRANGLER_LOG ??= 'error';
const wrangler = createRequire(import.meta.url)('wrangler') as typeof import('wrangler');

export type Role = 'owner' | 'staff' | 'friend' | 'customer';
/** Test-only passwords, the same ones the site's mock uses. They exist nowhere else. */
export const PASSWORDS: Record<Role, string> = { owner: 'own', staff: 'stf', friend: 'frd', customer: 'cus' };
/** The token the API uses to change Bar Assistant's stock. Not a real secret. */
export const SHELF_TOKEN = 'e2e-shelf-token';
/** The cron lines from the API's wrangler.toml. */
export const CRON = { pos: '*/5 * * * *', photos: '17 */6 * * *', ratings: '43 10 * * *' } as const;

export interface StackOptions {
  /** Settings for the fake Bar Assistant. */
  ba?: BarAssistantOptions;
  /** Extra API settings (vars and secrets alike). `undefined` removes one, so a feature can be tested switched off. */
  vars?: Record<string, string | undefined>;
}

export interface ApiCall {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Sign in as this role first (tokens are reused). */
  as?: Role;
  /** Or send this token. */
  token?: string;
  /** The guest's tab key (X-Tab-Key). */
  tab?: string;
  /** Sent as JSON. A string or Buffer is sent as it is. */
  body?: unknown;
  headers?: Record<string, string>;
}
export interface ApiAnswer<T> { status: number; body: T; text: string; headers: Headers }

const BLOCKED = 'e2e: blocked an outside request to';

// A Worker's entry file for tests: the real Worker, with every outside request either sent to a stand-in or refused.
function entrySource(main: string, redirects: Record<string, string> = {}): string {
  const real = JSON.stringify(main.replaceAll('\\', '/'));
  return `// Written by e2e/support/stack.ts. Test only.
import worker from ${real};
export * from ${real};

const send = globalThis.fetch.bind(globalThis);
const REDIRECTS: Record<string, string> = ${JSON.stringify(redirects)};
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input as RequestInfo, init);
  const url = new URL(req.url);
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return send(req);
  const to = REDIRECTS[url.hostname];
  if (to) return send(new Request(to + url.pathname + url.search, req));
  console.error('${BLOCKED} ' + url.origin + url.pathname);
  return Promise.reject(new TypeError('The end-to-end tests do not allow requests to ' + url.hostname));
}) as typeof fetch;

export default worker;
`;
}
export class Stack {
  /** The address of the site and the API, e.g. http://127.0.0.1:43327 (no trailing slash). */
  url = '';
  readonly ba: FakeBarAssistant;
  readonly creator = new FakeCreator();
  readonly ntfy = new FakeNtfy();
  readonly spotify = new FakeSpotify();
  private harness: TestHarness | null = null;
  private dir = '';
  private tokens = new Map<Role, Promise<string>>();
  private apiName = 'streeter-api';

  private readonly options: StackOptions;

  constructor(options: StackOptions = {}) {
    this.options = options;
    this.ba = new FakeBarAssistant(options.ba);
    this.creator.onAlert = a => { this.ntfy.alerts.push({ title: a.title, body: a.message, via: 'home', priority: a.priority, tags: a.tags }); };
  }

  async start(): Promise<this> {
    const api = apiDir();
    const apiConfig = wranglerConfig(api)!;
    const siteConfig = wranglerConfig(SITE_DIR)!;
    await Promise.all([this.ba.start(), this.creator.start(), this.ntfy.start(), this.spotify.start()]);

    this.dir = mkdtempSync(join(tmpdir(), 'streeters-e2e-'));
    const apiRaw = wrangler.experimental_readRawConfig({ config: apiConfig }).rawConfig;
    const siteRaw = wrangler.experimental_readRawConfig({ config: siteConfig }).rawConfig;
    this.apiName = apiRaw.name ?? this.apiName;
    const apiEntry = join(this.dir, 'api-entry.ts');
    const siteEntry = join(this.dir, 'site-entry.ts');
    writeFileSync(apiEntry, entrySource(join(api, apiRaw.main ?? 'src/index.ts'), {
      'accounts.spotify.com': this.spotify.url, 'api.spotify.com': this.spotify.url, 'i.scdn.co': this.spotify.url,
    }));
    writeFileSync(siteEntry, entrySource(join(SITE_DIR, siteRaw.main ?? 'worker/index.ts')));

    const vars = (origin: string): Record<string, string> => {
      const all: Record<string, string | undefined> = {
        ...(apiRaw.vars as Record<string, string>),
        BA_URL: this.ba.url, BA_UI_URL: `${this.ba.url}/ui`, BA_TOKEN: 'e2e-ba-token', BA_SHELF_TOKEN: SHELF_TOKEN,
        CREATOR_URL: this.creator.url, CREATOR_TOKEN,
        NTFY_URL: `${this.ntfy.url}/bar`,
        SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET,
        JWT_SECRET: 'e2e-only-signing-key-used-nowhere-else',
        OWNER_PASSWORD: PASSWORDS.owner, STAFF_PASSWORD: PASSWORDS.staff, FRIEND_PASSWORD: PASSWORDS.friend, CUSTOMER_PASSWORD: PASSWORDS.customer,
        ALLOWED_ORIGINS: origin,
        ...this.options.vars,
      };
      return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => e[1] !== undefined));
    };
    const workers = (origin: string) => [
      // The site first: it answers everything that is not the API, like the streeter.cc/* route.
      { config: { ...siteRaw, main: siteEntry, routes: undefined, assets: { ...siteRaw.assets, directory: DIST_DIR } } },
      {
        config: {
          ...apiRaw, main: apiEntry, routes: [{ pattern: '*/api/v2/*', zone_name: 'e2e.invalid' }], vars: vars(origin),
          d1_databases: (apiRaw.d1_databases ?? []).map(d => ({ ...d, migrations_dir: join(api, d.migrations_dir ?? 'migrations') })),
        },
      },
    ];

    const harness = wrangler.createTestHarness({ root: this.dir, workers: workers('http://127.0.0.1') });
    this.harness = harness;
    const { url } = await harness.listen();
    this.url = url.origin;
    // The API only answers the site's own address, which is known now that a port has been picked.
    await harness.update({ root: this.dir, workers: workers(this.url) });
    await this.apiWorker.applyD1Migrations('DB');
    return this;
  }

  private get apiWorker() {
    if (!this.harness) throw new Error('The stack is not running');
    return this.harness.getWorker(this.apiName);
  }

  /** Call the API like a browser on the site would (same Origin header). */
  async api<T = any>(path: string, call: ApiCall = {}): Promise<ApiAnswer<T>> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const token = call.token ?? (call.as ? await this.login(call.as) : undefined);
    const raw = typeof call.body === 'string' || call.body instanceof Uint8Array;
    const res = await fetch(`${this.url}/api/v2${path}`, {
      method: call.method ?? 'GET',
      headers: {
        Origin: this.url,
        ...(call.body === undefined || raw ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(call.tab ? { 'X-Tab-Key': call.tab } : {}),
        ...call.headers,
      },
      body: call.body === undefined ? undefined : raw ? (call.body as string) : JSON.stringify(call.body),
    });
    const text = await res.text();
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: body as T, text, headers: res.headers };
  }

  /** A login token for the role. One login per role per stack, also for calls side by side, so the login rate limit is never near. */
  login(role: Role): Promise<string> {
    let token = this.tokens.get(role);
    if (!token) {
      token = this.api<{ token?: string }>('/login', { method: 'POST', body: { password: PASSWORDS[role] } }).then(r => {
        if (r.status !== 200 || !r.body?.token) throw new Error(`Could not sign in as ${role}: ${r.status} ${r.text}`);
        return r.body.token;
      });
      this.tokens.set(role, token);
      token.catch(() => this.tokens.delete(role)); // the next call tries again
    }
    return token;
  }

  /** Run one of the API's timed jobs now (see CRON). Resolves when the job has finished. */
  async cron(cron: string = CRON.pos): Promise<void> {
    const r = await this.apiWorker.scheduled({ cron, scheduledTime: new Date() });
    if (r.outcome !== 'ok') throw new Error(`The ${cron} job ended with ${r.outcome}`);
  }

  /** Read or change the API's database directly, for states that would take too long to reach through the pages. */
  async sql<T = Record<string, unknown>>(query: string, ...binds: unknown[]): Promise<T[]> {
    const env = await this.apiWorker.getEnv() as { DB: D1Like };
    return (await env.DB.prepare(query).bind(...binds).all<T>()).results;
  }

  /** What both Workers printed, for a failed test's report. */
  logs(): string {
    return (this.harness?.getLogs() ?? []).map(l => `${l.level ?? ''} ${typeof l.message === 'string' ? l.message : JSON.stringify(l.message)}`).join('\n');
  }

  /** Addresses outside this machine that a Worker tried to reach (and was refused). Should always be empty. */
  blockedRequests(): string[] {
    return this.logs().split('\n').filter(l => l.includes(BLOCKED)).map(l => l.slice(l.indexOf(BLOCKED) + BLOCKED.length).trim());
  }

  async stop(): Promise<void> {
    const harness = this.harness;
    this.harness = null;
    await harness?.close().catch(() => {});
    await Promise.all([this.ba.stop(), this.creator.stop(), this.ntfy.stop(), this.spotify.stop()]);
    if (this.dir) rmSync(this.dir, { recursive: true, force: true });
  }
}

interface D1Like { prepare(q: string): { bind(...v: unknown[]): { all<T>(): Promise<{ results: T[] }> } } }

export async function startStack(options: StackOptions = {}): Promise<Stack> {
  const stack = new Stack(options);
  try {
    return await stack.start();
  } catch (err) {
    await stack.stop();
    throw err;
  }
}
