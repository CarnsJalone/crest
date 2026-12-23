/**
 * The test API: `import { test, expect } from '../fixtures'`.
 *
 * - `server` (per worker): one real crest per worker and `serverKind`.
 * - `account` (per test): a new person on it, so tests on one server never see each other's waves.
 *   Journals are private (accounts, .rnd/14); `role` decides which pages the person may open.
 * - `api`: that person's API client. `page`/`context` are already signed in as them.
 * - `startServer`: a private server for a test that changes the shared library or restarts.
 */
import { test as base, expect, request, type APIRequestContext } from '@playwright/test';
import {
  ADMIN,
  startServer as start,
  type Server,
  type ServerKind,
  type ServerOptions,
} from './server';

export { expect, ADMIN };
export type { Server, ServerOptions };

type StorageState = Awaited<ReturnType<APIRequestContext['storageState']>>;

export interface Account {
  username: string;
  password: string;
  api: APIRequestContext;
  state: StorageState;
}

interface TestFixtures {
  role: 'admin' | 'member';
  /** A server of this test's own (it changes the shared library, restarts, or starts fresh). */
  own: ServerOptions | null;
  /** The server this test runs against: the worker's, or its own. */
  site: Server;
  account: Account;
  api: APIRequestContext;
  startServer: (opts?: ServerOptions) => Promise<Server>;
  errors: string[];
  /** On by default: a page error or a console error fails the test. Off where one is expected. */
  strictErrors: boolean;
  seedRandom: void;
}

interface WorkerFixtures {
  serverKind: ServerKind;
  server: Server;
}

let counter = 0;

/** Seeded so "I can't decide" lands on the same break every run (the suite must repeat). */
const SEED_RANDOM = `(() => { let s = 12345;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; })();`;

export async function signIn(url: string, username: string, password: string): Promise<Account> {
  const api = await request.newContext({ baseURL: url });
  const res = await api.post('/api/v1/auth/login', { data: { username, password } });
  if (!res.ok()) throw new Error(`sign-in failed: ${res.status()} ${await res.text()}`);
  return { username, password, api, state: await api.storageState() };
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  serverKind: ['files', { scope: 'worker', option: true }],
  server: [
    async ({ serverKind }, use) => {
      const s = await start({ kind: serverKind });
      await use(s);
      await s.stop();
    },
    { scope: 'worker' },
  ],

  role: ['admin', { option: true }],
  own: [null, { option: true }],
  site: async ({ server, own }, use) => {
    if (!own) return use(server);
    const mine = await start(own);
    await use(mine);
    await mine.stop();
  },
  baseURL: async ({ site }, use) => use(site.url),

  account: async ({ site, role }, use, info) => {
    if (site.fresh) {
      // No accounts yet: the test goes through the first-run page itself.
      const api = await request.newContext({ baseURL: site.url });
      await use({ username: '', password: '', api, state: { cookies: [], origins: [] } });
      await api.dispose();
      return;
    }
    const admin = await signIn(site.url, ADMIN.username, ADMIN.password);
    const username = `t${info.workerIndex}-${++counter}-${Date.now().toString(36)}`;
    const password = 'correct horse';
    const made = await admin.api.post('/api/v1/users', { data: { username, role, password } });
    if (made.status() !== 201) throw new Error(`could not make an account: ${await made.text()}`);
    await admin.api.dispose();
    const me = await signIn(site.url, username, password);
    await use(me);
    await me.api.dispose();
  },
  api: async ({ account }, use) => use(account.api),
  storageState: async ({ account }, use) => use(account.state),

  // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's needs from this pattern
  startServer: async ({}, use) => {
    const started: Server[] = [];
    await use(async (opts) => {
      const s = await start(opts);
      started.push(s);
      return s;
    });
    for (const s of started) await s.stop();
  },

  seedRandom: [
    async ({ context }, use) => {
      await context.addInitScript(SEED_RANDOM);
      await use();
    },
    { auto: true },
  ],
  strictErrors: [true, { option: true }],
  errors: [
    async ({ page, strictErrors }, use) => {
      const seen: string[] = [];
      page.on('pageerror', (e) => seen.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') seen.push(m.text());
      });
      await use(seen);
      if (strictErrors) expect(seen, 'errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});
