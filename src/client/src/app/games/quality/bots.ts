import { createRng, type Rng } from '../kit/rng';
import type { AnyModel } from '../model';

/** The bots look at no more than this many moves a turn (a placement game has hundreds). */
export const SAMPLE = 64;

export type BotName = 'random' | 'rote' | 'greedy' | 'planner';

export interface Bot {
  readonly name: BotName;
  pick(model: AnyModel, s: unknown, rng: Rng, step: number): unknown | null;
}

/** Up to `SAMPLE` of the moves, in a fixed order for a given rng. */
export function sample(moves: readonly unknown[], rng: Rng): readonly unknown[] {
  if (moves.length <= SAMPLE) return moves;
  const picked = new Set<number>();
  while (picked.size < SAMPLE) picked.add(rng.int(moves.length));
  return [...picked].sort((a, b) => a - b).map((i) => moves[i]);
}

/**
 * The state after a move, with a throwaway rng so looking ahead never disturbs the game's own.
 * Every move of one decision shares the same `tag`: the same luck for each, so what differs
 * between them is the move (common random numbers), not the spawn.
 */
export function lookahead(model: AnyModel, s: unknown, m: unknown, tag: number): unknown {
  return model.apply(s, m, createRng(tag >>> 0));
}

/** Best of `moves` by `value` after one step; ties broken by the rng. */
function topBy(
  model: AnyModel,
  s: unknown,
  moves: readonly unknown[],
  rng: Rng,
  step: number,
): { move: unknown; value: number }[] {
  const scored = moves.map((m) => ({
    move: m,
    value: model.value(lookahead(model, s, m, step * 7919)) + rng.next() * 1e-6,
  }));
  return scored.sort((a, b) => b.value - a.value);
}

export const random: Bot = {
  name: 'random',
  pick: (model, s, rng) => {
    const ms = model.moves(s);
    return ms.length ? rng.pick(ms) : null;
  },
};

export const rote: Bot = {
  name: 'rote',
  pick: (model, s, _rng, step) => model.rote(s, step),
};

export const greedy: Bot = {
  name: 'greedy',
  pick: (model, s, rng, step) => {
    const ms = model.moves(s);
    if (!ms.length) return null;
    return topBy(model, s, sample(ms, rng), rng, step)[0]?.move ?? null;
  },
};

/**
 * The deepest player: a deduction game's own solver when it has one; otherwise two moves of
 * lookahead (the six best first moves, then the best of a sample of replies).
 */
export const planner: Bot = {
  name: 'planner',
  pick: (model, s, rng, step) => {
    if (model.solve) {
      const plan = model.solve(s);
      if (plan?.length) return plan[0];
    }
    const ms = model.moves(s);
    if (!ms.length) return null;
    const firsts = topBy(model, s, sample(ms, rng), rng, step).slice(0, 6);
    let pick: unknown = firsts[0]?.move ?? null;
    let top = -Infinity;
    for (const f of firsts) {
      const s1 = lookahead(model, s, f.move, step * 104729);
      if (model.status(s1) !== 'playing') {
        const v = model.value(s1) + (model.status(s1) === 'solved' ? 1e6 : 0);
        if (v > top) {
          top = v;
          pick = f.move;
        }
        continue;
      }
      const seconds = sample(model.moves(s1), createRng(step * 31));
      let v = -Infinity;
      for (const m2 of seconds) {
        v = Math.max(v, model.value(lookahead(model, s1, m2, step * 1299709)));
      }
      if (v > top) {
        top = v;
        pick = f.move;
      }
    }
    return pick;
  },
};

export const BOTS: Record<BotName, Bot> = { random, rote, greedy, planner };
