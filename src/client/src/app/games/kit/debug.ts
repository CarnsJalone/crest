/**
 * Live counters of what the kit has handed out and not yet taken back. The lab shows them and
 * the contract test asserts all are zero after destroy: that is the leak check.
 */
export interface DebugCounters {
  listeners: number;
  frames: number;
  observers: number;
  timers: number;
}

export const debug: DebugCounters = { listeners: 0, frames: 0, observers: 0, timers: 0 };

export function leaks(): DebugCounters {
  return { ...debug };
}
