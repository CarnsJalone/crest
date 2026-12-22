import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { BreakRun, Session, SwellDetail } from '../../core/api/models';
import { SwellPage } from './swell.page';
import { WaveStore } from './wave.store';

const detail = {
  swell: { id: 'bored', name: 'Bored', intensity: true },
  breaks: [
    { id: 'walk', name: 'Walk', type: 'guided-instructions', steps: [] },
    { id: 'call', name: 'Call', type: 'guided-instructions', steps: [] },
  ],
} as unknown as SwellDetail;

const ran = (breakId: string, position: number): BreakRun => ({
  id: `r${position}`,
  break_id: breakId,
  swell_id: 'bored',
  position,
  started_at: '2026-03-02T12:00:00Z',
  ends_at: '2026-03-02T12:03:00Z',
  extended_minutes: 0,
  finished_at: '2026-03-02T12:03:00Z',
  result: 'done',
  intensity_after: null,
  check_back_id: null,
});

async function render(runs: BreakRun[]): Promise<HTMLElement> {
  const store = {
    sid: 'sid1',
    swell: signal(detail),
    session: signal({ id: 'sid1', break_runs: runs } as unknown as Session),
    principles: { value: signal([]) },
    log: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideRouter([]),
      { provide: WaveStore, useValue: store },
      { provide: ApiClient, useValue: { principles: () => of([]) } },
    ],
  });
  const f = TestBed.createComponent(SwellPage);
  await f.whenStable();
  return f.nativeElement;
}

describe('swell page', () => {
  it('asks for one thing to try on a fresh wave, with no tags', async () => {
    const el = await render([]);
    expect(el.textContent).toContain('Pick one thing to try:');
    expect(el.textContent).not.toContain('Tried this wave');
  });

  it('after a break it says still riding and tags what was tried, which stays a link', async () => {
    const el = await render([ran('walk', 1)]);
    expect(el.textContent).toContain('Still riding. Pick one more thing to try:');
    const cards = Array.from(el.querySelectorAll('a[crest-option-card]'));
    expect(cards.map((c) => c.textContent?.includes('Tried this wave'))).toEqual([true, false]);
  });
});
