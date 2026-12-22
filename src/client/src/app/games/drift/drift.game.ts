import type { Game } from '../contract';
import type { GhostGesture } from '../kit/ghost';
import type { KeyAction } from '../kit/input';
import { createRng } from '../kit/rng';
import { createRun } from '../kit/run';
import { createShell } from '../kit/shell';
import { clamp01 } from '../kit/tween';
import { drop, fallMs, landing, model, orientsOf, W, type Move } from './logic';
import { drawBoard, layout, type Active, type Lift } from './render';

/** A stone settles this long after it touches. */
const LOCK_MS = 400;
/** Rows ripple away over this long. */
const LIFT_MS = 300;
const WASH_MS = 500;
/** Cells per ms while sinking: the whole basin in about 150 ms. */
const SINK_RATE = 0.09;
/** Under this many px, a touch was a tap. */
const TAP_PX = 10;
/** A downward drag of this many px (and mostly down) sinks the stone. */
const SINK_PX = 40;

interface Piece {
  o: number;
  col: number;
  y: number;
  lock: number;
  /** How often a slide or turn has bought it more time: a few, not forever. */
  resets: number;
  sinking: boolean;
}

/** Drift: slide, turn and sink the stones; a full row lifts away. */
export function createGame(): Game {
  return createShell('Drift: slide and turn the stones to fill a row', (env) => {
    const { surface } = env;
    const run = createRun(model, createRng(env.ctx.seed), env.ctx.plays === 0 ? 0 : 1);
    let piece: Piece | null = null;
    let lift: { start: number; before: Uint8Array; rows: number[] } | null = null;
    let washStart: number | null = null;
    let grab: { x: number; y: number; col: number } | null = null;

    const orient = (o: number) => orientsOf(run.state.cur)[o];

    function spawn(): void {
      piece = null;
      if (model.status(run.state) === 'stuck') {
        env.ctx.announce('A wave cleared the basin.');
        if (env.reduced) {
          run.wash();
          spawn();
        } else washStart = env.clock();
        return;
      }
      // Where it can start: the turn as drawn, as near the middle as it fits.
      const all = model.moves(run.state);
      const o0 = orient(0);
      const mid = o0 ? Math.floor((W - o0.w) / 2) : 0;
      const m = all.filter((x) => x.o === 0).sort((a, b) => Math.abs(a.c - mid) - Math.abs(b.c - mid))[0] ?? all[0];
      if (!m) return;
      piece = { o: m.o, col: m.c, y: 0, lock: 0, resets: 0, sinking: false };
    }
    spawn();

    const rest = (p: Piece): number => {
      const o = orient(p.o);
      return o ? landing(run.state.grid, o, p.col) : -1;
    };

    /** Can the stone take this turn and column where it is now? (Not through the pile.) */
    function canBe(p: Piece, o: number, col: number): boolean {
      const orn = orient(o);
      if (!orn) return false;
      const r = landing(run.state.grid, orn, col);
      return r >= 0 && Math.ceil(p.y - 1e-6) <= r;
    }

    function shift(dx: number): void {
      const p = piece;
      if (!p || p.sinking) return;
      const col = p.col + dx;
      if (canBe(p, p.o, col)) {
        p.col = col;
        more(p);
      } else {
        env.invalidate(); // answered, even when it will not go
      }
    }

    function turn(): void {
      const p = piece;
      if (!p || p.sinking) return;
      const n = orientsOf(run.state.cur).length;
      const o = (p.o + 1) % n;
      for (const c of [p.col, p.col - 1, p.col - 2, p.col + 1]) {
        if (canBe(p, o, c)) {
          p.o = o;
          p.col = c;
          more(p);
          return;
        }
      }
    }

    function more(p: Piece): void {
      if (p.resets < 4) {
        p.lock = 0;
        p.resets++;
      }
    }

    function sink(): void {
      if (piece) piece.sinking = true;
    }

    function settle(): void {
      const p = piece;
      if (!p) return;
      const m: Move = { o: p.o, c: p.col };
      const r = drop(run.state.grid, run.state.cur, m);
      run.apply(m);
      piece = null;
      if (r && r.full.length && !env.reduced)
        lift = { start: env.clock(), before: r.placed, rows: r.full };
      else spawn();
    }

    function frame(dt: number): boolean {
      const t = env.clock();
      if (lift && t - lift.start >= LIFT_MS) {
        lift = null;
        spawn();
      }
      if (washStart !== null && t - washStart >= WASH_MS) {
        washStart = null;
        run.wash();
        spawn();
      }
      const p = piece;
      if (p && env.live()) {
        const r = rest(p);
        if (p.y < r) {
          p.y = Math.min(r, p.y + dt * (p.sinking ? SINK_RATE : 1 / fallMs(run.tier)));
          p.lock = 0;
        }
        if (p.y >= r) {
          p.y = r;
          p.lock += dt;
          if (p.sinking || p.lock >= LOCK_MS) settle();
        }
      }
      draw();
      return (piece !== null && env.live()) || lift !== null || washStart !== null;
    }

    function draw(): void {
      const t = env.clock();
      const view: { active: Active | null; lift: Lift | null } = {
        active: piece ? { stone: run.state.cur, o: piece.o, col: piece.col, y: piece.y } : null,
        lift: lift
          ? { before: lift.before, rows: lift.rows, t: clamp01((t - lift.start) / LIFT_MS) }
          : null,
      };
      drawBoard(surface.ctx, {
        w: surface.width,
        h: surface.height,
        palette: env.ctx.palette,
        grid: run.state.grid,
        active: view.active,
        lift: view.lift,
        wave: washStart !== null ? clamp01((t - washStart) / WASH_MS) : -1,
        next: run.state.next,
        ghost: env.ghost(),
      });
    }

    const drag = {
      start: (x: number, y: number): boolean => {
        if (!piece) return false;
        grab = { x, y, col: piece.col };
        return true;
      },
      move: (x: number, y: number): void => {
        const g = grab;
        const p = piece;
        if (!g || !p || p.sinking) return;
        const cell = layout(surface.width, surface.height).cell;
        const want = g.col + Math.round((x - g.x) / cell);
        // The stone follows the finger one column at a time, as far as it can go.
        while (p.col !== want && canBe(p, p.o, p.col + Math.sign(want - p.col))) {
          p.col += Math.sign(want - p.col);
          more(p);
        }
        void y;
        env.invalidate();
      },
      end: (x: number, y: number): void => {
        const g = grab;
        grab = null;
        if (!g) return;
        const dx = x - g.x;
        const dy = y - g.y;
        if (Math.hypot(dx, dy) < TAP_PX) turn();
        else if (dy >= SINK_PX && dy > Math.abs(dx) * 1.5) sink();
        env.invalidate();
      },
      cancel: (): void => {
        grab = null;
      },
    };

    function key(a: KeyAction): void {
      if (a === 'left') shift(-1);
      else if (a === 'right') shift(1);
      else if (a === 'down') sink();
      else if (a === 'up' || a === 'select' || a === 'rotate') turn();
      env.invalidate();
    }

    const plan = (): GhostGesture | null => {
      const p = piece;
      const m = model.hint(run.state);
      if (!p || !m) return null;
      const l = layout(surface.width, surface.height);
      const o = orient(p.o);
      const w = o?.w ?? 1;
      const h = o?.h ?? 1;
      const cx = (col: number): number => l.x + (col + w / 2) * l.cell;
      const cy = l.y + (p.y + h / 2) * l.cell;
      if (m.o !== p.o) return { kind: 'tap', at: [cx(p.col), cy] };
      if (m.c !== p.col) return { kind: 'drag', from: [cx(p.col), cy], to: [cx(m.c), cy] };
      return { kind: 'swipe', from: [cx(p.col), cy], to: [cx(p.col), cy + l.cell * 3] };
    };

    return {
      handlers: { drag, key },
      frame,
      draw,
      busy: () => lift !== null || washStart !== null,
      plan,
      inspect: () => ({
        tier: run.tier,
        value: model.value(run.state),
        // The whole board takes the touch, so the target is the board.
        minTargetPx: Math.min(surface.width, surface.height),
        status: model.status(run.state),
        hash: model.hash(run.state),
        log: run.log,
      }),
    };
  });
}
