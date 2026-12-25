/** Where a wave is, read from the session alone. Pure, so Home can use it without the wave pages. */
import type { BreakRun, Session } from '../../core/api/models';

/** The latest break that was not swapped away. */
export function lastRun(s: Session): BreakRun | null {
  return (s.break_runs ?? []).filter((r) => r.result !== 'skipped').at(-1) ?? null;
}

/** The wave's latest break came from "I'm about to capsize". */
export function capsized(s: Session): boolean {
  return lastRun(s)?.pick === 'capsize';
}

/** Where "Still riding it" goes: its swell's breaks, else the still-riding page, else the swells. */
export function resumePath(s: Session): string[] {
  if (s.swell_id) return ['/s', s.id, 'w'];
  return capsized(s) ? ['/s', s.id, 'still'] : ['/s', s.id];
}
