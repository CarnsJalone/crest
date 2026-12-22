import { debug } from './debug';

export interface Loop {
  /** Wake the loop: something changed and needs a frame. */
  invalidate(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}

const MAX_DT = 50;

/**
 * A requestAnimationFrame loop that runs only while there is something to animate: `frame`
 * returns true to keep going, false to sleep until `invalidate()`. An idle puzzle uses no CPU.
 * `dt` is clamped to 50 ms so a slow frame never jumps the game.
 */
export function createLoop(frame: (dtMs: number, now: number) => boolean): Loop {
  let id = 0;
  let paused = false;
  let destroyed = false;
  let last = 0;

  const tick = (t: number): void => {
    id = 0;
    debug.frames--;
    const dt = last ? Math.min(MAX_DT, Math.max(0, t - last)) : 16;
    last = t;
    if (frame(dt, t)) schedule();
    else last = 0;
  };
  function schedule(): void {
    if (id !== 0 || paused || destroyed) return;
    id = requestAnimationFrame(tick);
    debug.frames++;
  }
  function cancel(): void {
    if (id !== 0) {
      cancelAnimationFrame(id);
      id = 0;
      debug.frames--;
    }
  }
  return {
    invalidate: schedule,
    pause() {
      paused = true;
      cancel();
    },
    resume() {
      if (destroyed) return;
      paused = false;
      last = 0;
      schedule();
    },
    destroy() {
      destroyed = true;
      cancel();
    },
  };
}
