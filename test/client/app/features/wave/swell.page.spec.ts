import { provideHttpClient } from '@angular/common/http';
import { signal, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiClient } from '../../../../../src/client/src/app/core/api/api-client';
import type {
  BreakRun,
  Note,
  Session,
  SwellDetail,
} from '../../../../../src/client/src/app/core/api/models';
import { PREFERS_REDUCED_MOTION, RANDOM } from '../../../../../src/client/src/app/core/tokens';
import { SwellPage } from '../../../../../src/client/src/app/features/wave/swell.page';
import { WaveStore } from '../../../../../src/client/src/app/features/wave/wave.store';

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
  pick: 'chosen' as const,
  finished_at: '2026-03-02T12:03:00Z',
  result: 'done',
  intensity_after: null,
  check_back_id: null,
});

async function render(
  runs: BreakRun[],
  extra: Provider[] = [],
  notes: Note[] = [],
  hideNote: (id: string) => Promise<boolean> = () => Promise.resolve(true),
): Promise<HTMLElement> {
  const store = {
    sid: 'sid1',
    notes: signal(notes),
    hideNote,
    swell: signal(detail),
    session: signal({ id: 'sid1', break_runs: runs } as unknown as Session),
    principles: { value: signal([]) },
    log: () => Promise.resolve(),
    picked: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideRouter([]),
      { provide: WaveStore, useValue: store },
      { provide: ApiClient, useValue: { principles: () => of([]) } },
      ...extra,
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

  it('"I can\'t decide" lights the rows already on screen, with no second copy of the breaks', async () => {
    const el = await render(
      [],
      [
        { provide: RANDOM, useValue: () => 0.99 }, // the last break
        { provide: PREFERS_REDUCED_MOTION, useValue: () => true },
      ],
    );
    const button = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes("I can't decide"),
    ) as HTMLButtonElement;
    button.click();
    await new Promise((r) => setTimeout(r, 0));
    const titles = Array.from(el.querySelectorAll('.tide-heading')).map((h) => h.textContent);
    expect(titles).toEqual(['Walk', 'Call']); // each break once, never a second copy
    expect(el.querySelectorAll('li').length).toBe(0);
    const rows = Array.from(el.querySelectorAll('a[crest-option-card]'));
    expect(rows.map((r) => r.hasAttribute('data-lit'))).toEqual([false, true]);
  });

  const note: Note = {
    id: 'n1',
    swell_id: 'bored',
    swell_name: 'Bored',
    text: 'Water the plants first.',
    source: 'slip',
    hidden: false,
    created_at: '2020-12-14T12:00:00Z',
  };

  it('shows no notes panel when there is nothing from last time', async () => {
    const el = await render([]);
    expect(el.querySelector('crest-returning-notes')).toBeNull();
  });

  it('puts the notes above the breaks, with a way to all of them', async () => {
    const el = await render([], [], [note]);
    const panel = el.querySelector('crest-returning-notes')!;
    expect(panel.textContent).toContain('From last time');
    expect(panel.textContent).toContain('Water the plants first.');
    expect(panel.textContent).toContain('Dec 14, 2020 · after a slip');
    expect(panel.querySelector('a')!.getAttribute('href')).toBe('/support/notes');
    const rows = el.querySelector('.tide-list')!;
    expect(panel.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hides a note and says where it went', async () => {
    const hide = vi.fn(() => Promise.resolve(true));
    const el = await render([], [], [note], hide);
    const button = el.querySelector<HTMLButtonElement>('crest-returning-notes button')!;
    expect(button.getAttribute('aria-label')).toBe('Hide: Water the plants first.');
    button.click();
    await new Promise((r) => setTimeout(r));
    expect(hide).toHaveBeenCalledWith('n1');
    expect(el.querySelector('[aria-live=polite]')!.textContent).toBe(
      'Hidden. You can bring it back on your notes page.',
    );
  });
});
