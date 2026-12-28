/** The sentences of the Reports pages. Pure, so each variant and singular can be tested. */
import type { Comparison, Helps, Patterns } from '../../core/api/models';

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** ", 2025" after a date from another year than this one; nothing otherwise. */
export const yearIfNotNow = (year: number, thisYear = new Date().getFullYear()): string =>
  year === thisYear ? '' : `, ${year}`;

/** `2026-09-21` -> "Sep 21". Reads the text: no time zone can move the day. */
export function shortDate(iso: string, thisYear?: number): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return `${MONTHS[month - 1] ?? ''} ${day}${yearIfNotNow(year, thisYear)}`;
}

export interface Told {
  title: string;
  sentence: string;
  fromLabel: string;
}

export function comparisonWords(c: Comparison): Told {
  const whole = [Math.round(c.from.avg), Math.round(c.to.avg)];
  // "around 6 ... around 6" says nothing: show one decimal when the whole numbers match.
  const close = c.kind !== 'steady' && whole[0] === whole[1];
  const say = (avg: number) => (close ? avg.toFixed(1) : String(Math.round(avg)));
  const [from, to] = [say(c.from.avg), say(c.to.avg)];
  const fromLabel = c.baseline === 'first' ? 'First four weeks' : 'The four weeks before';
  if (c.kind === 'rougher') {
    return {
      title: 'A rougher month than the last one',
      sentence: `Waves started around ${to}. The month before, around ${from}.`,
      fromLabel,
    };
  }
  if (c.kind === 'steady') {
    return {
      title: 'Your waves are holding steady',
      sentence: `They still start around ${to}.`,
      fromLabel,
    };
  }
  return {
    title: 'Your waves are starting smaller',
    sentence:
      c.baseline === 'first'
        ? `They used to start around ${from}. This month they start around ${to}.`
        : `The month before, they started around ${from}. This month, around ${to}.`,
    fromLabel,
  };
}

export function clearDaysSentence(
  recent: { days: number; clear: number },
  earlier: { clear: number } | null,
): string {
  if (recent.days < 30) {
    if (recent.days === 1) {
      return recent.clear ? 'No slip logged on your first day.' : 'A slip is logged on day one.';
    }
    return `${recent.clear} of your first ${recent.days} days had no slip logged.`;
  }
  const first = `${recent.clear} of your last 30 days had no slip logged.`;
  return earlier ? `${first} The 30 before: ${earlier.clear}.` : first;
}

export const sinceSlip = (days: number): string =>
  days === 0 ? 'Your last slip was today.' : `${count(days, 'day')} since your last slip.`;

export const aboutPoints = (eases: number): string => count(Math.round(eases), 'point');

export function learningLine(learning: Helps['learning']): string {
  const each = learning.map((l) => `${l.name}, ${count(l.n, 'wave')} so far`);
  return `Still learning: ${each.join('; ')}.`;
}

/** The full bar of the ranked breaks: the next whole point above the best, at least 1. */
export const fullBar = (ranked: Helps['ranked']): number =>
  Math.max(1, Math.floor(Math.max(0, ...ranked.map((r) => r.eases))) + 1);

export type Part = Patterns['parts'][number]['part'];

export const PART_LABELS: Record<Part, string> = {
  morning: 'Morning',
  midday: 'Midday',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'After 9 PM',
};

const PART_TITLES: Record<Part, string> = {
  morning: 'in the morning',
  midday: 'around midday',
  afternoon: 'in the afternoon',
  evening: 'in the evening',
  night: 'after 9 PM',
};

export const partTitle = (part: Part | null): string =>
  part ? `Waves rise most ${PART_TITLES[part]}` : 'Waves rise at different times';

/** 21 -> "9 PM". */
export const hourText = (hour: number): string =>
  `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;

/** Only the night check-in (9 PM, or the small hours) is "tonight". */
export const isTonight = (hour: number): boolean => hour >= 21 || hour < 5;

const DAY_MS = 86_400_000;

/**
 * The day a check-in saved now is booked for: the next time its hour comes round. `dueAt` may
 * have passed (a plan not yet answered), and then saving books the day after.
 */
export function bookingWhen(dueAt: string, now: number, timeZone?: string): 'today' | 'tomorrow' {
  let next = Date.parse(dueAt);
  while (next <= now) next += DAY_MS;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone });
  return date.format(next) > date.format(now) ? 'tomorrow' : 'today';
}

/** "today", "tonight" or "tomorrow", as a plan's words go. */
export function dayWord(hour: number, when: 'today' | 'tomorrow'): string {
  if (when === 'tomorrow') return 'tomorrow';
  return isTonight(hour) ? 'tonight' : 'today';
}
