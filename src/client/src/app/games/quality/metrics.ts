import { createRng } from '../kit/rng';
import type { AnyModel } from '../model';
import { BOTS, type BotName } from './bots';
import { session, valueRange, type SessionResult } from './sim';
import { mannWhitneyGreater, mean, median } from './stats';
import {
  ADAPT_BOARDS,
  DEPTH_SEEDS,
  DOSE_MOVES,
  FAIRNESS_SEEDS,
  MOVE_SECONDS,
  PLANNER_SEEDS,
  RELEVANCE_EPS,
  ROBUST_MOVES,
  ROBUST_SEEDS,
  SESSION_MOVES,
  WALK_MOVES,
  WALK_SEEDS,
} from './thresholds';

export interface Metrics {
  readonly median: Record<BotName, number>;
  /** Medians as ratios (Infinity when the slower bot made no progress at all). */
  readonly gapGreedyRandom: number;
  readonly gapGreedyRote: number;
  readonly gapPlannerGreedy: number;
  readonly pGreedyRandom: number;
  readonly pGreedyRote: number;
  readonly pPlannerGreedy: number;
  readonly relevanceShare: number;
  readonly flatRun: number;
  readonly branching: number;
  /** Puzzle games: seconds a planner needs for a board at the middle tier. */
  readonly paceSeconds: number | null;
  /** Mean milliseconds to generate a board, per tier. */
  readonly generateMs: readonly number[];
  readonly unsolved: number;
  readonly fairnessTotal: number;
  readonly gradeShort: number;
  readonly tier0Moves: number | null;
  readonly firstMoveProgress: number;
  readonly stalled: number;
  readonly doseOk: boolean;
  readonly robustFailures: readonly string[];
  readonly adaptRise: number;
  readonly adaptDrop: number;
  readonly plannerTiers: readonly number[];
  readonly boardsPerSession: number;
}

const ratio = (a: number, b: number): number => (b <= 0 ? (a > 0 ? Infinity : 1) : a / b);

function runBot(model: AnyModel, bot: BotName, seeds: number, eps?: number): SessionResult[] {
  const out: SessionResult[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    out.push(session(model, BOTS[bot], seed, SESSION_MOVES, { measure: eps }));
  }
  return out;
}

const progressOf = (rs: readonly SessionResult[]): number[] => rs.map((r) => r.progress);

/** Walk the model with random moves, checking invariants; returns what went wrong. */
function robustness(model: AnyModel): string[] {
  const failures: string[] = [];
  for (let seed = 1; seed <= ROBUST_SEEDS; seed++) {
    const play = (): string => {
      const rng = createRng(seed);
      let s = model.generate(rng, 1);
      for (let i = 0; i < ROBUST_MOVES; i++) {
        const st = model.status(s);
        if (st === 'solved')
          s = model.generate(rng, model.nextTier(1, { moves: 1, optimal: 1, hints: 0, ms: 0 }));
        else if (st === 'stuck') s = model.wash(s, rng);
        else {
          const ms = model.moves(s);
          if (!ms.length) throw new Error('playing with no legal move');
          s = model.apply(s, rng.pick(ms), rng);
        }
        const bad = model.invariants(s);
        if (bad) throw new Error(`invariant: ${bad}`);
      }
      return model.hash(s);
    };
    try {
      const a = play();
      if (a !== play()) failures.push(`seed ${seed}: replay differs`);
    } catch (e) {
      failures.push(`seed ${seed}: ${(e as Error).message}`);
    }
  }
  return failures;
}

