import { createRng, seedFrom } from '../../../../../src/client/src/app/games/kit/rng';

describe('rng', () => {
  it('gives the same sequence for the same seed, and another for another', () => {
    const a = createRng(7);
    const b = createRng(7);
    const run = (r: ReturnType<typeof createRng>) => Array.from({ length: 8 }, () => r.next());
    expect(run(a)).toEqual(run(b));
    expect(run(createRng(8))).not.toEqual(run(createRng(7)));
  });

  it('stays in range', () => {
    const r = createRng(1);
    for (let i = 0; i < 500; i++) {
      const v = r.next();
      expect(v >= 0 && v < 1).toBe(true);
      const n = r.int(5);
      expect(Number.isInteger(n) && n >= 0 && n < 5).toBe(true);
    }
  });

  it('picks and shuffles from what it is given', () => {
    const r = createRng(3);
    expect(['a', 'b', 'c']).toContain(r.pick(['a', 'b', 'c']));
    expect(r.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('turns a string into a stable uint32', () => {
    expect(seedFrom('run-1')).toBe(seedFrom('run-1'));
    expect(seedFrom('run-1')).not.toBe(seedFrom('run-2'));
    expect(seedFrom('x')).toBeGreaterThanOrEqual(0);
  });
});
