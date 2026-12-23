import { mannWhitneyGreater, median } from '../../../../../src/client/src/app/games/quality/stats';

describe('quality/stats', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
  it('the one-sided U test: clearly larger is significant, equal and smaller are not', () => {
    const lo = Array.from({ length: 40 }, (_, i) => i);
    const hi = lo.map((v) => v + 100);
    expect(mannWhitneyGreater(hi, lo)).toBeLessThan(1e-6);
    expect(mannWhitneyGreater(lo, hi)).toBeGreaterThan(0.99);
    expect(mannWhitneyGreater(lo, lo)).toBeGreaterThan(0.4);
  });
  it('matches a known value (U = 2 of 4 pairs: p near 0.5)', () => {
    expect(mannWhitneyGreater([1, 4], [2, 3])).toBeGreaterThan(0.3);
    expect(mannWhitneyGreater([1, 4], [2, 3])).toBeLessThan(0.7);
  });
});
