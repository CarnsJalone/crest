import type { ChartConfiguration, ChartOptions, ChartType } from 'chart.js';
import type { Bucket, Crest, Heatmap, Hourly, Outcomes, Trend } from '../../core/api/models';
import type { Palette } from '../../core/theme.service';

export type AnyChart = ChartConfiguration<'line'> | ChartConfiguration<'doughnut'>;

/** Plain table that mirrors a chart, for screen readers and "View as table". */
export interface TableData {
  head: string[];
  rows: (string | number)[][];
}

export interface HeatCell {
  key: string;
  value: number;
  /** Shown when the cell is tapped. */
  detail: string;
  /** Not a real day (padding before the range starts). */
  blank?: boolean;
}
export interface HeatRow {
  label: string;
  cells: HeatCell[];
}
export interface HeatData {
  columns: string[];
  rows: HeatRow[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** `2026-03-02` -> ["Mar", 2, 2026]. */
function parts(iso: string): [string, number, number] {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return [MONTHS[m - 1] ?? '', d, y];
}

/** `2026-03-02` -> "Mar 2" (or "Mar 2026" for month buckets). */
export function bucketLabel(start: string, bucket: Bucket): string {
  const [month, d, y] = parts(start);
  return bucket === 'month' ? `${month} ${y}` : `${month} ${d}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function base<T extends ChartType>(p: Palette): ChartOptions<T> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    color: p.ink,
    plugins: { legend: { labels: { color: p.ink, usePointStyle: true } } },
  } as ChartOptions<T>;
}

function axes(p: Palette, y: { max?: number; integers?: boolean }) {
  return {
    x: { ticks: { color: p.muted, maxRotation: 0, autoSkip: true }, grid: { color: p.line } },
    y: {
      beginAtZero: true,
      max: y.max,
      ticks: { color: p.muted, precision: y.integers ? 0 : undefined },
      grid: { color: p.line },
    },
  };
}

export function toTrendChart(t: Trend, p: Palette): ChartConfiguration<'line'> {
  const line = (label: string, color: string, data: number[]) => ({
    label,
    data,
    borderColor: color,
    backgroundColor: color,
    tension: 0.3,
    pointRadius: 3,
  });
  return {
    type: 'line',
    data: {
      labels: t.buckets.map((b) => bucketLabel(b.start, t.bucket)),
      datasets: [
        line(
          'Waves ridden',
          p.primary,
          t.buckets.map((b) => b.ridden),
        ),
        line(
          'Slips',
          p.coral,
          t.buckets.map((b) => b.slipped),
        ),
      ],
    },
    options: { ...base<'line'>(p), scales: axes(p, { integers: true }) },
  };
}

export const trendTable = (t: Trend): TableData => ({
  head: ['Period', 'Cravings', 'Ridden', 'Slipped'],
  rows: t.buckets.map((b) => [bucketLabel(b.start, t.bucket), b.cravings, b.ridden, b.slipped]),
});

const OUTCOME_ROWS = (o: Outcomes): [string, number][] => [
  ['Rode it out', o.rode_it_out],
  ['Slipped', o.slipped],
  ['Moved on', o.abandoned],
  ['Still open', o.open],
];

export function toOutcomesChart(o: Outcomes, p: Palette): ChartConfiguration<'doughnut'> {
  const rows = OUTCOME_ROWS(o);
  return {
    type: 'doughnut',
    data: {
      labels: rows.map(([l]) => l),
      datasets: [
        {
          data: rows.map(([, n]) => n),
          backgroundColor: [p.primary, p.coral, p.sand, p.line],
          borderColor: p.surface,
          borderWidth: 2,
        },
      ],
    },
    options: {
      ...base(p),
      cutout: '62%',
      plugins: { legend: { position: 'bottom', labels: { color: p.ink } } },
    },
  };
}

export const outcomesTable = (o: Outcomes): TableData => ({
  head: ['Outcome', 'Waves'],
  rows: OUTCOME_ROWS(o),
});

export const outcomesTotal = (o: Outcomes): number =>
  o.rode_it_out + o.slipped + o.abandoned + o.open;

export function toCrestChart(c: Crest, p: Palette): ChartConfiguration<'line'> {
  const line = (label: string, color: string, data: (number | null)[]) => ({
    label,
    data,
    borderColor: color,
    backgroundColor: color,
    tension: 0.3,
    pointRadius: 3,
    spanGaps: true,
  });
  return {
    type: 'line',
    data: {
      labels: c.series.map((s) => bucketLabel(s.start, c.bucket)),
      datasets: [
        line(
          'At the start',
          p.coral,
          c.series.map((s) => s.avg_start),
        ),
        line(
          'At the end',
          p.primary,
          c.series.map((s) => s.avg_end),
        ),
      ],
    },
    options: { ...base<'line'>(p), scales: axes(p, { max: 10 }) },
  };
}

export const crestTable = (c: Crest): TableData => ({
  head: ['Period', 'Waves rated', 'Start', 'End'],
  rows: c.series.map((s) => [
    bucketLabel(s.start, c.bucket),
    s.n,
    s.avg_start?.toFixed(1) ?? '–',
    s.avg_end?.toFixed(1) ?? '–',
  ]),
});

/** Days as weekday rows by week columns, newest `maxWeeks` weeks only (the box scrolls on phones). */
export function calendarHeat(h: Heatmap, maxWeeks = 26): HeatData {
  const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0
  const days = h.days;
  const firstDay = days[0];
  if (!firstDay) return { columns: [], rows: [] };
  const lead = weekday(firstDay.date);
  const slots: (Heatmap['days'][number] | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (slots.length % 7) slots.push(null);
  let weeks = Array.from({ length: slots.length / 7 }, (_, w) => slots.slice(w * 7, w * 7 + 7));
  weeks = weeks.slice(-maxWeeks);
  const columns = weeks.map((wk, i) => {
    const first = wk.find((d) => d !== null);
    if (!first) return '';
    const [month, d] = parts(first.date);
    return i === 0 || d <= 7 ? month : '';
  });
  const rows = DAYS.map((label, r) => ({
    label,
    cells: weeks.map((wk, w): HeatCell => {
      const day = wk[r];
      if (!day) return { key: `${r}-${w}`, value: 0, detail: '', blank: true };
      const [month, d] = parts(day.date);
      const text = day.cravings
        ? `${plural(day.cravings, 'craving')}, ${day.ridden} ridden out`
        : 'No cravings';
      return { key: day.date, value: day.cravings, detail: `${month} ${d}: ${text}` };
    }),
  }));
  return { columns, rows };
}

const hourName = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

export function hourlyHeat(h: Hourly): HeatData {
  return {
    columns: Array.from({ length: 24 }, (_, i) => (i % 3 === 0 ? hourName(i) : '')),
    rows: DAYS.map((label, r) => ({
      label,
      cells: (h.counts[r] ?? []).map((n, hr) => ({
        key: `${r}-${hr}`,
        value: n,
        detail: `${label} ${hourName(hr)}: ${plural(n, 'craving')}`,
      })),
    })),
  };
}

export const hasHeat = (d: HeatData): boolean =>
  d.rows.some((r) => r.cells.some((c) => c.value > 0));
