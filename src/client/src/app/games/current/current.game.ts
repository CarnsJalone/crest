import type { Game, GameContext } from '../contract';
import { createInput, type Input } from '../kit/input';
import { createLoop, type Loop } from '../kit/loop';
import { createRng, type Rng } from '../kit/rng';
import { createSurface, type Surface } from '../kit/surface';
import { easeInOutSine } from '../kit/tween';
import { boardSize, flow, generate, isSolved, turn, type Board, type Flow } from './logic';
import { TURN_MS, drawBoard, hit, layout } from './render';

type Phase = 'play' | 'hold' | 'ripple' | 'out' | 'in';

const FILL_STEP = 25;
const HOLD = 250;
const RIPPLE = 400;
const SLIDE = 300;
const HOLD_REDUCED = 600;

/** Current: turn tiles so a current runs from the spring to every tile. */
export function createGame(): Game {
  let ctx!: GameContext;
  let surface: Surface | null = null;
  let loop: Loop | null = null;
  let input: Input | null = null;
  let rng!: Rng;
  let board!: Board;
  let fl!: Flow;
  let litAt = new Float64Array(0);
  let boardNo = 0;
  let clock = 0;
  const turning = new Map<number, number>();
  let focus = 0;
  let showFocus = false;
  let phase: Phase = 'play';
  let phaseStart = 0;
  let started = false;
  let stopped = false;
  let paused = false;
  let destroyed = false;
  let waiting: (() => void)[] = [];

  const reduced = (): boolean => ctx.reducedMotion;
  const dur = (ms: number): number => (reduced() ? 0 : ms);

  function newBoard(): void {
    board = generate(rng, boardSize(boardNo));
    fl = flow(board);
    litAt = new Float64Array(board.tiles.length).fill(Infinity);
    for (let i = 0; i < litAt.length; i++) if (fl.reached[i]) litAt[i] = clock;
    turning.clear();
    focus = board.spring;
  }

  /** After a turn: the water moves. New tiles fill outward from where it grew. */
  function recompute(): void {
    const next = flow(board);
    let minNew = Infinity;
    for (let i = 0; i < next.reached.length; i++) {
      if (next.reached[i] && !fl.reached[i]) minNew = Math.min(minNew, next.depth[i] as number);
    }
    for (let i = 0; i < next.reached.length; i++) {
      if (!next.reached[i]) litAt[i] = Infinity;
      else if (!fl.reached[i])
        litAt[i] = clock + dur((next.depth[i] as number) - minNew) * FILL_STEP;
    }
    fl = next;
  }

  function turnTile(i: number): void {
    if (phase !== 'play' || stopped || i < 0) return;
    turn(board, i);
    if (!reduced()) turning.set(i, clock);
    recompute();
    if (isSolved(board)) {
      let end = clock;
      for (const t of litAt) if (t !== Infinity) end = Math.max(end, t);
      phase = 'hold';
      phaseStart = end;
    }
    loop?.invalidate();
  }

  const handlers = {
    tap(x: number, y: number): void {
      const i = hit(layout(surface!.width, surface!.height, board.size), board.size, x, y);
      if (i < 0) return;
      focus = i;
      showFocus = false;
      turnTile(i);
    },
    key(action: 'up' | 'down' | 'left' | 'right' | 'select'): void {
      if (phase !== 'play' || stopped) return;
      showFocus = true;
      const n = board.size;
      const r = Math.floor(focus / n);
      const c = focus % n;
      if (action === 'select') turnTile(focus);
      else {
        if (action === 'up') focus = Math.max(0, r - 1) * n + c;
        if (action === 'down') focus = Math.min(n - 1, r + 1) * n + c;
        if (action === 'left') focus = r * n + Math.max(0, c - 1);
        if (action === 'right') focus = r * n + Math.min(n - 1, c + 1);
        loop?.invalidate();
      }
    },
  };

  /** Move through the hand-over to the next board. */
  function advance(): void {
    for (let guard = 0; guard < 8; guard++) {
      const t = clock - phaseStart;
      if (phase === 'hold' && t >= (reduced() ? HOLD_REDUCED : HOLD)) {
        phase = 'ripple';
        phaseStart = clock;
        ctx.announce("Board flowing. Here's the next one.");
      } else if (phase === 'ripple' && t >= dur(RIPPLE)) {
        phase = 'out';
        phaseStart = clock;
      } else if (phase === 'out' && t >= dur(SLIDE)) {
        boardNo++;
        newBoard();
        phase = 'in';
        phaseStart = clock;
      } else if (phase === 'in' && t >= dur(SLIDE)) {
        phase = 'play';
      } else return;
    }
  }

  function busy(): boolean {
    if (phase !== 'play') return true;
    for (const started of turning.values()) if (clock - started < TURN_MS) return true;
    for (const t of litAt) if (t !== Infinity && t > clock) return true;
    return false;
  }

  function draw(): void {
    if (!surface) return;
    const t = clock - phaseStart;
    let offsetX = 0;
    if (phase === 'out') offsetX = -easeInOutSine(t / dur(SLIDE) || 1) * surface.width;
    if (phase === 'in') offsetX = (1 - easeInOutSine(t / dur(SLIDE) || 1)) * surface.width;
    drawBoard(surface.ctx, {
      board,
      w: surface.width,
      h: surface.height,
      palette: ctx.palette,
      reached: fl.reached,
      litAt,
      clock,
      turning,
      focus,
      showFocus,
      offsetX,
      ripple: phase === 'ripple' && !reduced() ? t / RIPPLE : -1,
    });
  }

  function frame(dt: number): boolean {
    clock += dt;
    advance();
    draw();
    const keep = busy();
    if (!keep) {
      for (const [i, s] of turning) if (clock - s >= TURN_MS) turning.delete(i);
      if (stopped) flush();
    }
    return keep;
  }

  function flush(): void {
    const done = waiting;
    waiting = [];
    for (const r of done) r();
  }

  return {
    mount(c) {
      if (destroyed || surface) return;
      ctx = c;
      rng = createRng(c.seed);
      surface = createSurface(c.host, 'Current: turn the tiles so water reaches every tile', () =>
        loop?.invalidate(),
      );
      newBoard();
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
