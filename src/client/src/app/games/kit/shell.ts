import type { Game, GameContext, GameInspect } from '../contract';
import { ghostFrame, type GhostFrame, type GhostGesture } from './ghost';
import { createInput, type Input, type InputHandlers } from './input';
import { createLoop, type Loop } from './loop';
import { createSurface, type Surface } from './surface';
import { createIdle, type Idle } from './timers';

export interface ShellEnv {
  readonly ctx: GameContext;
  readonly surface: Surface;
  /** The game clock in ms: it only advances while frames run. */
  clock(): number;
  /** Something changed and needs a frame. */
  invalidate(): void;
  readonly reduced: boolean;
  /** A duration, or 0 with reduced motion. */
  dur(ms: number): number;
  /** Is the game running: started, and not paused or stopped? Gravity and clocks wait for it. */
  live(): boolean;
  /** The ghost hand right now, if it is showing. Draw it last. */
  ghost(): GhostFrame | null;
}

export interface ShellParts {
  /** Input the game takes. Every call also counts as "the person is here" for the idle hint. */
  handlers: InputHandlers;
  /** Advance by `dt` ms and draw. Return true while anything is still moving. */
  frame(dt: number): boolean;
  /** Draw now (the first board, and after a resize). */
  draw(): void;
  /** Is anything mid-move? `stop()` waits for it to land. */
  busy(): boolean;
  /** The gesture that shows a good next move, or null. */
  plan(): GhostGesture | null;
  inspect(): GameInspect;
}

/**
 * The lifecycle every game shares: mount, start, pause, resume, stop, destroy, the first-time
 * ghost hand, the idle hint, and the leak-counted kit pieces. A game supplies only its board:
 * what to draw, what input means, and what a good next move looks like. That is what keeps every
 * game's behavior (and so the contract tests) identical.
 */
export function createShell(label: string, build: (env: ShellEnv) => ShellParts): Game {
  let ctx!: GameContext;
  let surface: Surface | null = null;
  let loop: Loop | null = null;
  let input: Input | null = null;
  let idle: Idle | null = null;
  let parts: ShellParts | null = null;
  let clock = 0;
  let ghostPlan: GhostGesture | null = null;
  let ghostAt = 0;
  let started = false;
  let stopped = false;
  let paused = false;
  let destroyed = false;
  let waiting: (() => void)[] = [];

  const ghost = (): GhostFrame | null => {
    if (!ghostPlan) return null;
    const f = ghostFrame(ghostPlan, clock - ghostAt, ctx.reducedMotion);
    if (!f) ghostPlan = null;
    return f;
  };
  const poke = (): void => {
    idle?.poke();
    if (ghostPlan) {
      ghostPlan = null; // the person has taken over
      loop?.invalidate();
    }
  };

  function wrap(h: InputHandlers): InputHandlers {
    const w: InputHandlers = {};
    const tap = h.tap;
    if (tap)
      w.tap = (x, y) => {
        poke();
        tap(x, y);
      };
    const press = h.press;
    if (press)
      w.press = (x, y) => {
        poke();
        press(x, y);
      };
    const swipe = h.swipe;
    if (swipe)
      w.swipe = (d) => {
        poke();
        swipe(d);
      };
    const key = h.key;
    if (key)
      w.key = (a) => {
        poke();
        key(a);
      };
    const drag = h.drag;
    if (drag)
      w.drag = {
        start: (x, y) => {
          const claimed = drag.start(x, y);
          if (claimed) poke();
          return claimed;
        },
        move: (x, y) => {
          poke();
          drag.move(x, y);
        },
        end: (x, y) => {
          poke();
          drag.end(x, y);
        },
        cancel: () => drag.cancel(),
      };
    return w;
  }

  function showHint(): void {
    if (destroyed || !started || stopped || paused || !parts) return;
    const plan = parts.plan();
    if (!plan) return;
    ghostPlan = plan;
    ghostAt = clock;
    loop?.invalidate();
  }

  function flush(): void {
    const done = waiting;
    waiting = [];
    for (const r of done) r();
  }

  function frame(dt: number): boolean {
    clock += dt;
    const keep = parts?.frame(dt) ?? false;
    if (!keep && stopped) flush();
    return keep || ghostPlan !== null;
  }

  return {
    mount(c) {
      if (destroyed || surface) return;
      ctx = c;
      surface = createSurface(c.host, label, () => loop?.invalidate());
      const env: ShellEnv = {
        ctx: c,
        surface,
        clock: () => clock,
        invalidate: () => loop?.invalidate(),
        reduced: c.reducedMotion,
        dur: (ms) => (c.reducedMotion ? 0 : ms),
        ghost,
        live: () => started && !stopped && !paused,
      };
      parts = build(env);
      loop = createLoop(frame);
      idle = createIdle(showHint);
      input = createInput(surface.canvas, wrap(parts.handlers));
      parts.draw();
    },
    start() {
      if (destroyed || !surface || started) return;
      started = true;
      input?.enable();
      idle?.resume();
      if (ctx.plays === 0) showHint();
      loop?.invalidate();
    },
    pause() {
      if (destroyed) return;
      paused = true;
      input?.disable();
      idle?.pause();
      loop?.pause();
    },
    resume() {
      if (destroyed || !paused) return;
      paused = false;
      if (started && !stopped) {
        input?.enable();
        idle?.resume();
      }
      loop?.resume();
    },
    stop() {
      if (destroyed || stopped) return Promise.resolve();
      stopped = true;
      ghostPlan = null;
      input?.disable();
      idle?.pause();
      if (paused || !parts || !parts.busy()) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiting.push(resolve);
        loop?.invalidate();
      });
    },
    hint() {
      showHint();
    },
    inspect() {
      if (!parts) throw new Error('inspect before mount');
      return parts.inspect();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      input?.destroy();
      idle?.destroy();
      loop?.destroy();
      surface?.destroy();
      surface = null;
      flush();
    },
  };
}
