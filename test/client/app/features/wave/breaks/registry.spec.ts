import type { BreakType } from '../../../../../../src/client/src/app/core/api/models';
import { clock } from '../../../../../../src/client/src/app/features/wave/breaks/clock';
import { BREAK_VIEWS } from '../../../../../../src/client/src/app/features/wave/breaks/registry';

describe('break views', () => {
  const types: BreakType[] = ['guided-instructions', 'game', 'background-task', 'trusted-contact'];

  it.each(types)('has a view for %s', async (type) => {
    expect(typeof (await BREAK_VIEWS[type]())).toBe('function');
  });

  it('gives each type its own view', async () => {
    const views = await Promise.all(types.map((t) => BREAK_VIEWS[t]()));
    expect(new Set(views).size).toBe(types.length);
  });
});

describe('countdown clock', () => {
  it('shows minutes and padded seconds', () => {
    expect(clock(180_000)).toBe('3:00');
    expect(clock(7_000)).toBe('0:07');
    expect(clock(1)).toBe('0:01');
  });

  it('never goes below zero', () => {
    expect(clock(-5_000)).toBe('0:00');
  });
});
