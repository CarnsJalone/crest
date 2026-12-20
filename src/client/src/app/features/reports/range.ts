import type { Bucket, DateRangeQuery } from '../../core/api/models';

export const RANGES = [
  { key: '7d', label: '7 days', days: 7, bucket: 'day' },
  { key: '30d', label: '30 days', days: 30, bucket: 'day' },
  { key: '90d', label: '90 days', days: 90, bucket: 'week' },
  { key: '1y', label: '1 year', days: 365, bucket: 'month' },
  { key: 'all', label: 'All time', days: 1095, bucket: 'month' }, // the API caps a range at 3 years
] as const satisfies readonly { key: string; label: string; days: number; bucket: Bucket }[];

export type RangeKey = (typeof RANGES)[number]['key'];
export const DEFAULT_RANGE: RangeKey = '90d';

/** Anything unknown (a hand-edited URL) falls back to the default. */
export function parseRange(value: string | null | undefined): RangeKey {
  return RANGES.find((r) => r.key === value)?.key ?? DEFAULT_RANGE;
}

const spec = (key: RangeKey) => RANGES.find((r) => r.key === key) ?? RANGES[2];

export const bucketFor = (key: RangeKey): Bucket => spec(key).bucket;

/** Local calendar date as `yyyy-mm-dd`. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Inclusive `from`/`to` ending today. */
export function rangeQuery(key: RangeKey, today: Date): DateRangeQuery {
  const from = new Date(today);
  from.setDate(from.getDate() - (spec(key).days - 1));
  return { from: isoDate(from), to: isoDate(today) };
}
