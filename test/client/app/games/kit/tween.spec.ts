import { fitSquare } from '../../../../../src/client/src/app/games/kit/geom';
import {
  clamp01,
  easeInOutSine,
  easeOutCubic,
  lerp,
} from '../../../../../src/client/src/app/games/kit/tween';

describe('tween and geometry', () => {
  it('eases from 0 to 1 and stays inside', () => {
    for (const f of [easeOutCubic, easeInOutSine]) {
      expect(f(0)).toBeCloseTo(0);
      expect(f(1)).toBeCloseTo(1);
      expect(f(-3)).toBeCloseTo(0);
      expect(f(9)).toBeCloseTo(1);
    }
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(clamp01(2)).toBe(1);
  });

  it('fits the biggest centred square', () => {
    expect(fitSquare(300, 500, 10)).toEqual({ x: 10, y: 110, size: 280 });
    expect(fitSquare(0, 0, 10).size).toBe(1);
  });
});
