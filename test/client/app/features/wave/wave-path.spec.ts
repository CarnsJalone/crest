import type { BreakRun, Session } from '../../../../../src/client/src/app/core/api/models';
import {
  askedAfter,
  asksAfter,
  lastRun,
  resumePath,
} from '../../../../../src/client/src/app/features/wave/wave-path';

const run = (over: Partial<BreakRun>): BreakRun => ({
  id: 'r',
  break_id: 'walk',
  swell_id: null,
  pick: 'chosen',
  position: 1,
  started_at: '2026-03-02T12:00:00Z',
  ends_at: '2026-03-02T12:03:00Z',
  extended_minutes: 0,
  check_back_id: null,
  ...over,
});
const session = (runs: BreakRun[], swell_id: string | null = null): Session => ({
  id: 's',
  started_at: '2026-03-02T12:00:00Z',
  ended_at: null,
  entry: 'craving',
  intensity_start: null,
  intensity_end: null,
  outcome: null,
  swell_id,
  config_version_id: 1,
  is_test: false,
  break_runs: runs,
});

describe('wave path', () => {
  it('has no latest break on a wave with none', () => {
    expect(lastRun(session([]))).toBeNull();
    expect(askedAfter(session([]))).toBe(false);
  });

  it('ignores breaks that were swapped away', () => {
    const s = session([
      run({ id: 'a', pick: 'chosen' }),
      run({ id: 'b', pick: 'capsize', result: 'skipped' }),
    ]);
    expect(lastRun(s)?.id).toBe('a');
    expect(askedAfter(s)).toBe(false);
  });

  it('follows the latest break, not an earlier capsize one', () => {
    expect(askedAfter(session([run({ pick: 'capsize' })]))).toBe(true);
    expect(askedAfter(session([run({ pick: 'capsize' }), run({ pick: 'chosen' })]))).toBe(false);
  });

  it('"Still riding it" goes to the breaks, the still-riding page, or the swells', () => {
    const capsize = [run({ pick: 'capsize' })];
    expect(resumePath(session([], 'bored'))).toEqual(['/s', 's', 'w']);
    expect(resumePath(session(capsize, 'bored'))).toEqual(['/s', 's', 'w']);
    expect(resumePath(session(capsize))).toEqual(['/s', 's', 'still']);
    expect(resumePath(session([]))).toEqual(['/s', 's']);
  });
});

it('asks afterwards for any break nobody chose', () => {
  expect([undefined, 'chosen', 'capsize', 'planned'].map((p) => asksAfter(p as never))).toEqual([
    false,
    false,
    true,
    true,
  ]);
});
