/** Where a wave is, read from the session alone. Pure, so Home can use it without the wave pages. */
import type { BreakRun, Session } from '../../core/api/models';

/** The latest break that was not swapped away. */
export function lastRun(s: Session): BreakRun | null {
  return (s.break_runs ?? []).filter((r) => r.result !== 'skipped').at(-1) ?? null;
}

/**
 * A break started without the wave's questions ("I'm about to capsize", or a planned check-in):
 * they are asked afterwards, at `after` instead of `close`.
 */
export function asksAfter(pick: BreakRun['pick'] | undefined): boolean {
  return pick !== undefined && pick !== 'chosen';
}

/** The wave's latest break was one of those. */
export function askedAfter(s: Session): boolean {
  return asksAfter(lastRun(s)?.pick);
}

/** Where "Still riding it" goes: its swell's breaks, else the still-riding page, else the swells. */
export function resumePath(s: Session): string[] {
  if (s.swell_id) return ['/s', s.id, 'w'];
  return askedAfter(s) ? ['/s', s.id, 'still'] : ['/s', s.id];
}
