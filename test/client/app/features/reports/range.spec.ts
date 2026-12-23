import {
  bucketFor,
  isoDate,
  parseRange,
  rangeQuery,
} from '../../../../../src/client/src/app/features/reports/range';

describe('range', () => {
  it('falls back to 90 days for anything unknown', () => {
    expect(parseRange('30d')).toBe('30d');
    expect(parseRange('nonsense')).toBe('90d');
    expect(parseRange(null)).toBe('90d');
  });

  it('is inclusive of today', () => {
    const today = new Date(2026, 2, 10);
    expect(rangeQuery('7d', today)).toEqual({ from: '2026-03-04', to: '2026-03-10' });
    expect(rangeQuery('30d', today).from).toBe('2026-02-09');
  });

  it('stays within the three-year API cap for "all"', () => {
    const q = rangeQuery('all', new Date(2026, 5, 1));
    const days = (Date.parse(q.to as string) - Date.parse(q.from as string)) / 86_400_000;
    expect(days).toBeLessThanOrEqual(3 * 366);
  });

  it('buckets coarser as the range grows', () => {
    expect([bucketFor('7d'), bucketFor('90d'), bucketFor('1y')]).toEqual(['day', 'week', 'month']);
  });

  it('formats local dates with padding', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
