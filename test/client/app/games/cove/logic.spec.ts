import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  apply,
  canPlace,
  cellsOfStone,
  cover,
  generate,
  model,
  shape,
  solve,
} from '../../../../../src/client/src/app/games/cove/logic';

describe('cove rules', () => {
  it('the first pool has one stone in and one to set, turned the right way', () => {
    const s = generate(createRng(1), 0);
    expect(s.stones.map((x) => x.at >= 0)).toEqual([true, false]);
    const plan = solve(s);
    expect(plan).toHaveLength(1);
    expect(plan?.[0]?.k).toBe('place');
  });

  it('every pool at every tier has an exact cover, and a plan that finishes it', () => {
    for (let tier = 0; tier <= model.maxTier; tier++) {
      for (let seed = 1; seed <= 12; seed++) {
        const rng = createRng(seed);
        let s = generate(rng, tier);
        const plan = solve(s);
        expect(plan, `tier ${tier} seed ${seed}`).not.toBeNull();
        for (const m of plan ?? []) s = apply(s, m);
        expect(model.status(s)).toBe('solved');
        expect(model.invariants(s)).toBeNull();
      }
    }
  });

  it('stones are 3 to 5 cells and tiers 0 and 1 need no flipping', () => {
    for (let tier = 0; tier <= model.maxTier; tier++) {
      const s = generate(createRng(3), tier);
      for (const st of s.stones) {
        expect(st.base.length).toBeGreaterThanOrEqual(3);
        expect(st.base.length).toBeLessThanOrEqual(5);
        if (tier < 2) expect(st.flip).toBe(0);
      }
    }
  });

  it('turns four times to where it started, and a flip mirrors', () => {
    const base = [
      [0, 0],
      [0, 1],
      [1, 1],
    ] as const;
    expect(shape(base, 4, 0)).toEqual(shape(base, 0, 0));
    expect(shape(base, 0, 1)).not.toEqual(shape(base, 0, 0));
  });

  it('refuses a stone that overlaps another or leaves the pool', () => {
    const s = generate(createRng(1), 0);
    expect(canPlace(s, 1, 0, 0)).toBe(false);
    expect(canPlace(s, 1, 0, 1)).toBe(true);
    expect(apply(s, { k: 'place', i: 1, x: 5, y: 5 })).toBe(s);
  });

  it('a pool with a stone set the wrong way is stuck, and the tide clears it', () => {
    const rng = createRng(2);
    let s = generate(rng, 2);
    for (const m of [{ k: 'place' as const, i: 0, x: 0, y: 0 }]) s = apply(s, m);
    const w = model.wash(s, rng);
    expect(w.stones.every((st) => st.at < 0)).toBe(true);
    expect(cover(w)).not.toBeNull();
    expect(cellsOfStone(w.stones[0]!).length).toBeGreaterThan(2);
  });
});
