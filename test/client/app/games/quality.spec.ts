import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GAMES } from '../../../../src/client/src/app/games/registry';

/**
 * Every registered game is held to the quality standard the moment it is added to GAMES: this
 * checks that each one has its `quality/<id>.quality.spec.ts` (run with `npm run test:quality`).
 */
describe('the quality standard covers every game', () => {
  it.each(Object.keys(GAMES))('%s has a quality spec', (id) => {
    const spec = join(
      process.cwd(),
      '../../test/client/app/games/quality',
      `${id}.quality.spec.ts`,
    );
    expect(existsSync(spec), `add ${spec}: defineQualitySuite('${id}')`).toBe(true);
  });
});
