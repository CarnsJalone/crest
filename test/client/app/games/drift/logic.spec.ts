import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  apply,
  drop,
  fallMs,
  generate,
  H,
  model,
  moves,
  ORIENTS,
  W,
} from '../../../../../src/client/src/app/games/drift/logic';

describe('drift rules', () => {
  it('has twelve stones of three to five cells, all different', () => {
    expect(ORIENTS.length).toBe(13);
    const sizes = ORIENTS.slice(1).map((o) => o[0]?.cells.length ?? 0);
    expect(sizes.filter((n) => n === 3)).toHaveLength(2);
    expect(sizes.filter((n) => n === 4)).toHaveLength(5);
    expect(sizes.filter((n) => n === 5)).toHaveLength(5);
  });

  it('is an 8 x 13 basin, not the classic well', () => {
    expect([W, H]).toEqual([8, 13]);
  });

  it('opens on a row missing four cells with a bar of four coming', () => {
    const s = generate(createRng(1), 0);
    expect(s.cur).toBe(3);
    const r = drop(s.grid, s.cur, { o: 0, c: 3 });
    expect(r?.full).toEqual([H - 1]);
    const after = apply(s, { o: 0, c: 3 }, createRng(1));
    expect(after.lifted).toBe(1);
    expect(after.grid.every((v) => v === 0)).toBe(true);
  });

  it('drops straight down and rests on what is below', () => {
    const s = generate(createRng(1), 0);
    const r = drop(s.grid, s.cur, { o: 0, c: 0 });
    expect(r?.row).toBe(H - 2);
  });

  it('washes a stuck basin clean and eases the pace', () => {
    let s = generate(createRng(2), 3);
    s = { ...s, grid: new Uint8Array(W * H).fill(1) };
    expect(model.status(s)).toBe('stuck');
    const w = model.wash(s, createRng(2));
    expect(w.grid.every((v) => v === 0)).toBe(true);
    expect(w.tier).toBe(2);
    expect(model.status(w)).toBe('playing');
  });

  it('falls faster as tiers rise, within 700 to 1100 ms', () => {
    for (let t = 0; t <= model.maxTier; t++) {
      expect(fallMs(t)).toBeGreaterThanOrEqual(700);
      expect(fallMs(t)).toBeLessThanOrEqual(1100);
    }
    expect(fallMs(5)).toBeLessThan(fallMs(1));
  });

  it('deals the same stones for the same seed, and never mutates a state', () => {
    const a = generate(createRng(5), 2);
    const b = generate(createRng(5), 2);
    expect(model.hash(a)).toBe(model.hash(b));
    const before = model.hash(a);
    const m = moves(a)[0];
    if (m) apply(a, m, createRng(5));
    expect(model.hash(a)).toBe(before);
  });

  it('uses only the easy stones at the first tiers', () => {
    const rng = createRng(3);
    let s = generate(rng, 1);
    for (let i = 0; i < 30; i++) {
      expect(s.cur).toBeLessThanOrEqual(6);
      if (model.status(s) === 'stuck') s = model.wash(s, rng);
      const m = moves(s)[0];
      if (m) s = apply(s, m, rng);
    }
  });
});