export function measure(model: AnyModel): Metrics {
  const random = runBot(model, 'random', DEPTH_SEEDS);
  const rote = runBot(model, 'rote', DEPTH_SEEDS);
  const greedy = runBot(
    model,
    'greedy',
    DEPTH_SEEDS,
    RELEVANCE_EPS * valueRange(model, BOTS.random),
  );
  const planner = runBot(model, 'planner', PLANNER_SEEDS);
  const pr = progressOf(random);
  const po = progressOf(rote);
  const pg = progressOf(greedy);
  const pp = progressOf(planner);
  const decisions = greedy.reduce((n, r) => n + r.decisions, 0);
  const relevant = greedy.reduce((n, r) => n + r.relevant, 0);
  const branches = greedy.flatMap((r) => [...r.branching]);

  // Generation time, per tier (a warm-up first, so the JIT is not what is measured).
  const generateMs: number[] = [];
  for (let tier = 0; tier <= model.maxTier; tier++) {
    const rng = createRng(99);
    model.generate(rng, tier);
    const t0 = performance.now();
    for (let n = 0; n < 20; n++) model.generate(rng, tier);
    generateMs.push((performance.now() - t0) / 20);
  }

  // Fairness: every board, every tier, solves with the model's own solver and nothing else.
  let unsolved = 0;
  let fairnessTotal = 0;
  let gradeShort = 0;
  if (model.solve) {
    for (let tier = 0; tier <= model.maxTier; tier++) {
      for (let seed = 1; seed <= FAIRNESS_SEEDS; seed++) {
        const rng = createRng(seed * 31 + tier);
        let s = model.generate(rng, tier);
        fairnessTotal++;
        if (model.grade && model.minGrade && model.grade(s) < model.minGrade(tier)) gradeShort++;
        const plan = model.solve(s);
        if (!plan) {
          unsolved++;
          continue;
        }
        for (const m of plan) s = model.apply(s, m, rng);
        if (model.status(s) !== 'solved') unsolved++;
      }
    }
  }

  // Pace: a planner's moves on a board at the middle tier.
  let paceSeconds: number | null = null;
  if (model.solve && !model.endless) {
    const mid = Math.ceil(model.maxTier / 2);
    const lens: number[] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const plan = model.solve(model.generate(createRng(seed), mid));
      if (plan) lens.push(plan.length);
    }
    paceSeconds = mean(lens) * MOVE_SECONDS;
  }

  // Onboarding: the first board.
  let tier0Moves: number | null = null;
  const shares: number[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const rng = createRng(seed);
    const s = model.generate(rng, 0);
    if (model.solve) {
      const plan = model.solve(s);
      tier0Moves = Math.max(tier0Moves ?? 0, plan ? plan.length : Infinity);
    } else {
      // Endless: how many greedy moves until the session's progress rises.
      let cur = s;
      let n = 0;
      const base = model.progress(s);
      while (n < 10 && model.progress(cur) <= base) {
        const m = BOTS.greedy.pick(model, cur, rng, n);
        if (m === null) break;
        cur = model.apply(cur, m, rng);
        n++;
      }
      tier0Moves = Math.max(tier0Moves ?? 0, model.progress(cur) > base ? n : Infinity);
    }
    const legal = model.moves(s);
    if (!legal.length) continue;
    const base = model.progress(s);
    const ok = legal.filter((m) => {
      const s1 = model.apply(s, m, createRng(seed));
      return model.status(s1) === 'solved' || model.progress(s1) > base;
    }).length;
    shares.push(ok / legal.length);
  }

  // Walks that must never stall, and a dose run that must never run dry.
  let stalled = 0;
  for (let seed = 1; seed <= WALK_SEEDS; seed++) {
    const r = session(model, BOTS.random, seed + 1000, WALK_MOVES);
    if (r.deadEnd || r.moves < WALK_MOVES) stalled++;
  }
  const dose = session(model, BOTS.planner, 7, DOSE_MOVES);
  const doseOk = !dose.deadEnd && dose.moves === DOSE_MOVES;

  // Adaptivity: synthetic stats move the tier both ways; the planner climbs in a real session.
  let adaptRise: number;
  let adaptDrop: number;
  {
    let t = 1;
    for (let i = 0; i < ADAPT_BOARDS; i++) {
      t = model.nextTier(t, { moves: 10, optimal: 10, hints: 0, ms: 15000 });
    }
    adaptRise = t - 1;
    const start = Math.min(3, model.maxTier);
    let d = start;
    for (let i = 0; i < ADAPT_BOARDS; i++) {
      d = model.nextTier(d, { moves: 90, optimal: 10, hints: 3, ms: 135000 });
    }
    adaptDrop = start - d;
  }
  const long = session(model, BOTS.planner, 11, DOSE_MOVES);

  return {
    median: {
      random: median(pr),
      rote: median(po),
      greedy: median(pg),
      planner: median(pp),
    },
    gapGreedyRandom: ratio(median(pg), median(pr)),
    gapGreedyRote: ratio(median(pg), median(po)),
    gapPlannerGreedy: ratio(median(pp), median(pg.slice(0, PLANNER_SEEDS))),
    pGreedyRandom: mannWhitneyGreater(pg, pr),
    pGreedyRote: mannWhitneyGreater(pg, po),
    pPlannerGreedy: mannWhitneyGreater(pp, pg.slice(0, PLANNER_SEEDS)),
    relevanceShare: decisions ? relevant / decisions : 0,
    flatRun: Math.max(0, ...greedy.map((r) => r.flatRun)),
    branching: mean(branches),
    paceSeconds,
    generateMs,
    unsolved,
    fairnessTotal,
    gradeShort,
    tier0Moves,
    firstMoveProgress: mean(shares),
    stalled,
    doseOk,
    robustFailures: robustness(model),
    adaptRise,
    adaptDrop,
    plannerTiers: long.tiers,
    boardsPerSession: long.boards,
  };
}
