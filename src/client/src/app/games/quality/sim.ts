import { createRng } from '../kit/rng';
import type { AnyModel, BoardStats } from '../model';
import { MOVE_SECONDS } from './thresholds';
import { lookahead, sample, type Bot } from './bots';

export interface SessionResult {
  /** Boards finished (puzzle games) plus how far into the current one; endless: the model's own. */
  readonly progress: number;
  readonly boards: number;
  readonly washes: number;
  readonly moves: number;
  /** The tier of each board played, in order. */
  readonly tiers: readonly number[];
  /** Moves spent on each finished board. */
  readonly boardMoves: readonly number[];
  readonly deadEnd: boolean;
  /** Legal moves at each decision. */
  readonly branching: readonly number[];
  /** Mid-session decisions measured, and how many were relevant (best beats the mean). */
  readonly decisions: number;
  readonly relevant: number;
  /** Longest run of decisions where every move was as good as any other. */
  readonly flatRun: number;
}

export interface SessionOptions {
  readonly startTier?: number;
  /**
   * Measure decision relevance and flat runs (costs a look at every move; use on one bot). The
   * number is how much better than the average move a move must be to count: a share of the
   * range `value` takes in play (`valueRange`).
   */
  readonly measure?: number;
}

/**
 * Plays a whole session on a model the way the game does: a solved board hands over to the next
 * (one tier on from how it went), a stuck board is washed and play goes on.
 */
export function session(
  model: AnyModel,
  bot: Bot,
  seed: number,
  moves: number,
  opts: SessionOptions = {},
): SessionResult {
  const rng = createRng(seed);
  let tier = opts.startTier ?? 1;
  let s = model.generate(rng, tier);
  let optimal = model.solve?.(s)?.length ?? 0;
  let onBoard = 0;
  let boards = 0;
  let washes = 0;
  let made = 0;
  let deadEnd = false;
  let decisions = 0;
  let relevant = 0;
  let flat = 0;
  let flatRun = 0;
  const tiers = [tier];
  const boardMoves: number[] = [];
  const branching: number[] = [];

  for (let step = 0; made < moves; step++) {
    if (step > moves * 20) break; // a bot that cannot move forever must not hang the suite
    const st = model.status(s);
    if (st === 'solved') {
      const stats: BoardStats = {
        moves: onBoard,
        optimal: optimal || onBoard,
        hints: 0,
        ms: onBoard * MOVE_SECONDS * 1000,
      };
      boards++;
      boardMoves.push(onBoard);
      tier = model.nextTier(tier, stats);
      s = model.generate(rng, tier);
      optimal = model.solve?.(s)?.length ?? 0;
      onBoard = 0;
      tiers.push(tier);
      continue;
    }
    if (st === 'stuck') {
      s = model.wash(s, rng);
      washes++;
      continue;
    }
    const legal = model.moves(s);
    if (!legal.length) {
      deadEnd = true;
      break;
    }
    branching.push(legal.length);
    if (opts.measure !== undefined && made >= 20 && made < 100 && made % 2 === 0) {
      const look = sample(legal, createRng(made + seed));
      const vals = look.map((m) => model.value(lookahead(model, s, m, made * 7919)));
      const top = Math.max(...vals);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const eps = opts.measure ?? 0;
      decisions++;
      if (top - avg > eps) relevant++;
      if (top - Math.min(...vals) <= eps) flat++;
      else flat = 0;
      flatRun = Math.max(flatRun, flat);
    }
    const m = bot.pick(model, s, rng, made);
    if (m === null || m === undefined) {
      deadEnd = true;
      break;
    }
    s = model.apply(s, m, rng);
    made++;
    onBoard++;
  }
  const own = model.progress(s);
  return {
    progress: model.endless ? own : boards + own,
    boards,
    washes,
    moves: made,
    tiers,
    boardMoves,
    deadEnd,
    branching,
    decisions,
    relevant,
    flatRun,
  };
}

/**
 * How far `value` ranges in ordinary play (p90 minus p10 over random sessions), so "a move that
 * matters" is measured against the game's own scale and not a number someone declared.
 */
export function valueRange(model: AnyModel, bot: Bot): number {
  const seen: number[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    const rng = createRng(seed + 500);
    let s = model.generate(rng, 1);
    for (let i = 0; i < 60; i++) {
      const st = model.status(s);
      if (st === 'solved') s = model.generate(rng, 1);
      else if (st === 'stuck') s = model.wash(s, rng);
      else {
        const m = bot.pick(model, s, rng, i);
        if (m === null || m === undefined) break;
        s = model.apply(s, m, rng);
      }
      if (i % 3 === 0) seen.push(model.value(s));
    }
  }
  seen.sort((a, b) => a - b);
  const at = (q: number): number =>
    seen[Math.min(seen.length - 1, Math.floor(q * seen.length))] ?? 0;
  return Math.max(1e-9, at(0.9) - at(0.1));
}
