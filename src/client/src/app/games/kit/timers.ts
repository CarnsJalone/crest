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
