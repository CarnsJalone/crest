/**
 * The tests live in <repo>/test, outside this package, so Node and the bundlers would not find
 * any dependency from there. Link test/node_modules to ours (a junction on Windows, which needs
 * no special rights). Runs after `npm ci`; does nothing where there is no test folder (the image).
 * A link left pointing elsewhere (the repo was moved or copied) is made again.
 */
import { existsSync, lstatSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const tests = fileURLToPath(new URL('../../../test', import.meta.url));
const link = resolve(tests, 'node_modules');
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));

if (existsSync(tests)) {
  let found = lstatSync(link, { throwIfNoEntry: false });
  // A real folder is left alone; only a link is ever removed.
  if (found?.isSymbolicLink() && resolve(tests, readlinkSync(link)) !== resolve(modules)) {
    unlinkSync(link);
    found = undefined;
  }
  if (!found) symlinkSync(modules, link, 'junction');
}
