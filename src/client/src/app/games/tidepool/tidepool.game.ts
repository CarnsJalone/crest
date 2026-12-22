import type { Game } from '../contract';
import type { GhostGesture } from '../kit/ghost';
import type { Direction } from '../kit/input';
import { createRng } from '../kit/rng';
import { createRun } from '../kit/run';
import { createShell } from '../kit/shell';
import { clamp01, easeOutCubic, lerp } from '../kit/tween';
import { model, slide, type Dir, type SlideResult, type State } from './logic';
import { drawBoard, layout, type Ring, type Sprite } from './render';

const SLIDE_MS = 90;
const POP_MS = 120;
const WASH_MS = 500;
const NUDGE_MS = 120;
const SHELF_POP_MS = 320;

interface MoveAnim {
  readonly start: number;
  readonly slid: SlideResult;
  readonly dir: Dir;
  readonly before: State;
  readonly after: State;
  readonly spawned: { at: number; tier: number } | null;
}

interface WashAnim {
  readonly start: number;
  readonly before: State;
  readonly cleared: ReadonlySet<number>;
}

const VEC: Record<Dir, readonly [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** Tidepool: swipe to slide the shells one step; two alike become one bigger. */
export function createGame(): Game {
  return createShell('Tidepool: slide the shells; two alike become one bigger', (env) => {
    const { surface } = env;
    const run = createRun(model, createRng(env.ctx.seed), env.ctx.plays === 0 ? 0 : 1);
    const size = run.state.size;
    let moving: MoveAnim | null = null;
    let washing: WashAnim | null = null;
    let queued: Dir | null = null;
    let nudge: { start: number; dir: Dir } | null = null;
    const pops = new Map<number, number>();

    const cx = (i: number): number => (i % size) + 0.5;
    const cy = (i: number): number => Math.floor(i / size) + 0.5;
    const busy = (): boolean => moving !== null || washing !== null;

    function afterSettled(): void {
      if (model.status(run.state) === 'stuck') startWash();
      else if (queued) {
        const d = queued;
        queued = null;
        doMove(d);
      }
    }

    function startWash(): void {
      const before = run.state;
      const after = run.wash();
      env.ctx.announce('A wave cleared the small shells.');
      const cleared = new Set<number>();
      for (const [i, v] of before.cells.entries()) if (v !== after.cells[i]) cleared.add(i);
      if (env.reduced) {
        afterSettled();
        return;
      }
      washing = { start: env.clock(), before, cleared };
    }

    function popFresh(before: State, after: State): void {
      for (let t = 1; t <= 8; t++) {
        if (after.found & (1 << t) && !(before.found & (1 << t))) pops.set(t, env.clock());
      }
    }

    function doMove(dir: Dir): void {
      const before = run.state;
      const slid = slide(before.cells, before.size, dir);
      if (!slid.moved) {
        nudge = { start: env.clock(), dir }; // answered, even though nothing moved
        env.invalidate();
        return;
      }
      const after = run.apply(dir);
      let spawned: MoveAnim['spawned'] = null;
      for (const [i, v] of after.cells.entries()) {
        if (v !== slid.cells[i]) spawned = { at: i, tier: v };
      }
      if (!env.reduced) popFresh(before, after);
      if (env.reduced) {
        afterSettled();
        env.invalidate();
        return;
      }
      moving = { start: env.clock(), slid, dir, before, after, spawned };
      env.invalidate();
    }

    function swipe(dir: Direction): void {
      if (busy()) {
        queued ??= dir; // buffer one; drop the rest
        return;
      }
      doMove(dir);
    }

    function sprites(): { list: Sprite[]; rings: Ring[]; wave: number } {
      const list: Sprite[] = [];
      const rings: Ring[] = [];
      if (moving) {
        const t = env.clock() - moving.start;
        const e = easeOutCubic(t / SLIDE_MS);
        for (const s of moving.slid.slides) {
          if (s.merged && t >= SLIDE_MS) continue;
          list.push({
            x: lerp(cx(s.from), cx(s.to), e),
            y: lerp(cy(s.from), cy(s.to), e),
            tier: s.tier,
            scale: 1,
            alpha: 1,
          });
        }
        if (t >= SLIDE_MS) {
          const p = clamp01((t - SLIDE_MS) / POP_MS);
          for (const m of moving.slid.merges) {
            list.push({
              x: cx(m.at),
              y: cy(m.at),
              tier: m.tier,
              scale: 1 + 0.18 * Math.sin(Math.PI * p),
              alpha: 1,
            });
          }
          for (const f of moving.slid.floats) rings.push({ x: cx(f), y: cy(f), t: p });
          if (moving.spawned) {
            // It glides in from just past the edge it entered at.
            const sp = moving.spawned;
            const [vx, vy] = VEC[moving.dir];
            const slideIn = 1 - easeOutCubic(p);
            list.push({
              x: cx(sp.at) - vx * slideIn,
              y: cy(sp.at) - vy * slideIn,
              tier: sp.tier,
              scale: 1,
              alpha: p,
            });
          }
        }
        return { list, rings, wave: -1 };
      }
      if (washing) {
        const p = clamp01((env.clock() - washing.start) / WASH_MS);
        for (const [i, tier] of washing.before.cells.entries()) {
          if (!tier || tier > 8) continue;
          // The wave rises from the bottom: low rows go first.
          const rowT = ((size - 1 - Math.floor(i / size)) / size) * 0.7;
          const alpha = washing.cleared.has(i) ? 1 - clamp01((p - rowT) / 0.3) : 1;
          list.push({ x: cx(i), y: cy(i), tier, scale: 1, alpha });
        }
        return { list, rings, wave: p };
      }
      for (const [i, tier] of run.state.cells.entries()) {
        if (tier && tier <= 8) list.push({ x: cx(i), y: cy(i), tier, scale: 1, alpha: 1 });
      }
      return { list, rings, wave: -1 };
    }

    function draw(): void {
      const t = env.clock();
      const s = sprites();
      const shown = moving && t - moving.start < SLIDE_MS ? moving.before : run.state;
      let nx = 0;
      let ny = 0;
      if (nudge) {
        const p = clamp01((t - nudge.start) / NUDGE_MS);
        const amp = env.reduced ? 0 : Math.sin(Math.PI * p) * 4;
        nx = VEC[nudge.dir][0] * amp;
        ny = VEC[nudge.dir][1] * amp;
      }
      const popT = new Map<number, number>();
      for (const [tier, start] of pops) popT.set(tier, clamp01((t - start) / SHELF_POP_MS));
      drawBoard(surface.ctx, {
        w: surface.width,
        h: surface.height,
        palette: env.ctx.palette,
        size,
        cells: run.state.cells,
        sprites: s.list,
        rings: s.rings,
        wave: s.wave,
        next: shown.next,
        found: run.state.found,
        pops: popT,
        nudge: { x: nx, y: ny },
        ghost: env.ghost(),
      });
    }

    function frame(): boolean {
      const t = env.clock();
      if (moving && t - moving.start >= SLIDE_MS + POP_MS) {
        moving = null;
        afterSettled();
      }
      if (washing && t - washing.start >= WASH_MS) {
        washing = null;
        afterSettled();
      }
      if (nudge && t - nudge.start >= NUDGE_MS) nudge = null;
      for (const [tier, start] of pops) if (t - start >= SHELF_POP_MS) pops.delete(tier);
      draw();
      return busy() || nudge !== null || pops.size > 0;
    }

    const plan = (): GhostGesture | null => {
      const d = model.hint(run.state);
      if (!d) return null;
      const l = layout(surface.width, surface.height, size);
      const mid: readonly [number, number] = [l.x + (l.cell * size) / 2, l.y + (l.cell * size) / 2];
      const [vx, vy] = VEC[d];
      const reach = l.cell * 1.4;
      return {
        kind: 'swipe',
        from: [mid[0] - vx * reach * 0.5, mid[1] - vy * reach * 0.5],
        to: [mid[0] + vx * reach * 0.5, mid[1] + vy * reach * 0.5],
      };
    };

    return {
      handlers: {
        swipe,
        key: (a) => {
          if (a === 'up' || a === 'down' || a === 'left' || a === 'right') swipe(a);
        },
      },
      frame,
      draw,
      busy,
      plan,
      inspect: () => ({
        tier: run.tier,
        value: model.value(run.state),
        minTargetPx: layout(surface.width, surface.height, size).cell,
        status: model.status(run.state),
        hash: model.hash(run.state),
        log: run.log,
      }),
    };
  });
}
