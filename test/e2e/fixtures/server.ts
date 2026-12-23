/** Starts a real crest (uvicorn) on a free port, in its own temp dir, with a database of its own. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const REPO = resolve(__dirname, '..', '..', '..');
const API = join(REPO, 'src', 'api');
const FIXTURES = join(REPO, 'test', 'api', 'fixtures');

export const ADMIN = { username: 'sam', password: 'correct horse' };

/** `files`: the fixture config. `games`: plus the pinned game breaks. `app`: no files at all. */
export type ServerKind = 'files' | 'games' | 'app';

export interface ServerOptions {
  kind?: ServerKind;
  /** Write the config dir yourself (side-by-side tests). It is made, empty, before this runs. */
  config?: (dir: string) => void;
  /** No admin account yet: the first-run page makes it. */
  fresh?: boolean;
  /** Reuse an earlier server's directory (and database), as after a restart. */
  dir?: string;
}

export interface Server {
  url: string;
  /** Started with no admin account yet. */
  fresh: boolean;
  dir: string;
  /** Stops the process; keeps the directory unless `remove`. */
  stop(remove?: boolean): Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
}

function kill(child: ChildProcess): Promise<void> {
  return new Promise((done) => {
    if (child.exitCode !== null || child.pid === undefined) return done();
    child.once('exit', () => done());
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    } else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
  });
}

async function ready(url: string, child: ChildProcess, log: () => string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`crest exited early:\n${log()}`);
    try {
      if ((await fetch(`${url}/ready`)).ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`crest did not become ready:\n${log()}`);
}

export async function startServer(opts: ServerOptions = {}): Promise<Server> {
  const kind = opts.kind ?? 'files';
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'crest-e2e-'));
  const cfg = join(dir, 'cfg');
  if (!opts.dir) {
    if (opts.config) {
      mkdirSync(cfg, { recursive: true });
      opts.config(cfg);
    } else if (kind === 'games') {
      cpSync(join(FIXTURES, 'config'), cfg, { recursive: true });
      cpSync(join(FIXTURES, 'games'), cfg, { recursive: true });
    }
  }
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;

  // Never inherit a developer's CREST_* settings. The working dir is the temp dir, so a stray
  // src/api/.env is not read either.
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && !k.startsWith('CREST_')) env[k] = v;
  }
  Object.assign(env, {
    CREST_ENV: 'test',
    CREST_DATABASE_PATH: join(dir, 'crest.db'),
    CREST_BACKUP_DIR: join(dir, 'backups'),
    CREST_PASSWORD_HASH_FAST: '1',
    CREST_SCHEDULER_ENABLED: 'false',
    CREST_LOG_LEVEL: 'warning',
  });
  if (opts.config || kind === 'games') {
    env['CREST_CONFIG_DIR'] = cfg;
  } else if (kind === 'app') {
    env['CREST_CONFIG_MODE'] = 'app';
    env['CREST_CONFIG_DIR'] = join(dir, 'no-config-here');
  } else {
    env['CREST_CONFIG_DIR'] = join(dir, 'no-config-here');
    env['CREST_CONFIG_EXAMPLE_DIR'] = join(FIXTURES, 'config');
  }
  if (!opts.fresh) {
    env['CREST_ADMIN_USERNAME'] = ADMIN.username;
    env['CREST_ADMIN_PASSWORD'] = ADMIN.password;
  }

  let out = '';
  const child = spawn(
    'uv',
    [
      'run',
      '--no-sync',
      '--project',
      API,
      'uvicorn',
      'crest.main:create_app',
      '--factory',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--log-level',
      'warning',
    ],
    { cwd: dir, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stdout?.on('data', (d: Buffer) => (out += d));
  child.stderr?.on('data', (d: Buffer) => (out += d));
  try {
    await ready(url, child, () => out);
  } catch (e) {
    await kill(child);
    throw e;
  }
  return {
    url,
    fresh: !!opts.fresh,
    dir,
    async stop(remove = true) {
      await kill(child);
      if (remove) rmSync(dir, { recursive: true, force: true });
    },
  };
}
