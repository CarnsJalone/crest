import type { Game } from '../contract';
import type { GhostGesture } from '../kit/ghost';
import type { KeyAction } from '../kit/input';
import { createRng } from '../kit/rng';
import { createRun } from '../kit/run';
import { createShell } from '../kit/shell';
import { clamp01 } from '../kit/tween';
import { canPlace, cellsOfStone, FLIP_TIER, model, sizeOf, type Move, type Stone } from './logic';
import { drawBoard, layout, shelfRect, stoneAt, type Carry } from './render';

const FILL_MS = 600;
const ARRIVE_MS = 300;
const WIGGLE_MS = 300;

/** Cove: set every stone into the rock pool so it is filled exactly. */
export function createGame(): Game {
  return createShell('Cove: fit every stone into the rock pool', (env) => {
    const { surface } = env;
    const run = createRun(model, createRng(env.ctx.seed), env.ctx.plays === 0 ? 0 : 1);
    let carry: (Carry & { fromPlaced: boolean; dx: number; dy: number; at: number }) | null = null;
    let wiggle: { i: number; start: number } | null = null;
    let phase: 'play' | 'fill' | 'arrive' = 'play';
    let phaseAt = 0;
    let focus: number | null = null;
    let held: { i: number; x: number; y: number } | null = null;
    let keyUsed = false;
    let moves = 0;
    let hints = 0;
    let optimal = 1;
    const order: number[] = [];

    const geo = () => layout(surface.width, surface.height, run.state);
    const open = (): number[] => run.state.stones.flatMap((st, i) => (st.at < 0 ? [i] : []));

    function begin(): void {
      moves = 0;
      hints = 0;
      order.length = 0;
      optimal = Math.max(1, model.solve?.(run.state)?.length ?? 1);
      focus = open()[0] ?? null;
      held = null;
    }
    begin();

    function make(m: Move): void {
      const before = run.state;
      run.apply(m);
      if (run.state === before) {
        wiggle = { i: m.i, start: env.clock() };
        return;
      }
      moves++;
      if (m.k === 'place') {
        if (order.includes(m.i)) order.splice(order.indexOf(m.i), 1);
        order.push(m.i);
      }
      if (m.k === 'remove' && order.includes(m.i)) order.splice(order.indexOf(m.i), 1);
      if (model.status(run.state) === 'solved') {
        env.ctx.announce('The pool is full.');
        phase = 'fill';
        phaseAt = env.clock();
        if (env.reduced) next();
      } else if (model.status(run.state) === 'stuck' && model.moves(run.state).length === 0) {
        // Nothing fits anywhere. (A pool that cannot be finished but still takes stones is left to
        // the person: the hint suggests taking one back.)
        env.ctx.announce('The tide took the stones back to the shore.');
        run.wash();
        order.length = 0;
      }
    }

    function next(): void {
      run.advance({ moves, optimal, hints, ms: 0 });
      begin();
      phase = 'arrive';
      phaseAt = env.clock();
      keyUsed = false;
    }

    /** The nearest anchor, within a cell, where the carried stone fits. */
    function snap(i: number, tx: number, ty: number): { x: number; y: number } | null {
      const l = geo();
      const gx = (tx - l.px) / l.cell;
      const gy = (ty - l.py) / l.cell;
      let pick: { x: number; y: number } | null = null;
      let top = 1.45;
      for (let y = Math.floor(gy) - 1; y <= Math.ceil(gy) + 1; y++) {
        for (let x = Math.floor(gx) - 1; x <= Math.ceil(gx) + 1; x++) {
          const d = Math.hypot(x - gx, y - gy);
          if (d < top && canPlace(run.state, i, x, y)) {
            top = d;
            pick = { x, y };
          }
        }
      }
      return pick;
    }

    const drag = {
      start: (x: number, y: number): boolean => {
        if (phase !== 'play') return false;
        const hit = stoneAt(geo(), run.state, x, y);
        if (!hit) return false;
        const l = geo();
        const st = run.state.stones[hit.i] as Stone;
        const size = sizeOf(cellsOfStone(st));
        let tx: number;
        let ty: number;
        if (hit.placed) {
          tx = l.px + (st.at % run.state.w) * l.cell;
          ty = l.py + Math.floor(st.at / run.state.w) * l.cell;
        } else {
          // Lifted off the shore: it grows to pool size, centred under the finger.
          tx = x - (size.w * l.cell) / 2;
          ty = y - (size.h * l.cell) / 2;
        }
        carry = {
          i: hit.i,
          x: tx,
          y: ty,
          fromPlaced: hit.placed,
          dx: tx - x,
          dy: ty - y,
          at: st.at,
        };
        focus = hit.i;
        env.invalidate();
        return true;
      },
      move: (x: number, y: number): void => {
        if (!carry) return;
        carry = { ...carry, x: x + carry.dx, y: y + carry.dy };
        env.invalidate();
      },
      end: (x: number, y: number): void => {
        const c = carry;
        carry = null;
        if (!c) return;
        const spot = snap(c.i, x + c.dx, y + c.dy);
        const l = geo();
        const over =
          x >= l.px - l.cell * 0.5 &&
          x <= l.px + run.state.w * l.cell + l.cell * 0.5 &&
          y >= l.py - l.cell * 0.5 &&
          y <= l.py + run.state.h * l.cell + l.cell * 0.5;
        if (spot) make({ k: 'place', i: c.i, x: spot.x, y: spot.y });
        else if (c.fromPlaced && !over) make({ k: 'remove', i: c.i });
        else if (c.fromPlaced) {
          wiggle = { i: c.i, start: env.clock() }; // it would not go there; it stays where it was
        }
        env.invalidate();
      },
      cancel: (): void => {
        carry = null;
        env.invalidate();
      },
    };

    /** A tap turns a stone on the shore. */
    function tap(x: number, y: number): void {
      if (phase !== 'play') return;
      const hit = stoneAt(geo(), run.state, x, y);
      if (!hit) return;
      if (hit.placed) wiggle = { i: hit.i, start: env.clock() };
      else make({ k: 'turn', i: hit.i });
      env.invalidate();
    }

    /** A long press flips it (the flip is part of the game from tier 3). */
    function press(x: number, y: number): void {
      if (phase !== 'play') return;
      const hit = stoneAt(geo(), run.state, x, y);
      if (!hit) return;
      if (hit.placed || run.state.tier < FLIP_TIER) wiggle = { i: hit.i, start: env.clock() };
      else make({ k: 'flip', i: hit.i });
      env.invalidate();
    }

    function firstFit(i: number): { x: number; y: number } {
      const s = run.state;
      for (let y = 0; y < s.h; y++)
        for (let x = 0; x < s.w; x++) if (canPlace(s, i, x, y)) return { x, y };
      return { x: 0, y: 0 };
    }

    function key(a: KeyAction): void {
      if (phase !== 'play') return;
      keyUsed = true;
      const list = open();
      if (a === 'alt') {
        const last = order[order.length - 1];
        if (last !== undefined && !held) make({ k: 'remove', i: last });
      } else if (a === 'rotate' || a === 'flip') {
        const i = held?.i ?? focus;
        if (i === null) return;
        if (a === 'flip' && run.state.tier < FLIP_TIER) wiggle = { i, start: env.clock() };
        else make({ k: a === 'rotate' ? 'turn' : 'flip', i });
      } else if (a === 'select') {
        if (held) {
          const h = held;
          if (canPlace(run.state, h.i, h.x, h.y)) {
            held = null;
            make({ k: 'place', i: h.i, x: h.x, y: h.y });
            focus = open()[0] ?? null;
          } else wiggle = { i: h.i, start: env.clock() };
        } else if (focus !== null && list.includes(focus)) {
          held = { i: focus, ...firstFit(focus) };
        }
      } else if (held) {
        const d = (
          { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as Record<
            string,
            readonly [number, number]
          >
        )[a] as readonly [number, number];
        held = {
          ...held,
          x: Math.max(0, Math.min(run.state.w - 1, held.x + d[0])),
          y: Math.max(0, Math.min(run.state.h - 1, held.y + d[1])),
        };
      } else if ((a === 'left' || a === 'right') && list.length) {
        const at = focus === null ? -1 : list.indexOf(focus);
        focus = list[(at + (a === 'right' ? 1 : -1) + list.length) % list.length] as number;
      }
      env.invalidate();
    }

    function draw(): void {
      const t = env.clock();
      drawBoard(surface.ctx, {
        w: surface.width,
        h: surface.height,
        palette: env.ctx.palette,
        state: run.state,
        carry,
        cursor: held ? { ...held, ok: canPlace(run.state, held.i, held.x, held.y) } : null,
        focus: keyUsed ? focus : null,
        wiggle: wiggle ? { i: wiggle.i, t: clamp01((t - wiggle.start) / WIGGLE_MS) } : null,
        fill: phase === 'fill' ? clamp01((t - phaseAt) / FILL_MS) : -1,
        arrive: phase === 'arrive' ? clamp01((t - phaseAt) / ARRIVE_MS) : 1,
        ghost: env.ghost(),
      });
    }

    function frame(): boolean {
      const t = env.clock();
      if (phase === 'fill' && t - phaseAt >= FILL_MS) next();
      else if (phase === 'arrive' && t - phaseAt >= ARRIVE_MS) phase = 'play';
      if (wiggle && t - wiggle.start >= WIGGLE_MS) wiggle = null;
      draw();
      return phase !== 'play' || wiggle !== null;
    }

    const plan = (): GhostGesture | null => {
      const m = model.hint(run.state);
      if (!m) return null;
      if (run.state.tier > 0) hints++;
      const l = geo();
      const s = run.state;
      const st = s.stones[m.i] as Stone;
      const r = shelfRect(l, st, m.i);
      const mid: readonly [number, number] = [r.x + r.w / 2, r.y + r.h / 2];
      if (m.k === 'turn') return { kind: 'tap', at: mid };
      if (m.k === 'flip') return { kind: 'press', at: mid };
      if (m.k === 'remove') {
        const bx = l.px + (st.at % s.w) * l.cell;
        const by = l.py + Math.floor(st.at / s.w) * l.cell;
        const size = sizeOf(cellsOfStone(st));
        return {
          kind: 'drag',
          from: [bx + (size.w * l.cell) / 2, by + (size.h * l.cell) / 2],
          to: [surface.width / 2, surface.height - 16],
        };
      }
      const size = sizeOf(cellsOfStone(st));
      return {
        kind: 'drag',
        from: mid,
        to: [l.px + (m.x + size.w / 2) * l.cell, l.py + (m.y + size.h / 2) * l.cell],
      };
    };

    return {
      handlers: { drag, tap, press, key },
      frame,
      draw,
      busy: () => phase !== 'play' || wiggle !== null,
      plan,
      inspect: () => ({
        tier: run.tier,
        value: model.value(run.state),
        minTargetPx: geo().cell,
        status: model.status(run.state),
        hash: model.hash(run.state),
        log: run.log,
      }),
    };
  });
}
