import type { GameId } from '../core/api/models';
import type { Game, GameContext } from './contract';
import { leaks } from './kit/debug';
import { readPalette } from './kit/palette';
import { GAMES } from './registry';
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

  async function make(seed = 1, reducedMotion = false) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const announced: string[] = [];
    const ctx: GameContext = {
      host,
      seed,
      reducedMotion,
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
    for (const key of ['ArrowRight', 'ArrowDown', 'a', 'w', ' ', 'Enter', 'ArrowLeft', 'ArrowUp']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      frames.step(300);
    }
  }

  it('has a title and a one-line how-to, and loads a factory without mounting anything', async () => {
    expect(GAMES[id].title.length).toBeGreaterThan(0);
    expect(GAMES[id].howTo.length).toBeGreaterThan(0);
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
});
