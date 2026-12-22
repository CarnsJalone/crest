import type { Game } from '../contract';
import type { GhostGesture } from '../kit/ghost';
import { createRng } from '../kit/rng';
import { createRun } from '../kit/run';
import { createShell } from '../kit/shell';
import { easeInOutSine } from '../kit/tween';
import { flow, lockedLoops, model, spills, type Flow, type Move, type State } from './logic';
import { TURN_MS, WIGGLE_MS, centre, drawBoard, hit, layout } from './render';

type Phase = 'play' | 'hold' | 'ripple' | 'out' | 'in';

const FILL_STEP = 25;
const HOLD = 250;
const RIPPLE = 400;
const SLIDE = 300;
const HOLD_REDUCED = 600;

/** Current: turn tiles so water runs from the spring to every tile; pin the ones you are sure of. */
export function createGame(): Game {
  return createShell('Current: turn the tiles so water reaches every tile', (env) => {
    const { surface } = env;
    const run = createRun(model, createRng(env.ctx.seed), env.ctx.plays === 0 ? 0 : 1);
    let fl: Flow = flow(run.state);
    let litAt = new Float64Array(0);
    const turning = new Map<number, number>();
    const wiggle = new Map<number, number>();
    let focus = 0;
    let showFocus = false;
    let phase: Phase = 'play';
    let phaseStart = 0;
    let onBoard = 0;
    let hints = 0;
    let optimal = 1;
    let boardStart = 0;

    const dur = env.dur;

    function newBoard(): void {
      const s = run.state;
      fl = flow(s);
      litAt = new Float64Array(s.tiles.length).fill(Infinity);
      for (let i = 0; i < litAt.length; i++) if (fl.reached[i]) litAt[i] = env.clock();
      turning.clear();
      wiggle.clear();
      focus = s.spring;
      onBoard = 0;
      hints = 0;
      optimal = model.solve?.(s)?.length || 1;
      boardStart = env.clock();
    }
    newBoard();

    /** After a turn: the water moves. New tiles fill outward from where it grew. */
    function recompute(): void {
      const next = flow(run.state);
      let minNew = Infinity;
      for (let i = 0; i < next.reached.length; i++) {
        if (next.reached[i] && !fl.reached[i]) minNew = Math.min(minNew, next.depth[i] as number);
      }
      for (let i = 0; i < next.reached.length; i++) {
        if (!next.reached[i]) litAt[i] = Infinity;
        else if (!fl.reached[i]) {
          litAt[i] = env.clock() + dur(((next.depth[i] as number) - minNew) * FILL_STEP);
        }
      }
      fl = next;
    }

    function act(m: Move): void {
      if (phase !== 'play') return;
      const before = run.state;
      const after = model.apply(before, m, createRng(0));
      if (after === before) {
        wiggle.set(m.i, env.clock()); // answered, even though nothing can turn
        env.invalidate();
        return;
      }
      run.apply(m);
      if (m.k === 'turn') {
        onBoard++;
        if (!env.reduced) turning.set(m.i, env.clock());
        recompute();
        if (model.status(run.state) === 'solved') {
          let end = env.clock();
          for (const t of litAt) if (t !== Infinity) end = Math.max(end, t);
          phase = 'hold';
          phaseStart = end;
        }
      } else if (!env.reduced) {
        wiggle.set(m.i, env.clock()); // a small settle when a tile is pinned or freed
      }
      env.invalidate();
    }

    const lay = () => layout(surface.width, surface.height, run.state.size);
    const turnOrWiggle = (i: number): void => {
      if (i < 0) return;
      focus = i;
      act({ k: 'turn', i });
    };
    const togglePin = (i: number): void => {
      if (i < 0) return;
      focus = i;
      act({ k: run.state.locked[i] ? 'unlock' : 'lock', i });
    };

    /** Move through the hand-over to the next board. */
    function advance(): void {
      for (let guard = 0; guard < 8; guard++) {
        const el = env.clock() - phaseStart;
        if (phase === 'hold' && el >= (env.reduced ? HOLD_REDUCED : HOLD)) {
          phase = 'ripple';
          phaseStart = env.clock();
          env.ctx.announce("Board flowing. Here's the next one.");
        } else if (phase === 'ripple' && el >= dur(RIPPLE)) {
          phase = 'out';
          phaseStart = env.clock();
        } else if (phase === 'out' && el >= dur(SLIDE)) {
          run.advance({ moves: onBoard, optimal, hints, ms: env.clock() - boardStart });
          newBoard();
          phase = 'in';
          phaseStart = env.clock();
        } else if (phase === 'in' && el >= dur(SLIDE)) {
          phase = 'play';
        } else return;
      }
    }

    function busy(): boolean {
      if (phase !== 'play') return true;
      for (const started of turning.values()) if (env.clock() - started < TURN_MS) return true;
      for (const t of litAt) if (t !== Infinity && t > env.clock()) return true;
      return false;
    }

    function draw(): void {
      const t = env.clock() - phaseStart;
      let offsetX = 0;
      if (phase === 'out') offsetX = -easeInOutSine(t / dur(SLIDE) || 1) * surface.width;
      if (phase === 'in') offsetX = (1 - easeInOutSine(t / dur(SLIDE) || 1)) * surface.width;
      const s: State = run.state;
      drawBoard(surface.ctx, {
        board: s,
        w: surface.width,
        h: surface.height,
        palette: env.ctx.palette,
        reached: fl.reached,
        litAt,
        clock: env.clock(),
        turning,
        wiggle,
        focus,
        showFocus,
        offsetX,
        ripple: phase === 'ripple' && !env.reduced ? t / RIPPLE : -1,
        spills: spills(s, fl.reached),
        loops: lockedLoops(s),
        ghost: env.ghost(),
      });
    }

    function frame(): boolean {
      advance();
      draw();
      const keep = busy();
      if (!keep) {
        const now = env.clock();
        for (const [i, s] of turning) if (now - s >= TURN_MS) turning.delete(i);
        for (const [i, s] of wiggle) if (now - s >= WIGGLE_MS) wiggle.delete(i);
      }
      return keep || wiggle.size > 0;
    }

    const plan = (): GhostGesture | null => {
      if (phase !== 'play') return null;
      const m = model.hint(run.state);
      if (!m) return null;
      if (run.tier > 0) hints++;
      const at = centre(lay(), run.state.size, m.i);
      return m.k === 'turn' ? { kind: 'tap', at } : { kind: 'press', at };
    };

    return {
      handlers: {
        tap(x, y) {
          showFocus = false;
          turnOrWiggle(hit(lay(), run.state.size, x, y));
        },
        press(x, y) {
          showFocus = false;
          togglePin(hit(lay(), run.state.size, x, y));
        },
        key(action) {
          if (phase !== 'play') return;
          showFocus = true;
          const n = run.state.size;
          const r = Math.floor(focus / n);
          const c = focus % n;
          if (action === 'select') turnOrWiggle(focus);
          else if (action === 'alt') togglePin(focus);
          else {
            if (action === 'up') focus = Math.max(0, r - 1) * n + c;
            if (action === 'down') focus = Math.min(n - 1, r + 1) * n + c;
            if (action === 'left') focus = r * n + Math.max(0, c - 1);
            if (action === 'right') focus = r * n + Math.min(n - 1, c + 1);
            env.invalidate();
          }
        },
      },
      frame,
      draw,
      busy,
      plan,
      inspect: () => ({
        tier: run.tier,
        value: model.value(run.state),
        minTargetPx: lay().cell,
        status: model.status(run.state),
        hash: model.hash(run.state),
        log: run.log,
      }),
    };
  });
}
