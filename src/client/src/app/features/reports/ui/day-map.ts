/**
 * The date maths and the words of "Day by day". Dates are ISO strings (`2026-11-02`) read as
 * calendar days in UTC, never as local instants, so no time zone can shift a square.
 */
import type { DayCount } from '../../../core/api/models';
import { yearIfNotNow } from '../words';

const DAY_MS = 86_400_000;
export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function utc(iso: string): Date {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Monday is 0. */
export const weekday = (iso: string): number => (utc(iso).getUTCDay() + 6) % 7;

export const addDays = (iso: string, days: number): string =>
  new Date(utc(iso).getTime() + days * DAY_MS).toISOString().slice(0, 10);

export interface MonthLabel {
  /** The week column it sits above. */
  column: number;
  label: string;
}

export interface DayMap {
  /** Weeks, oldest first; each has seven slots from Monday, `null` outside the journal. */
  weeks: (DayCount | null)[][];
  months: MonthLabel[];
}

/** Columns a month name needs before the next one, so names never overlap. */
const MONTH_ROOM = 2;

export function buildMap(days: readonly DayCount[]): DayMap {
  const first = days[0];
  if (!first) return { weeks: [], months: [] };
  const lead = weekday(first.date);
  const slots: (DayCount | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (slots.length % 7) slots.push(null);
  const weeks = Array.from({ length: slots.length / 7 }, (_, w) => slots.slice(w * 7, w * 7 + 7));

  const found: MonthLabel[] = [];
  weeks.forEach((week, column) => {
    // The column where a month begins holds its 1st; the first column names its own month.
    const starts = week.find((d) => d && d.date.endsWith('-01'));
    const day = starts ?? (column === 0 ? week.find((d) => d) : undefined);
    if (day) found.push({ column, label: MONTHS[utc(day.date).getUTCMonth()]!.slice(0, 3) });
  });
  // A partial first month with no room gives way to the one that begins after it.
  const months = found.filter(
    (m, i) => i + 1 === found.length || found[i + 1]!.column - m.column >= MONTH_ROOM,
  );
  return { weeks, months };
}

/** The shade: 0, 1, 2, 3, or 4 and more waves ridden. */
export const level = (ridden: number): number => Math.min(ridden, 4);

/** One dot a slip, up to three. */
export const dots = (slipped: number): number => Math.min(slipped, 3);

function told(d: DayCount): string {
  const parts: string[] = [];
  if (d.ridden) parts.push(`${d.ridden} ${d.ridden === 1 ? 'wave' : 'waves'} ridden`);
  if (d.slipped) parts.push(`${d.slipped} ${d.slipped === 1 ? 'slip' : 'slips'}`);
  if (parts.length) return parts.join(', ');
  if (!d.cravings) return 'no waves logged';
  return `${d.cravings} ${d.cravings === 1 ? 'wave' : 'waves'}, not finished`;
}

/** A square's accessible name: "Monday, November 2: 1 wave ridden, 1 slip". */
export function longName(d: DayCount, thisYear?: number): string {
  const date = utc(d.date);
  const year = yearIfNotNow(date.getUTCFullYear(), thisYear);
  return `${WEEKDAYS[weekday(d.date)]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}${year}: ${told(d)}`;
}

/** The line under the map: "Nov 2: 1 wave ridden, 1 slip." */
export function shortText(d: DayCount, thisYear?: number): string {
  const date = utc(d.date);
  const year = yearIfNotNow(date.getUTCFullYear(), thisYear);
  return `${MONTHS[date.getUTCMonth()]!.slice(0, 3)} ${date.getUTCDate()}${year}: ${told(d)}.`;
}

export interface Spot {
  week: number;
  day: number;
}

/** Where a key takes the focus. A move off the map, or onto a blank square, stays put. */
export function move(map: DayMap, from: Spot, key: string): Spot {
  const filled = (week: number) => !!map.weeks[week]?.[from.day];
  const row = map.weeks.map((_, w) => w).filter(filled);
  let to: Spot;
  switch (key) {
    case 'ArrowLeft':
      to = { week: from.week - 1, day: from.day };
      break;
    case 'ArrowRight':
      to = { week: from.week + 1, day: from.day };
      break;
    case 'ArrowUp':
      to = { week: from.week, day: from.day - 1 };
      break;
    case 'ArrowDown':
      to = { week: from.week, day: from.day + 1 };
      break;
    case 'Home':
      to = { week: row[0] ?? from.week, day: from.day };
      break;
    case 'End':
      to = { week: row.at(-1) ?? from.week, day: from.day };
      break;
    default:
      return from;
  }
  return map.weeks[to.week]?.[to.day] ? to : from;
}

/** Square size and the gap between squares, in px. */
export const CELL = 17;
export const GAP = 3;

/** The day whose square's centre is closest to a point measured from the grid's top left. */
export function nearest(map: DayMap, x: number, y: number): Spot | null {
  let best: Spot | null = null;
  let distance = Infinity;
  map.weeks.forEach((week, w) => {
    week.forEach((d, r) => {
      if (!d) return;
      const dx = w * (CELL + GAP) + CELL / 2 - x;
      const dy = r * (CELL + GAP) + CELL / 2 - y;
      if (dx * dx + dy * dy < distance) {
        distance = dx * dx + dy * dy;
        best = { week: w, day: r };
      }
    });
  });
  return best;
}
