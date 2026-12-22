import type { Game, GameContext } from '../contract';
import { createInput, type Direction, type Input } from '../kit/input';
import { createLoop, type Loop } from '../kit/loop';
import { createRng, type Rng } from '../kit/rng';
import { createSurface, type Surface } from '../kit/surface';
import { clamp01, easeOutCubic, lerp } from '../kit/tween';
import { SIZE, canMove, move, newBoard, spawn, wash, type Dir, type MoveResult } from './logic';
import { drawBoard, type Ring, type Sprite } from './render';

const SLIDE_MS = 110;
const POP_MS = 120;
const WASH_MS = 500;

interface MoveAnim {
  readonly start: number;
  readonly res: MoveResult;
  readonly spawned: { at: number; tier: number } | null;
}

interface WashAnim {
  readonly start: number;
  readonly before: Uint8Array;
  readonly after: Uint8Array;
  readonly cleared: ReadonlySet<number>;
  readonly planted: readonly { at: number; tier: number }[];
}

const cx = (i: number): number => (i % SIZE) + 0.5;
const cy = (i: number): number => Math.floor(i / SIZE) + 0.5;

/** Tidepool: slide shells; two alike become one bigger. When it fills, a wave clears the small ones. */
export function createGame(): Game {
  let ctx!: GameContext;
  let surface: Surface | null = null;
  let loop: Loop | null = null;
  let input: Input | null = null;
  let rng!: Rng;
  let board: Uint8Array = new Uint8Array(SIZE * SIZE);
  let clock = 0;
  let moving: MoveAnim | null = null;
  let washing: WashAnim | null = null;
  let queued: Dir | null = null;
  let started = false;
  let stopped = false;
  let paused = false;
  let destroyed = false;
  let waiting: (() => void)[] = [];

  const reduced = (): boolean => ctx.reducedMotion;
  const busy = (): boolean => moving !== null || washing !== null;

  function afterSettled(): void {
    if (!canMove(board)) startWash();
    else if (queued && !stopped) {
      const d = queued;
      queued = null;
      doMove(d);
    }
  }

  function startWash(): void {
    const w = wash(board, rng);
    ctx.announce('A wave cleared the small shells.');
    if (reduced()) {
      board = w.board;
      afterSettled();
      return;
    }
    washing = {
      start: clock,
      before: board,
      after: w.board,
      cleared: new Set(w.cleared),
      planted: w.planted,
    };
  }

  function doMove(dir: Dir): void {
    const res = move(board, dir);
    if (!res.moved) return;
    board = res.board;
    const spawned = spawn(board, rng);
    if (reduced()) {
      afterSettled();
      loop?.invalidate();
      return;
    }
    moving = { start: clock, res, spawned };
    loop?.invalidate();
  }

  function swipe(dir: Direction): void {
    if (stopped) return;
    if (busy()) {
      queued ??= dir; // buffer one; drop the rest
      return;
    }
    doMove(dir);
  }

  const handlers = {
    swipe,
    key: (a: Direction | 'select') => {
      if (a !== 'select') swipe(a);
    },
  };

  function sprites(): { list: Sprite[]; rings: Ring[]; wave: number } {
    const list: Sprite[] = [];
    const rings: Ring[] = [];
    if (moving) {
      const t = clock - moving.start;
      const slide = easeOutCubic(t / SLIDE_MS);
      for (const s of moving.res.slides) {
        if (s.merged && t >= SLIDE_MS) continue;
        list.push({
          x: lerp(cx(s.from), cx(s.to), slide),
          y: lerp(cy(s.from), cy(s.to), slide),
          tier: s.tier,
          scale: 1,
          alpha: 1,
        });
      }
      if (t >= SLIDE_MS) {
        const p = clamp01((t - SLIDE_MS) / POP_MS);
        for (const m of moving.res.merges) {
          list.push({
            x: cx(m.at),
            y: cy(m.at),
            tier: m.tier,
            scale: 1 + 0.18 * Math.sin(Math.PI * p),
            alpha: 1,
          });
        }
        for (const f of moving.res.floats) rings.push({ x: cx(f), y: cy(f), t: p });
        if (moving.spawned) {
          const sp = moving.spawned;
          list.push({
            x: cx(sp.at),
            y: cy(sp.at),
            tier: sp.tier,
            scale: 0.6 + 0.4 * easeOutCubic(p),
            alpha: p,
          });
        }
      }
      return { list, rings, wave: -1 };
    }
    if (washing) {
      const p = clamp01((clock - washing.start) / WASH_MS);
      for (const [i, tier] of washing.before.entries()) {
        if (!tier) continue;
        // The wave rises from the bottom: low rows go first.
        const rowT = ((SIZE - 1 - Math.floor(i / SIZE)) / SIZE) * 0.7;
        const alpha = washing.cleared.has(i) ? 1 - clamp01((p - rowT) / 0.3) : 1;
        list.push({ x: cx(i), y: cy(i), tier, scale: 1, alpha });
      }
      for (const pl of washing.planted) {
        list.push({
          x: cx(pl.at),
          y: cy(pl.at),
          tier: pl.tier,
          scale: 1,
          alpha: clamp01((p - 0.7) / 0.3),
        });
      }
      return { list, rings, wave: p };
    }
    for (const [i, tier] of board.entries()) {
      if (tier) list.push({ x: cx(i), y: cy(i), tier, scale: 1, alpha: 1 });
    }
    return { list, rings, wave: -1 };
  }

  function draw(): void {
    if (!surface) return;
    const s = sprites();
    drawBoard(surface.ctx, {
      w: surface.width,
      h: surface.height,
      palette: ctx.palette,
      sprites: s.list,
      rings: s.rings,
      wave: s.wave,
    });
  }

  function update(): void {
    if (moving && clock - moving.start >= SLIDE_MS + POP_MS) {
      moving = null;
      afterSettled();
    }
    if (washing && clock - washing.start >= WASH_MS) {
      board = washing.after;
      washing = null;
      afterSettled();
    }
  }

  function flush(): void {
    const done = waiting;
    waiting = [];
    for (const r of done) r();
  }

  function frame(dt: number): boolean {
    clock += dt;
    update();
    draw();
    const keep = busy();
    if (!keep && stopped) flush();
    return keep;
  }

  return {
    mount(c) {
      if (destroyed || surface) return;
      ctx = c;
      rng = createRng(c.seed);
      surface = createSurface(
        c.host,
        'Tidepool: slide the shells; two alike become one bigger',
        () => loop?.invalidate(),
      );
      board = newBoard(rng);
      loop = createLoop(frame);
      input = createInput(surface.canvas, handlers);
      draw();
    },
    start() {
      if (destroyed || !surface || started) return;
      started = true;
      input?.enable();
      loop?.invalidate();
    },
    pause() {
      if (destroyed) return;
      paused = true;
      input?.disable();
      loop?.pause();
    },
    resume() {
      if (destroyed || !paused) return;
      paused = false;
      if (started && !stopped) input?.enable();
      loop?.resume();
    },
    stop() {
      if (destroyed || stopped) return Promise.resolve();
      stopped = true;
      queued = null;
      input?.disable();
      if (paused || !busy()) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiting.push(resolve);
        loop?.invalidate();
      });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      input?.destroy();
      loop?.destroy();
      surface?.destroy();
      surface = null;
      flush();
    },
  };
}
