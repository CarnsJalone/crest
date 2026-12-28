/** The weekday by hour grid, as rows of counted squares. */
export interface HeatCell {
  key: string;
  value: number;
  /** Shown when the cell is tapped. */
  detail: string;
}
export interface HeatRow {
  label: string;
  cells: HeatCell[];
}
export interface HeatData {
  columns: string[];
  rows: HeatRow[];
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const hourName = (h: number) => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;

/** `counts[weekday 0=Mon][hour]`, as the patterns report sends it. */
export function hourlyHeat(counts: readonly (readonly number[])[]): HeatData {
  return {
    columns: Array.from({ length: 24 }, (_, i) => hourName(i)),
    rows: DAYS.map((label, r) => ({
      label,
      cells: (counts[r] ?? []).map((n, hr) => ({
        key: `${r}-${hr}`,
        value: n,
        detail: `${label} ${hourName(hr)}m: ${n} ${n === 1 ? 'wave' : 'waves'}`,
      })),
    })),
  };
}
