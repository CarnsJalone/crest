import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

function newest(dir: string): number {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.name.endsWith('.spec.ts')) continue;
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
}

/** Fail fast, with the fix, when the built app is missing or older than the source. */
export default function globalSetup(): void {
  const client = resolve(__dirname, '..', '..', 'src', 'client');
  const index = resolve(client, '..', 'api', 'crest', 'spa', 'index.html');
  if (!existsSync(index)) {
    throw new Error('The web app is not built. Run `npm run build` in src/client first.');
  }
  if (statSync(index).mtimeMs < newest(join(client, 'src'))) {
    throw new Error('The built web app is older than its source. Run `npm run build` first.');
  }
}
