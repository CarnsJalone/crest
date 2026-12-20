import { TestBed } from '@angular/core/testing';
import { PREFERS_REDUCED_MOTION, RANDOM } from '../../../core/tokens';
import type { Picked } from './randomizer.component';
import { RandomizerComponent } from './randomizer.component';

const ITEMS = [
  { id: 'a', title: 'A' },
  { id: 'b', title: 'B' },
  { id: 'c', title: 'C' },
];

function setup(random: number, reduced: boolean) {
  TestBed.configureTestingModule({
    providers: [
      { provide: RANDOM, useValue: () => random },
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
    expect(fixture.nativeElement.textContent).toContain('B');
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
