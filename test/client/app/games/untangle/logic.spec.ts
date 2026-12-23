import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  apply,
  countCrossings,
  generate,
  hint,
  model,
  segmentsCross,
  type Pt,
} from '../../../../../src/client/src/app/games/untangle/logic';

describe('untangle rules', () => {
  it('counts crossing and touching ropes, but not ropes that miss', () => {
    expect(segmentsCross([0, 0], [1, 1], [0, 1], [1, 0])).toBe(true);
    expect(segmentsCross([0, 0], [1, 0], [0, 1], [1, 1])).toBe(false);
    expect(segmentsCross([0, 0], [1, 1], [0.5, 0.5], [1, 0])).toBe(true); // touching
    expect(segmentsCross([0, 0], [0.4, 0], [0.6, 0], [1, 0])).toBe(false); // in line, apart
  });

  it('every dealt net starts tangled and has a crossing-free layout', () => {
    for (let tier = 0; tier <= model.maxTier; tier++) {
      for (let seed = 1; seed <= 15; seed++) {
        const s = generate(createRng(seed), tier);
        expect(countCrossings(s), `tier ${tier} seed ${seed}`).toBeGreaterThan(0);
        expect(countCrossings({ pts: s.solution, edges: s.edges })).toBe(0);
      }
    }
  });

  it('piling every float in one place is not a finished net', () => {
    const s = generate(createRng(2), 2);
    const piled = { ...s, pts: s.pts.map((): Pt => [0.5, 0.5]) };
    expect(model.status(piled)).toBe('playing');
  });

  it('the first net is freed by moving one float left', () => {
    const s = generate(createRng(1), 0);
    expect(s.pts).toHaveLength(4);
    expect(model.status(s)).toBe('playing');
    const freed = apply(s, { v: 3, x: 0.35, y: 0.5 });
    expect(model.status(freed)).toBe('solved');
  });

  it('keeps floats on the board and hints at the float in the most crossings', () => {
    const s = generate(createRng(4), 3);
    expect(apply(s, { v: 0, x: 5, y: -5 }).pts[0]).toEqual([0.97, 0.03]);
    const h = hint(s);
    expect(h).not.toBeNull();
    if (h) expect(countCrossings(apply(s, h))).toBeLessThan(countCrossings(s));
  });

  it('sizes follow the tier ladder', () => {
    expect([1, 2, 3, 4].map((t) => generate(createRng(9), t).pts.length)).toEqual([6, 10, 15, 21]);
  });
});
