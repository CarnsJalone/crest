import { debug } from './debug';

export interface Timers {
  /** Run `fn` once after `ms`. Returns a cancel function. */
  after(ms: number, fn: () => void): () => void;
  destroy(): void;
}

/** Timers the kit can count, and cancel all at once on destroy. */
export function createTimers(): Timers {
  const live = new Set<ReturnType<typeof setTimeout>>();
  return {
    after(ms, fn) {
      const handle = setTimeout(() => {
        live.delete(handle);
        debug.timers--;
        fn();
      }, ms);
      live.add(handle);
      debug.timers++;
      return () => {
        if (live.delete(handle)) {
          clearTimeout(handle);
          debug.timers--;
        }
      };
    },
    destroy() {
      for (const h of live) {
        clearTimeout(h);
        debug.timers--;
      }
      live.clear();
    },
  };
}

export interface Idle {
  /** Something happened: the quiet starts again. */
  poke(): void;
  pause(): void;
  /** Start (or restart) waiting. */
  resume(): void;
  destroy(): void;
}

/** First nudge after this long with no input, then no sooner than `QUIET` after that. */
export const IDLE_FIRST_MS = 9000;
export const IDLE_QUIET_MS = 25000;

/** Calls `fn` after `first` ms with no `poke()`, then again every `quiet` ms while still idle. */
export function createIdle(fn: () => void, first = IDLE_FIRST_MS, quiet = IDLE_QUIET_MS): Idle {
  const timers = createTimers();
  let cancel: (() => void) | null = null;
  let live = false;
  const arm = (ms: number): void => {
    cancel?.();
    cancel = timers.after(ms, () => {
      cancel = null;
      fn();
      if (live) arm(quiet);
    });
  };
  return {
    poke() {
      if (live) arm(first);
    },
    pause() {
      live = false;
      cancel?.();
      cancel = null;
    },
    resume() {
      live = true;
      arm(first);
    },
    destroy() {
      live = false;
      timers.destroy();
      cancel = null;
    },
  };
}
