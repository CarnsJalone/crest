/**
 * The quality standard (.rnd/15 §4): every registered game is held to it the moment it is added to
 * GAMES. A game that is boring, mindless, unfair, unreadable or not calm fails here. Numbers live
 * in quality/thresholds.ts; this file only applies them. Never loosen one to make a game pass.
 */
import type { GameId } from '../core/api/models';
import type { AnyModel } from './model';
import { GAMES } from './registry';
import { oldTidepool } from './quality/fixtures/old-tidepool';
import { measure, type Metrics } from './quality/metrics';
import { mannWhitneyGreater, median } from './quality/stats';
import {
  ADAPT_RISE,
  BRANCHING,
  DOSE_MOVES,
  EXEMPT,
  FORBIDDEN_WORDS,
  GENERATE_MS,
  FIRST_MOVE_PROGRESS,
  MAX_FLAT_RUN,
  P_VALUE,
  PACE_SECONDS,
  RELEVANCE_FAIL,
  SKILL_GAP,
  TEXT,
  TIER0_MAX_MOVES,
  type CheckName,
} from './quality/thresholds';

const IDS = Object.keys(GAMES) as GameId[];

describe.each(IDS)('quality: %s', (id) => {
  let model: AnyModel;
  let m: Metrics;
  const exempt = (c: CheckName): boolean => EXEMPT[id]?.[c] !== undefined;

  beforeAll(async () => {
    model = await GAMES[id].model();
    m = measure(model);
  }, 240_000);

  describe('depth: the choices matter', () => {
    it('a thoughtful player beats a random one', () => {
      expect(m.gapGreedyRandom).toBeGreaterThanOrEqual(SKILL_GAP);
      expect(m.pGreedyRandom).toBeLessThan(P_VALUE);
    });
    it('a rote habit does not keep up with a thoughtful player (no mindless strategy)', () => {
      expect(m.gapGreedyRote).toBeGreaterThanOrEqual(SKILL_GAP);
      expect(m.pGreedyRote).toBeLessThan(P_VALUE);
    });
    it('planning ahead beats one move at a time', () => {
      expect(m.pPlannerGreedy).toBeLessThan(P_VALUE);
      expect(m.median.planner).toBeGreaterThanOrEqual(m.median.greedy);
    });
    it('the share of decisions that matter is neither all nor none', () => {
      if (exempt('relevance')) return;
      expect(m.relevanceShare).toBeGreaterThanOrEqual(RELEVANCE_FAIL.min);
      expect(m.relevanceShare).toBeLessThanOrEqual(RELEVANCE_FAIL.max);
    });
    it('there is always something to choose between, and not a sea of it', () => {
      expect(m.branching).toBeGreaterThanOrEqual(BRANCHING.min);
      expect(m.branching).toBeLessThanOrEqual(BRANCHING.max);
    });
  });

  describe('fair and never stuck', () => {
    it('every board of every tier can be finished by reasoning alone', () => {
      if (!model.solve) return;
      expect(m.unsolved).toBe(0);
      expect(m.gradeShort).toBe(0);
    });
    it('no state is a dead end: play always has a move, a finish or a wave', () => {
      expect(m.stalled).toBe(0);
    });
    it('boards are dealt fast', () => {
      for (const ms of m.generateMs) expect(ms).toBeLessThan(GENERATE_MS);
    });
    it('a five minute session never runs dry', () => {
      expect(m.doseOk).toBe(true);
      expect(DOSE_MOVES).toBeGreaterThanOrEqual(200);
    });
    it('holds up under thousands of random moves, and replays the same', () => {
      expect(m.robustFailures).toEqual([]);
    });
  });

  describe('pace and difficulty', () => {
    it('a board takes between 15 and 90 seconds (or there are no flat stretches)', () => {
      if (exempt('pace')) return;
      if (m.paceSeconds !== null) {
        expect(m.paceSeconds).toBeGreaterThanOrEqual(PACE_SECONDS.min);
        expect(m.paceSeconds).toBeLessThanOrEqual(PACE_SECONDS.max);
      } else {
        expect(m.flatRun).toBeLessThanOrEqual(MAX_FLAT_RUN);
      }
    });
    it('difficulty moves both ways, and never below the first real board', () => {
      if (exempt('adaptivity')) return;
      expect(m.adaptRise).toBeGreaterThanOrEqual(ADAPT_RISE);
      expect(m.adaptDrop).toBeGreaterThanOrEqual(1);
      const t = model.nextTier(1, { moves: 99, optimal: 1, hints: 5, ms: 1e6 });
      expect(t).toBeGreaterThanOrEqual(1);
      if (!model.endless && m.boardsPerSession >= 3) {
        expect(m.plannerTiers[3] ?? 0).toBeGreaterThanOrEqual(
          (m.plannerTiers[0] ?? 0) + ADAPT_RISE,
        );
      }
    });
  });

  describe('onboarding', () => {
    it('the first board takes three moves or fewer', () => {
      expect(m.tier0Moves).not.toBeNull();
      expect(m.tier0Moves).toBeLessThanOrEqual(TIER0_MAX_MOVES);
    });
    it('a first move at random usually helps', () => {
      expect(m.firstMoveProgress).toBeGreaterThanOrEqual(FIRST_MOVE_PROGRESS);
    });
    it('each of the first three boards brings in at most one idea', () => {
      const n = [0, 1, 2].map((t) => model.skillsOn(t));
      expect(n[0]).toBeLessThanOrEqual(1);
      for (let i = 1; i < n.length; i++) {
        const step = (n[i] as number) - (n[i - 1] as number);
        expect(step).toBeGreaterThanOrEqual(0);
        expect(step).toBeLessThanOrEqual(1);
      }
      for (let t = 0; t <= model.maxTier; t++) {
        expect(model.skillsOn(t)).toBeLessThanOrEqual(GAMES[id].skills.length);
      }
    });
  });

  describe('the manifest: how it is taught and read', () => {
    const info = GAMES[id];
    it('has short, plain how-to lines', () => {
      expect(info.goal.length).toBeLessThanOrEqual(TEXT.goal);
      expect(info.seeIt.length).toBeLessThanOrEqual(TEXT.seeIt);
      expect(info.controls.touch.length).toBeLessThanOrEqual(TEXT.control);
      expect(info.controls.keys.length).toBeLessThanOrEqual(TEXT.control);
      expect(info.goal.length).toBeGreaterThan(0);
      expect(info.seeIt.length).toBeGreaterThan(0);
      expect(info.skills.length).toBeGreaterThanOrEqual(1);
      expect(info.skills.length).toBeLessThanOrEqual(TEXT.skills);
    });
    it('never tells one state apart by color alone', () => {
      expect(info.encodings.length).toBeGreaterThan(0);
      for (const e of info.encodings) {
        expect(e.by.length, e.what).toBeGreaterThanOrEqual(2);
        expect(e.by.filter((c) => c === 'color').length, e.what).toBeLessThanOrEqual(1);
      }
    });
    it('uses calm words only (no scores, no losing, no hurry)', () => {
      const text = [
        info.title,
        info.goal,
        info.seeIt,
        info.controls.touch,
        info.controls.keys,
        ...info.skills,
      ]
        .join(' ')
        .toLowerCase();
      for (const w of FORBIDDEN_WORDS) expect(text, w).not.toContain(w);
    });
    it('can be finished from the first board by keys alone and by touch alone', () => {
      expect(info.tutorial.keys.length).toBeGreaterThan(0);
      expect(info.tutorial.touch.length).toBeGreaterThan(0);
    });
  });
});

describe('the standard has teeth', () => {
  it('would have failed the old Tidepool (slide all the way, random spawn, no preview)', () => {
    const old = measure(oldTidepool as unknown as AnyModel);
    const failsDepth = old.gapGreedyRote < SKILL_GAP || old.gapGreedyRandom < SKILL_GAP;
    expect(failsDepth).toBe(true);
  });
});

describe('quality/stats', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
  it('the one-sided U test: clearly larger is significant, equal and smaller are not', () => {
    const lo = Array.from({ length: 40 }, (_, i) => i);
    const hi = lo.map((v) => v + 100);
    expect(mannWhitneyGreater(hi, lo)).toBeLessThan(1e-6);
    expect(mannWhitneyGreater(lo, hi)).toBeGreaterThan(0.99);
    expect(mannWhitneyGreater(lo, lo)).toBeGreaterThan(0.4);
  });
  it('matches a known value (U = 2 of 4 pairs: p near 0.5)', () => {
    expect(mannWhitneyGreater([1, 4], [2, 3])).toBeGreaterThan(0.3);
    expect(mannWhitneyGreater([1, 4], [2, 3])).toBeLessThan(0.7);
  });
});
