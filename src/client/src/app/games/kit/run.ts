import type { LogEntry } from '../contract';
import type { BoardStats, GameModel } from '../model';
import type { Rng } from './rng';

/**
 * One play-through of a game on its model, with a log of every step. The game keeps its state
 * here and changes it only through these calls, so the tests can replay the log on the bare
 * model and get the same state (the game really uses the rules it says it uses).
 */
export interface Run<S, M> {
  readonly state: S;
  readonly tier: number;
  readonly log: readonly LogEntry[];
  apply(m: M): S;
  wash(): S;
  /** The next board, one tier on from how the last one went. */
  advance(stats: BoardStats): S;
}

export function createRun<S, M>(model: GameModel<S, M>, rng: Rng, startTier: number): Run<S, M> {
  let tier = startTier;
  let state = model.generate(rng, tier);
  const log: LogEntry[] = [];
  return {
    get state() {
      return state;
    },
    get tier() {
      return tier;
    },
    log,
    apply(m) {
      log.push({ k: 'move', m });
      return (state = model.apply(state, m, rng));
    },
    wash() {
      log.push({ k: 'wash' });
      return (state = model.wash(state, rng));
    },
    advance(stats) {
      tier = model.nextTier(tier, stats);
      log.push({ k: 'next', tier });
      return (state = model.generate(rng, tier));
    },
  };
}

/** The log replayed on the bare model: the state the game should be in. */
export function replay<S, M>(
  model: GameModel<S, M>,
  seed: number,
  startTier: number,
  log: readonly LogEntry[],
  makeRng: (seed: number) => Rng,
): S {
  const rng = makeRng(seed);
  let state = model.generate(rng, startTier);
  for (const e of log) {
    if (e.k === 'move') state = model.apply(state, e.m as M, rng);
    else if (e.k === 'wash') state = model.wash(state, rng);
    else state = model.generate(rng, e.tier);
  }
  return state;
}
