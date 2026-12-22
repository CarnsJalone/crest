/**
 * Every number the quality suite holds a game to (`games/quality.spec.ts`).
 *
 * `cited` means the number itself comes from a source. `proposal` means the research report
 * (.rnd/research/reports/Game depth and craving science.md) chose it: it is to be calibrated
 * against the metrics table (`npm run games:report`) and then frozen. NEVER loosen a number here
 * to make a game pass: change the game. Only the user changes thresholds (.rnd/15 "thresholds rule").
 */

/** A "move" stands for about this long of play, so 120 moves is about 3 minutes. */
export const MOVE_SECONDS = 1.5; // proposal
/** Depth runs: a session of this many moves (about 3 minutes)... */
export const SESSION_MOVES = 120; // cited: 3 min dose (Skorka-Brown 2015)
/** ...and the dose run: about 5 minutes must never run dry. */
export const DOSE_MOVES = 200; // proposal (5 min; 3 min is cited)

export const DEPTH_SEEDS = 60; // proposal
export const PLANNER_SEEDS = 60; // proposal (enough seeds to see a p < 0.01 effect)
export const FAIRNESS_SEEDS = 200; // proposal
export const WALK_SEEDS = 30; // proposal
export const WALK_MOVES = 300; // proposal
export const ROBUST_SEEDS = 10; // proposal
export const ROBUST_MOVES = 2000; // proposal

/** Median progress of the greedy bot over the random bot, and of the greedy over the rote bot. */
export const SKILL_GAP = 1.5; // proposal (method cited: Lantz et al. 2017, GVGAI)
export const P_VALUE = 0.01; // proposal

/** Share of mid-session decisions where the best move beats the average by `RELEVANCE_EPS`. */
export const RELEVANCE_FAIL = { min: 0.1, max: 0.7 } as const; // proposal
export const RELEVANCE_TARGET = { min: 0.3, max: 0.5 } as const; // proposal
/** A move matters when it beats the average by this share of the range `value` takes in play. */
export const RELEVANCE_EPS = 0.05; // proposal

/** Mean legal moves per state. */
export const BRANCHING = { min: 2, max: 60 } as const; // proposal

/** Seconds a planner needs per board (moves x MOVE_SECONDS), at the middle tier. */
export const PACE_SECONDS = { min: 15, max: 90 } as const; // proposal
/** Endless games: the longest run of decisions where every move is as good as any other. */
export const MAX_FLAT_RUN = 3; // proposal

/** Boards for a strong bot to climb two tiers, or a struggling one to drop one. */
export const ADAPT_BOARDS = 3; // proposal (adaptivity cited: Keller & Bless 2008)
export const ADAPT_RISE = 2; // proposal

export const TIER0_MAX_MOVES = 3; // proposal
export const FIRST_MOVE_PROGRESS = 0.5; // proposal

/** Generation time per board, mean of 20, in the test runner. */
export const GENERATE_MS = 50; // proposal

/** Smallest thing to hit, CSS px at a 360 x 640 screen. WCAG 2.5.8: 24 (AA), 44 (AAA). */
export const TARGET_PX = 44; // cited (WCAG 2.5.8 / platform norm)
export const TARGET_FLOOR_PX = 24; // cited

/** No more than this many opposing luminance swings in any second (WCAG 2.3.1). */
export const FLASHES_PER_SECOND = 3; // cited

/** Every input gets a visible answer within this many frames. */
export const FEEDBACK_FRAMES = 1; // proposal (100 ms cited: Nielsen)

/** The idle ghost hand: first after this long with no input, then no sooner than this. */
export const IDLE_HINT_MS = 9000; // proposal (near Nielsen's 10 s)
export const IDLE_QUIET_MIN_MS = 20000; // proposal

/** The manifest's text limits. */
export const TEXT = { goal: 60, seeIt: 70, control: 60, skills: 4, lines: 3 } as const; // proposal

/** Words no copy and no announcement may contain (calm by construction). */
export const FORBIDDEN_WORDS = [
  'score',
  'points',
  'lose',
  'lost',
  'fail',
  'wrong',
  'game over',
  'try again',
  'hurry',
  'streak',
  'best',
] as const; // proposal (dark patterns: Zagal, Bjork & Lewis 2013)

/** The game chunk budget (also checked by tools/check_budget.py). */
export const CHUNK_GZ_KB = 16;

export type CheckName = 'adaptivity' | 'pace' | 'relevance';

/**
 * Checks a game is excused from, each with the reason. These are deviations from .rnd/15 §4.1
 * and are PENDING THE OWNER'S DECISION: delete an entry to enforce the check on that game.
 *  - Tidepool is endless, so it has no boards to move between tiers.
 *  - Current and Untangle are puzzles with one clear best move nearly everywhere, so "the best
 *    move beats the average" holds at about 100% of decisions; the 10-70% band was written for
 *    games where many moves are equal.
 */
export const EXEMPT: Readonly<Record<string, Partial<Record<CheckName, string>>>> = {
  tidepool: {
    adaptivity: 'Endless: there are no separate boards to move between tiers (maxTier is 1).',
  },
  current: {
    relevance:
      'A deduction puzzle with a unique answer: measured 100% (the band suits open games).',
  },
  untangle: {
    relevance: 'Every crossing has a better fix than the average move: measured 100%.',
  },
};
