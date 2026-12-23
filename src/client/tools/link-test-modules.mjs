/**
 * The tests live in <repo>/test, outside this package, so Node and the bundlers would not find
 * any dependency from there. Link test/node_modules to ours (a junction on Windows, which needs
 * no special rights). Runs after `npm ci`; does nothing where there is no test folder (the image).
 */
import { existsSync, lstatSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const tests = fileURLToPath(new URL('../../../test', import.meta.url));
const link = fileURLToPath(new URL('../../../test/node_modules', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules', import.meta.url));

if (existsSync(tests) && !lstatSync(link, { throwIfNoEntry: false })) {
  symlinkSync(modules, link, 'junction');
}
