import { pointer } from '../test-env';
import type { GameModel } from '../../../../../src/client/src/app/games/model';
import {
  ghostFrame,
  GHOST_MS,
  GHOST_STILL_MS,
} from '../../../../../src/client/src/app/games/kit/ghost';
import { createInput, PRESS_MS } from '../../../../../src/client/src/app/games/kit/input';
import { createRng, type Rng } from '../../../../../src/client/src/app/games/kit/rng';
import { createRun, replay } from '../../../../../src/client/src/app/games/kit/run';
import { createIdle } from '../../../../../src/client/src/app/games/kit/timers';

describe('input: a claimed drag that does not move', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function setup() {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const seen: string[] = [];
    const input = createInput(el, {
      tap: () => seen.push('tap'),
      press: () => seen.push('press'),
      drag: {
        start: () => (seen.push('start'), true),
        move: () => seen.push('move'),
        end: () => seen.push('end'),
        cancel: () => seen.push('cancel'),
      },
    });
    input.enable();
    return { el, seen, input };
  }

  it('is a tap when it is released in place', () => {
    const { el, seen, input } = setup();
    el.dispatchEvent(pointer('pointerdown', 5, 5, 0));
    el.dispatchEvent(pointer('pointerup', 5, 5, 80));
    expect(seen).toEqual(['start', 'cancel', 'tap']);
    input.destroy();
  });

  it('is a press when held, and not also a tap', () => {
    vi.useFakeTimers();
    const { el, seen, input } = setup();
    el.dispatchEvent(pointer('pointerdown', 5, 5, 0));
    vi.advanceTimersByTime(PRESS_MS + 10);
    el.dispatchEvent(pointer('pointerup', 5, 5, 600));
    expect(seen).toEqual(['start', 'press', 'cancel']);
    input.destroy();
  });

  it('is a drag once it moves', () => {
    const { el, seen, input } = setup();
    el.dispatchEvent(pointer('pointerdown', 5, 5, 0));
    el.dispatchEvent(pointer('pointermove', 60, 5, 20));
    el.dispatchEvent(pointer('pointerup', 60, 5, 60));
    expect(seen).toEqual(['start', 'move', 'end']);
    input.destroy();
  });

  it('takes r, f and l as rotate, flip and alt, and does not repeat them', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const keys: string[] = [];
    const input = createInput(el, { key: (k) => keys.push(k) });
    input.enable();
    for (const key of ['r', 'f', 'l']) window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', repeat: true }));
    expect(keys).toEqual(['rotate', 'flip', 'alt']);
    input.destroy();
  });
});

describe('idle', () => {
  afterEach(() => vi.useRealTimers());

  it('fires after the first wait, stays quiet after a poke, and stops when paused', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const idle = createIdle(fn, 1000, 5000);
    idle.resume();
    vi.advanceTimersByTime(900);
    idle.poke();
    vi.advanceTimersByTime(900);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(4800);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(2);
    idle.pause();
    vi.advanceTimersByTime(20000);
    expect(fn).toHaveBeenCalledTimes(2);
    idle.destroy();
  });
});

describe('ghost hand', () => {
  const swipe = { kind: 'swipe', from: [0, 0], to: [100, 0] } as const;

  it('moves along a swipe and is gone after its time', () => {
    const mid = ghostFrame(swipe, 800, false);
    expect(mid?.x).toBeGreaterThan(0);
    expect(mid?.x).toBeLessThan(100);
    expect(ghostFrame(swipe, GHOST_MS, false)).toBeNull();
    expect(ghostFrame(swipe, -1, false)).toBeNull();
  });

  it('is a still mark with reduced motion, shown longer', () => {
    const f = ghostFrame(swipe, 100, true);
    expect(f?.still).toBe(true);
    expect(f?.x).toBe(100);
    expect(ghostFrame(swipe, GHOST_MS + 100, true)).not.toBeNull();
    expect(ghostFrame(swipe, GHOST_STILL_MS, true)).toBeNull();
  });

  it('a press fills its ring', () => {
    expect(ghostFrame({ kind: 'press', at: [5, 5] }, 1100, false)?.ring).toBe(1);
  });
});

describe('run and replay', () => {
  interface S {
    n: number;
    tier: number;
  }
  const model = {
    maxTier: 3,
    generate: (rng: Rng, tier: number) => ({ n: rng.int(100), tier }),
    apply: (s: S, m: number) => ({ ...s, n: s.n + m }),
    wash: (s: S) => ({ ...s, n: 0 }),
    nextTier: (t: number) => t + 1,
  } as unknown as GameModel<S, number>;

  it('replaying the log gives the state the run reached', () => {
    const run = createRun(model, createRng(7), 1);
    run.apply(3);
    run.apply(4);
    run.wash();
    run.apply(5);
    run.advance({ moves: 1, optimal: 1, hints: 0, ms: 0 });
    run.apply(2);
    expect(replay(model, 7, 1, run.log, createRng)).toEqual(run.state);
    expect(run.log.map((e) => e.k)).toEqual(['move', 'move', 'wash', 'move', 'next', 'move']);
  });
});
