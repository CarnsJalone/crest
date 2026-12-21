import type { BreakType } from '../../../core/api/models';
import { clock } from './background-break.view';
import { BREAK_VIEWS } from './registry';

describe('break views', () => {
  const types: BreakType[] = ['guided-instructions', 'game', 'background-task'];

  it.each(types)('has a view for %s', async (type) => {
    expect(typeof (await BREAK_VIEWS[type]())).toBe('function');
  });

  it('gives each real type its own view', async () => {
    const [guided, timed] = await Promise.all([
      BREAK_VIEWS['guided-instructions'](),
      BREAK_VIEWS['background-task'](),
    ]);
    expect(guided).not.toBe(timed);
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
