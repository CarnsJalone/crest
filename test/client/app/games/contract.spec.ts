import type { GameId } from '../../../../src/client/src/app/core/api/models';
import type {
  Game,
  GameContext,
  GameInfo,
  Gesture,
} from '../../../../src/client/src/app/games/contract';
import { leaks } from '../../../../src/client/src/app/games/kit/debug';
import type { KeyAction } from '../../../../src/client/src/app/games/kit/input';
import { readPalette } from '../../../../src/client/src/app/games/kit/palette';
import { createRng } from '../../../../src/client/src/app/games/kit/rng';
import { replay } from '../../../../src/client/src/app/games/kit/run';
import { GAMES } from '../../../../src/client/src/app/games/registry';
import {
  FEEDBACK_FRAMES,
  FORBIDDEN_WORDS,
  IDLE_HINT_MS,
  IDLE_QUIET_MIN_MS,
  TARGET_PX,
} from '../../../../src/client/src/app/games/quality/thresholds';
import {
  installFrames,
  pointer,
  stubCanvas,
  stubResizeObserver,
  type CanvasRecorder,
  type FrameClock,
} from './test-env';

const IDS = Object.keys(GAMES) as GameId[];

describe.each(IDS)('game contract: %s', (id) => {
  let frames: FrameClock;
  let canvas: CanvasRecorder;
  let restoreRO: () => void;
  let baseline: ReturnType<typeof leaks>;

  beforeEach(() => {
    frames = installFrames();
    canvas = stubCanvas();
    restoreRO = stubResizeObserver();
    baseline = leaks();
  });
  afterEach(() => {
    frames.restore();
    canvas.restore();
    restoreRO();
    document.body.innerHTML = '';
  });

  async function make(seed = 1, reducedMotion = false, plays = 1, size?: [number, number]) {
    const host = document.createElement('div');
    if (size) {
      Object.defineProperty(host, 'clientWidth', { value: size[0] });
      Object.defineProperty(host, 'clientHeight', { value: size[1] });
    }
    document.body.appendChild(host);
    const announced: string[] = [];
    const ctx: GameContext = {
      host,
      seed,
      reducedMotion,
      plays,
      palette: readPalette(host),
      announce: (t) => announced.push(t),
    };
    const game: Game = (await GAMES[id].load())();
    return { host, ctx, game, announced };
  }

  /** Real-looking play: taps over the board, a swipe each way, every key. */
  function play(host: HTMLElement): void {
    const el = host.querySelector('canvas') as HTMLCanvasElement;
    for (const [x, y] of [
      [160, 160],
      [100, 100],
      [220, 200],
      [5, 5],
      [319, 319],
    ] as const) {
      el.dispatchEvent(pointer('pointerdown', x, y, 0));
      el.dispatchEvent(pointer('pointerup', x, y, 40));
      frames.step(200);
    }
    for (const [dx, dy] of [
      [90, 0],
      [-90, 0],
      [0, 90],
      [0, -90],
    ] as const) {
      el.dispatchEvent(pointer('pointerdown', 150, 150, 0));
      el.dispatchEvent(pointer('pointermove', 150 + dx, 150 + dy, 20));
      el.dispatchEvent(pointer('pointerup', 150 + dx, 150 + dy, 60));
      frames.step(300);
    }
    for (const key of [
      'ArrowRight',
      'ArrowDown',
      'a',
      'w',
      ' ',
      'Enter',
      'ArrowLeft',
      'ArrowUp',
      'r',
      'f',
      'l',
    ]) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      frames.step(300);
    }
  }

  it('has a title and how-to lines, and loads a factory without mounting anything', async () => {
    expect(GAMES[id].title.length).toBeGreaterThan(0);
    expect(GAMES[id].goal.length).toBeGreaterThan(0);
    expect(typeof (await GAMES[id].load())).toBe('function');
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('mounts one canvas, draws, and takes no input until it starts', async () => {
    const { host, ctx, game } = await make();
    game.mount(ctx);
    expect(host.querySelectorAll('canvas')).toHaveLength(1);
    expect(canvas.calls.length).toBeGreaterThan(0);
    canvas.clear();
    play(host);
    expect(canvas.calls).toHaveLength(0); // nothing reacted: not started
    game.destroy();
  });

  it('plays through taps, swipes and keys without throwing, and keeps drawing', async () => {
    const { host, ctx, game } = await make(3);
    game.mount(ctx);
    game.start();
    canvas.clear();
    play(host);
    expect(canvas.calls.length).toBeGreaterThan(0);
    game.destroy();
  });

  it('draws nothing while paused, and carries on after resume', async () => {
    const { host, ctx, game } = await make(3);
    game.mount(ctx);
    game.start();
    game.pause();
    canvas.clear();
    play(host);
    frames.step(500);
    expect(canvas.calls).toHaveLength(0);
    game.resume();
    play(host);
    expect(canvas.calls.length).toBeGreaterThan(0);
    game.destroy();
  });

  it('stop resolves within 600 ms, whatever is moving, and then takes no input', async () => {
    const { host, ctx, game } = await make(4);
    game.mount(ctx);
    game.start();
    const el = host.querySelector('canvas') as HTMLCanvasElement;
    el.dispatchEvent(pointer('pointerdown', 160, 160, 0));
    el.dispatchEvent(pointer('pointerup', 160, 160, 30));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    const done = game.stop().then(() => 'stopped');
    frames.step(600);
    const late = new Promise((r) => setTimeout(() => r('too slow'), 50));
    expect(await Promise.race([done, late])).toBe('stopped');
    canvas.clear();
    play(host);
    expect(canvas.calls).toHaveLength(0);
    game.destroy();
  });

  it('stop on a game that was never started, or is paused, still resolves', async () => {
    const a = await make();
    a.game.mount(a.ctx);
    await a.game.stop();
    a.game.destroy();
    const b = await make();
    b.game.mount(b.ctx);
    b.game.start();
    b.game.pause();
    await b.game.stop();
    b.game.destroy();
  });

  it('destroy empties the host and gives back every listener, frame, observer and timer', async () => {
    const { host, ctx, game } = await make(5);
    game.mount(ctx);
    game.start();
    play(host);
    game.destroy();
    expect(host.children).toHaveLength(0);
    expect(leaks()).toEqual(baseline);
    expect(frames.pending()).toBe(0);
  });

  it('survives destroy twice, and any call after destroy', async () => {
    const { ctx, game } = await make();
    game.mount(ctx);
    game.start();
    game.destroy();
    game.destroy();
    game.start();
    game.pause();
    game.resume();
    await game.stop();
    expect(leaks()).toEqual(baseline);
  });

  it('destroy works from any state, even unmounted', async () => {
    const { game } = await make();
    expect(() => game.destroy()).not.toThrow();
  });

  it('opens the same board for the same seed, and another for another seed', async () => {
    const first = async (seed: number): Promise<string> => {
      const { ctx, game } = await make(seed);
      canvas.clear();
      game.mount(ctx);
      const h = canvas.hash();
      game.destroy();
      return h;
    };
    const a = await first(21);
    expect(await first(21)).toBe(a);
    expect(await first(22)).not.toBe(a);
  });

  it('plays with reduced motion too, and stops at once', async () => {
    const { host, ctx, game } = await make(6, true);
    game.mount(ctx);
    game.start();
    play(host);
    await game.stop();
    game.destroy();
    expect(leaks()).toEqual(baseline);
  });

  // ---- the standard: how a game must behave on screen (.rnd/15 §4) ----

  const KEY: Record<KeyAction, string> = {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    select: ' ',
    rotate: 'r',
    flip: 'f',
    alt: 'l',
  };
  const W = 320; // what a canvas measures in jsdom, which has no layout

  /** Deliver one gesture the way a finger or a mouse would. */
  function gesture(host: HTMLElement, g: Gesture): void {
    const el = host.querySelector('canvas') as HTMLCanvasElement;
    const at = (p: readonly [number, number]) => [p[0] * W, p[1] * W] as const;
    if ('tap' in g) {
      const [x, y] = at(g.tap);
      el.dispatchEvent(pointer('pointerdown', x, y, 0));
      el.dispatchEvent(pointer('pointerup', x, y, 40));
    } else if ('press' in g) {
      const [x, y] = at(g.press);
      el.dispatchEvent(pointer('pointerdown', x, y, 0));
      vi.advanceTimersByTime(600);
      el.dispatchEvent(pointer('pointerup', x, y, 650));
    } else if ('swipe' in g) {
      const d = { left: [-90, 0], right: [90, 0], up: [0, -90], down: [0, 90] }[g.swipe] as [
        number,
        number,
      ];
      el.dispatchEvent(pointer('pointerdown', 150, 150, 0));
      el.dispatchEvent(pointer('pointermove', 150 + d[0], 150 + d[1], 20));
      el.dispatchEvent(pointer('pointerup', 150 + d[0], 150 + d[1], 60));
    } else {
      const [x0, y0] = at(g.drag[0]);
      const [x1, y1] = at(g.drag[1]);
      el.dispatchEvent(pointer('pointerdown', x0, y0, 0));
      el.dispatchEvent(pointer('pointermove', (x0 + x1) / 2, (y0 + y1) / 2, 20));
      el.dispatchEvent(pointer('pointermove', x1, y1, 40));
      el.dispatchEvent(pointer('pointerup', x1, y1, 60));
    }
  }
  const keyDown = (a: KeyAction): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: KEY[a], cancelable: true }));
  };

  async function reached(info: GameInfo, how: 'keys' | 'touch') {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host, ctx, game } = await make(1, false, 0);
    game.mount(ctx);
    game.start();
    const before = game.inspect();
    if (how === 'keys') {
      for (const k of info.tutorial.keys) {
        keyDown(k);
        frames.step(32);
      }
    } else {
      for (const g of info.tutorial.touch) {
        gesture(host, g);
        frames.step(32);
      }
    }
    if (!(await GAMES[info.title.toLowerCase() as keyof typeof GAMES].model()).solve)
      frames.step(900); // a stone has to land
    const after = game.inspect();
    game.destroy();
    vi.useRealTimers();
    return { before, after };
  }

  it('opens on the first board the first time and a real board after that', async () => {
    const first = await make(1, false, 0);
    first.game.mount(first.ctx);
    expect(first.game.inspect().tier).toBe(0);
    first.game.destroy();
    const again = await make(1, false, 1);
    again.game.mount(again.ctx);
    expect(again.game.inspect().tier).toBe(1);
    again.game.destroy();
  });

  it.each(['keys', 'touch'] as const)('finishes the first board by %s alone', async (how) => {
    const model = await GAMES[id].model();
    const { before, after } = await reached(GAMES[id], how);
    if (model.solve) expect(after.status).toBe('solved');
    else expect(after.hash).not.toBe(before.hash);
  });

  it('answers every input within a frame, even one that changes nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const info = GAMES[id];
    const { host, ctx, game } = await make(2, false, 0); // the first board, which the tutorial gestures fit
    game.mount(ctx);
    game.start();
    frames.step(500);
    for (const k of info.tutorial.keys) {
      canvas.clear();
      keyDown(k);
      frames.step(16 * FEEDBACK_FRAMES);
      expect(canvas.calls.length, `key ${k}`).toBeGreaterThan(0);
      frames.step(500);
    }
    for (const g of info.tutorial.touch) {
      canvas.clear();
      gesture(host, g);
      frames.step(16 * FEEDBACK_FRAMES);
      expect(canvas.calls.length, JSON.stringify(g)).toBeGreaterThan(0);
      frames.step(500);
    }
    game.destroy();
    vi.useRealTimers();
  });

  it('shows the ghost hand when asked, once, and not before it starts', async () => {
    const { ctx, game } = await make(3, false, 1);
    game.mount(ctx);
    game.hint(); // not started: nothing
    frames.step(100);
    canvas.clear();
    game.hint();
    frames.step(100);
    expect(canvas.calls.length).toBe(0);
    game.start();
    frames.step(500);
    canvas.clear();
    game.hint();
    frames.step(300);
    expect(canvas.calls.length).toBeGreaterThan(0);
    frames.step(3000); // the hand is gone and the loop sleeps again
    if (!GAMES[id].realtime) expect(frames.pending()).toBe(0);
    game.destroy();
  });

  it('shows the ghost hand by itself the first time it is played', async () => {
    const countAfterStart = async (plays: number): Promise<number> => {
      const { ctx, game } = await make(4, false, plays);
      game.mount(ctx);
      canvas.clear();
      game.start();
      frames.step(700);
      const n = canvas.calls.length;
      game.destroy();
      return n;
    };
    expect(await countAfterStart(0)).toBeGreaterThan(await countAfterStart(1));
  });

  it('nudges with the ghost hand when the person has been still, then lets them be', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { ctx, game } = await make(5, false, 1);
    game.mount(ctx);
    game.start();
    frames.step(500);
    canvas.clear();
    vi.advanceTimersByTime(IDLE_HINT_MS - 1000);
    frames.step(100);
    if (!GAMES[id].realtime) expect(canvas.calls.length).toBe(0);
    vi.advanceTimersByTime(1000);
    frames.step(300);
    expect(canvas.calls.length).toBeGreaterThan(0);
    frames.step(3000);
    canvas.clear();
    vi.advanceTimersByTime(IDLE_QUIET_MIN_MS - 1000);
    frames.step(100);
    if (!GAMES[id].realtime) expect(canvas.calls.length).toBe(0); // quiet for a good while after a nudge
    game.destroy();
    vi.useRealTimers();
  });

  it('keeps every target big enough to hit on a 360 px wide phone', async () => {
    const { ctx, game } = await make(6, false, 1, [360, 640]);
    game.mount(ctx);
    expect(game.inspect().minTargetPx).toBeGreaterThanOrEqual(TARGET_PX);
    game.destroy();
  });

  it('is the bare model underneath: replaying its log on the model gives the same board', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const model = await GAMES[id].model();
    const { host, ctx, game } = await make(8, false, 1);
    game.mount(ctx);
    game.start();
    play(host);
    for (const g of GAMES[id].tutorial.touch) {
      gesture(host, g);
      frames.step(100);
    }
    frames.step(2000);
    const seen = game.inspect();
    expect(seen.hash).toBe(model.hash(replay(model, 8, 1, seen.log, (seed) => createRng(seed))));
    game.destroy();
    vi.useRealTimers();
  });

  it('never says anything that is not calm', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host, ctx, game, announced } = await make(9, false, 1);
    game.mount(ctx);
    game.start();
    for (let i = 0; i < 6; i++) play(host);
    game.destroy();
    vi.useRealTimers();
    for (const line of announced) {
      for (const w of FORBIDDEN_WORDS) expect(line.toLowerCase(), line).not.toContain(w);
    }
  });
});
