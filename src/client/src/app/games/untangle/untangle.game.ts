import type { Game } from '../contract';
import type { GhostGesture } from '../kit/ghost';
import type { KeyAction } from '../kit/input';
import { createRng } from '../kit/rng';
import { createRun } from '../kit/run';
import { createShell } from '../kit/shell';
import { clamp01 } from '../kit/tween';
import { model, type Pt } from './logic';
import {
  board,
  drawBoard,
  floatAt,
  fromScreen,
  HIT_R,
  neighbour,
  toScreen,
  type Board,
} from './render';

const SETTLE_MS = 400;
const ARRIVE_MS = 300;
/** A key moves a held float by this much of the board. */
const KEY_STEP = 1 / 16;

const DIR: Partial<Record<KeyAction, readonly [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** Untangle: drag the floats until no rope crosses another. */
export function createGame(): Game {
  return createShell('Untangle: drag the floats until no ropes cross', (env) => {
    const { surface } = env;
    const run = createRun(model, createRng(env.ctx.seed), env.ctx.plays === 0 ? 0 : 1);
    let hold: { v: number; x: number; y: number; dx: number; dy: number } | null = null;
    let focus = 0;
    let keyUsed = false;
    let phase: 'play' | 'settle' | 'arrive' = 'play';
    let phaseAt = 0;
    let moves = 0;
    let hints = 0;
    let optimal = 1;

    const geo = (): Board => board(surface.width, surface.height);

    function begin(): void {
      moves = 0;
      hints = 0;
      optimal = Math.max(1, model.solve?.(run.state)?.length ?? run.state.pts.length);
      focus = model.hint(run.state)?.v ?? 0;
    }
    begin();

    const shown = (): readonly Pt[] =>
      hold
        ? run.state.pts.map((p, i) => (i === hold?.v ? ([hold.x, hold.y] as Pt) : p))
        : run.state.pts;

    function drop(): void {
      const h = hold;
      hold = null;
      if (!h) return;
      const at = run.state.pts[h.v] as Pt;
      if (Math.hypot(h.x - at[0], h.y - at[1]) * geo().size < 2) {
        env.invalidate();
        return;
      }
      run.apply({ v: h.v, x: h.x, y: h.y });
      moves++;
      if (model.status(run.state) === 'solved') {
        env.ctx.announce('The net is free.');
        phase = 'settle';
        phaseAt = env.clock();
        if (env.reduced) next();
      }
      env.invalidate();
    }

    function next(): void {
      run.advance({ moves, optimal, hints, ms: 0 });
      begin();
      phase = 'arrive';
      phaseAt = env.clock();
      keyUsed = false;
    }

    const clampUnit = (n: number): number => Math.min(0.97, Math.max(0.03, n));

    const drag = {
      start: (x: number, y: number): boolean => {
        if (phase !== 'play') return false;
        const b = geo();
        const v = floatAt(b, run.state.pts, x, y);
        if (v === null) return false;
        const [px, py] = toScreen(b, run.state.pts[v] as Pt);
        const o = fromScreen(b, px, py);
        const at = fromScreen(b, x, y);
        hold = { v, x: o[0], y: o[1], dx: o[0] - at[0], dy: o[1] - at[1] };
        focus = v;
        env.invalidate();
        return true;
      },
      move: (x: number, y: number): void => {
        if (!hold) return;
        const at = fromScreen(geo(), x, y);
        hold.x = clampUnit(at[0] + hold.dx);
        hold.y = clampUnit(at[1] + hold.dy);
        env.invalidate();
      },
      end: (x: number, y: number): void => {
        drag.move(x, y);
        drop();
      },
      cancel: (): void => {
        hold = null;
        env.invalidate();
      },
    };

    function key(a: KeyAction): void {
      if (phase !== 'play') return;
      const d = DIR[a];
      if (d) {
        keyUsed = true;
        if (hold) {
          hold.x = clampUnit(hold.x + d[0] * KEY_STEP);
          hold.y = clampUnit(hold.y + d[1] * KEY_STEP);
        } else {
          focus = neighbour(geo(), run.state.pts, focus, d[0], d[1]);
        }
      } else if (a === 'select') {
        keyUsed = true;
        if (hold) drop();
        else {
          const p = run.state.pts[focus] as Pt;
          hold = { v: focus, x: p[0], y: p[1], dx: 0, dy: 0 };
        }
      } else if (a === 'alt' && hold) {
        hold = null; // let go of the float without moving it
      }
      env.invalidate();
    }

    function draw(): void {
      const t = env.clock();
      drawBoard(surface.ctx, {
        w: surface.width,
        h: surface.height,
        palette: env.ctx.palette,
        pts: shown(),
        edges: run.state.edges,
        held: hold?.v ?? null,
        focus: keyUsed ? focus : null,
        settle: phase === 'settle' ? clamp01((t - phaseAt) / SETTLE_MS) : -1,
        arrive: phase === 'arrive' ? clamp01((t - phaseAt) / ARRIVE_MS) : 1,
        ghost: env.ghost(),
      });
    }

    function frame(): boolean {
      const t = env.clock();
      if (phase === 'settle' && t - phaseAt >= SETTLE_MS) next();
      else if (phase === 'arrive' && t - phaseAt >= ARRIVE_MS) phase = 'play';
      draw();
      return phase !== 'play';
    }

    const plan = (): GhostGesture | null => {
      const m = model.hint(run.state);
      if (!m) return null;
      if (run.tier > 0) hints++;
      const b = geo();
      return {
        kind: 'drag',
        from: toScreen(b, run.state.pts[m.v] as Pt),
        to: toScreen(b, [m.x, m.y]),
      };
    };

    return {
      handlers: { drag, key },
      frame,
      draw,
      busy: () => phase !== 'play',
      plan,
      inspect: () => ({
        tier: run.tier,
        value: model.value(run.state),
        minTargetPx: HIT_R * 2,
        status: model.status(run.state),
        hash: model.hash(run.state),
        log: run.log,
      }),
    };
  });
}
