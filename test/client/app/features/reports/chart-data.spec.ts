import type { Palette } from '../../../../../src/client/src/app/core/theme.service';
import {
  bucketLabel,
  calendarHeat,
  crestTable,
  hasHeat,
  hourlyHeat,
  outcomesTotal,
  toCrestChart,
  toOutcomesChart,
  toTrendChart,
  trendTable,
} from '../../../../../src/client/src/app/features/reports/chart-data';

const p: Palette = {
  ink: '#111',
  muted: '#222',
  line: '#333',
  surface: '#444',
  primary: '#555',
  primarySoft: '#666',
  sand: '#777',
  coral: '#888',
};

describe('chart data', () => {
  it('labels buckets', () => {
    expect(bucketLabel('2026-03-02', 'day')).toBe('Mar 2');
    expect(bucketLabel('2026-03-01', 'month')).toBe('Mar 2026');
  });

  it('builds a trend chart and its table from the same buckets', () => {
    const t = {
      bucket: 'week' as const,
      buckets: [
        { start: '2026-03-02', cravings: 3, ridden: 2, slipped: 1, checkins: 0 },
        { start: '2026-03-09', cravings: 1, ridden: 1, slipped: 0, checkins: 2 },
      ],
    };
    const c = toTrendChart(t, p);
    expect(c.data.labels).toEqual(['Mar 2', 'Mar 9']);
    expect(c.data.datasets.map((d) => d.data)).toEqual([
      [2, 1],
      [1, 0],
    ]);
    expect(c.data.datasets[0]!.borderColor).toBe(p.primary);
    expect(trendTable(t).rows).toEqual([
      ['Mar 2', 3, 2, 1],
      ['Mar 9', 1, 1, 0],
    ]);
  });

  it('builds the outcomes doughnut and totals it', () => {
    const o = { rode_it_out: 4, slipped: 1, abandoned: 2, open: 0 };
    expect(toOutcomesChart(o, p).data.datasets[0]!.data).toEqual([4, 1, 2, 0]);
    expect(outcomesTotal(o)).toBe(7);
  });

  it('keeps gaps in the crest series as gaps', () => {
    const c = {
      n: 1,
      avg_start: 7,
      avg_end: 3,
      bucket: 'week' as const,
      series: [
        { start: '2026-03-02', n: 1, avg_start: 7, avg_end: 3 },
        { start: '2026-03-09', n: 0, avg_start: null, avg_end: null },
      ],
    };
    expect(toCrestChart(c, p).data.datasets[1]!.data).toEqual([3, null]);
    expect(crestTable(c).rows[1]!).toEqual(['Mar 9', 0, '–', '–']);
  });

  it('lays days out as weekday rows by week columns (Mon first)', () => {
    // Wed 2026-03-04 .. Tue 2026-03-10
    const days = Array.from({ length: 7 }, (_, i) => ({
      date: `2026-03-${String(4 + i).padStart(2, '0')}`,
      cravings: i === 0 ? 2 : 0,
      ridden: i === 0 ? 1 : 0,
    }));
    const h = calendarHeat({ days }, 26);
    expect(h.rows.map((r) => r.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(h.rows[0]!.cells[0]!.blank).toBe(true); // Mon Mar 2 is before the range
    expect(h.rows[2]!.cells[0]!).toMatchObject({
      value: 2,
      detail: 'Mar 4: 2 cravings, 1 ridden out',
    });
    expect(h.rows[0]!.cells[1]!.detail).toBe('Mar 9: No cravings');
    expect(hasHeat(h)).toBe(true);
  });

  it('keeps only the newest weeks', () => {
    const days = Array.from({ length: 70 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
      cravings: 0,
      ridden: 0,
    }));
    expect(calendarHeat({ days }, 4).rows[0]!.cells).toHaveLength(4);
    expect(calendarHeat({ days: [] }).rows).toEqual([]);
  });

  it('names hours on a 12-hour clock', () => {
    const counts = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    counts[1]![21] = 3;
    const h = hourlyHeat({ counts });
    expect(h.rows[1]!.cells[21]!.detail).toBe('Tue 9pm: 3 cravings');
    expect(h.rows[0]!.cells[0]!).toMatchObject({ detail: 'Mon 12am: 0 cravings' });
    expect(h.columns[0]).toBe('12am');
    expect(h.columns[1]).toBe('');
  });
});
