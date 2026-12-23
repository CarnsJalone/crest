import type { AnyModel } from '../../../../../src/client/src/app/games/model';
import { oldTidepool } from '../../../../../src/client/src/app/games/quality/fixtures/old-tidepool';
import { measure } from '../../../../../src/client/src/app/games/quality/metrics';
import { SKILL_GAP } from '../../../../../src/client/src/app/games/quality/thresholds';

describe('the standard has teeth', () => {
  it('would have failed the old Tidepool (slide all the way, random spawn, no preview)', () => {
    const old = measure(oldTidepool as unknown as AnyModel);
    const failsDepth = old.gapGreedyRote < SKILL_GAP || old.gapGreedyRandom < SKILL_GAP;
    expect(failsDepth).toBe(true);
  }, 60_000); // a full measurement: ~1-6 s depending on load, over the 5 s default
});
