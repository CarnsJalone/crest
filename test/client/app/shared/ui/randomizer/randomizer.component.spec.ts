import { TestBed } from '@angular/core/testing';
import { PREFERS_REDUCED_MOTION, RANDOM } from '../../../../../../src/client/src/app/core/tokens';
import type { Picked } from '../../../../../../src/client/src/app/shared/ui/randomizer/randomizer.component';
import { RandomizerComponent } from '../../../../../../src/client/src/app/shared/ui/randomizer/randomizer.component';

const ITEMS = [
  { id: 'a', title: 'A' },
  { id: 'b', title: 'B' },
  { id: 'c', title: 'C' },
];

function setup(draws: number | number[], reduced: boolean) {
  const seq = Array.isArray(draws) ? [...draws] : null;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RANDOM,
        useValue: () => (seq ? (seq.length > 1 ? seq.shift()! : seq[0]!) : (draws as number)),
      },
      { provide: PREFERS_REDUCED_MOTION, useValue: () => reduced },
    ],
  });
  const fixture = TestBed.createComponent(RandomizerComponent);
  fixture.componentRef.setInput('items', ITEMS);
  const picks: Picked[] = [];
  fixture.componentInstance.chosen.subscribe((p) => picks.push(p));
  fixture.detectChanges();
  return { fixture, picks };
}

describe('RandomizerComponent', () => {
  afterEach(() => vi.useRealTimers());

  it('lands at once with reduced motion and reports the candidate count', () => {
    const { fixture, picks } = setup(0.5, true);
    fixture.componentInstance.spin();
    fixture.detectChanges();
    expect(picks).toEqual([{ id: 'b', candidates: 3 }]);
    expect(fixture.componentInstance.active()).toBe('b');
  });

  it('draws no list of its own: the page shows the options', () => {
    const { fixture } = setup(0.5, true);
    fixture.componentInstance.spin();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('li').length).toBe(0);
  });

  it('starts at a random item, wraps past the last to the first, and lands on the target', () => {
    vi.useFakeTimers();
    // first draw is the target (index 2), the second is the start (index 1)
    const { fixture, picks } = setup([0.99, 0.4], false);
    const lit: (string | null)[] = [];
    const c = fixture.componentInstance;
    c.spin();
    lit.push(c.active());
    expect(lit[0]).toBe('b');
    for (let t = 0; t < 2000; t += 10) {
      vi.advanceTimersByTime(10);
      const a = c.active();
      if (a !== lit[lit.length - 1]) lit.push(a);
    }
    const ids = ['a', 'b', 'c'];
    expect(lit.slice(0, 4)).toEqual(['b', 'c', 'a', 'b']); // wrapped c -> a
    expect(lit.length).toBeGreaterThan(12); // at least a lap
    expect(lit.every((id, i) => i === 0 || ids[(ids.indexOf(lit[i - 1]!) + 1) % 3] === id)).toBe(
      true,
    );
    expect(lit[lit.length - 1]).toBe('c');
    expect(picks).toEqual([{ id: 'c', candidates: 3 }]);
  });

  it('spins for about 1.5s, then lands on the seeded target', () => {
    vi.useFakeTimers();
    const { fixture, picks } = setup(0.99, false);
    fixture.componentInstance.spin();
    expect(picks).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(picks).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(picks).toEqual([{ id: 'c', candidates: 3 }]);
  });

  it('ignores a second spin while spinning', () => {
    vi.useFakeTimers();
    const { fixture, picks } = setup(0, false);
    fixture.componentInstance.spin();
    fixture.componentInstance.spin();
    vi.advanceTimersByTime(3000);
    expect(picks).toHaveLength(1);
  });
});
