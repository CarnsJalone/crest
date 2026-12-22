/**
 * What a game's rules look like to everything that is not its screen: the bots, the solvers and
 * the quality suite (`games/quality`). Every game's `logic.ts` exports one `model`. It is pure:
 * no DOM, no clock, no `Math.random` (lint enforces it for `logic.ts`). The game file must drive
 * its board through these same functions, so there is one copy of the rules.
 */
import type { Rng } from './kit/rng';

/** A difficulty step. 0 is the tutorial board; the ladder is the game's own. */
export type Tier = number;

/** 'solved': the board is done. 'stuck': nothing left to do; the game's soft wave runs. */
export type Status = 'playing' | 'solved' | 'stuck';

export interface BoardStats {
  /** Moves made on the board. */
  readonly moves: number;
  /** What a good player needs: the solver's count, or an estimate. */
  readonly optimal: number;
  /** Idle hints and "Show me" used. */
  readonly hints: number;
  /** Time on the board. */
  readonly ms: number;
}

export interface GameModel<S, M> {
  /** The highest tier the game has. */
  readonly maxTier: Tier;
  /** A new board (or, for endless games, a fresh session) at this tier. Must take under 50 ms. */
  generate(rng: Rng, tier: Tier): S;
  /** Every move the person could make now (bots pick from these). Empty only when not 'playing'. */
  moves(s: S): readonly M[];
  /** The state after a move. Pure: never changes `s`. `rng` is for in-play spawns only. */
  apply(s: S, m: M, rng: Rng): S;
  status(s: S): Status;
  /** The soft failure: what the wave leaves behind. Never a loss, never a penalty shown. */
  wash(s: S, rng: Rng): S;
  /** What a thoughtful player tries to raise, from what is on screen. Never drawn. */
  value(s: S): number;
  /**
   * Puzzle games: 0..1 of the current board. Endless games: an absolute, never-shown measure of
   * how far the session has got.
   */
  progress(s: S): number;
  /** A good next move, for the ghost hand and the idle hint; null when there is none. */
  hint(s: S): M | null;
  /** Deduction puzzles: the moves that finish the board with no guessing (null if it needs one). */
  solve?(s: S): readonly M[] | null;
  /** The tier for the next board, from how the last one went. Must move both ways. */
  nextTier(current: Tier, last: BoardStats): Tier;
  /** The mindless habit of this game: the quality suite proves it does not keep up. */
  rote(s: S, step: number): M | null;
  /** How many of the game's skills this tier uses (the first three tiers add at most one each). */
  skillsOn(tier: Tier): number;
  /** Rules that must always hold; a message when one is broken. */
  invariants(s: S): string | null;
  /** A stable fingerprint, for determinism and replay tests. */
  hash(s: S): string;
  /** Deduction puzzles: how hard the board is for a person, and the least a tier must reach. */
  grade?(s: S): number;
  minGrade?(tier: Tier): number;
  /** Endless games: boards are not separate, so tiers do not adapt by board (say why). */
  readonly endless?: boolean;
}

export type AnyModel = GameModel<unknown, unknown>;
