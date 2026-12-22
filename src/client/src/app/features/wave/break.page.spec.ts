import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { settle } from '../../../testing';
import { ApiClient } from '../../core/api/api-client';
import type { BreakDetail, BreakRun, Session } from '../../core/api/models';
import { BreakApi } from './breaks/break-api';
import { BreakPage } from './break.page';
import { WaveStore } from './wave.store';

const detail = (type: BreakDetail['chosen']['type'], steps = false): BreakDetail => ({
  chosen: {
    id: 'walk',
    name: 'Take a walk',
    type,
    steps: steps ? [{ text: 'One' }, { text: 'Two' }] : [],
    minutes: 3,
    start_label: 'Head out',
    done_label: "I'm back",
  },
  principles: [],
});

const run = (endsInMs: number): BreakRun => ({
  id: 'r1',
  break_id: 'walk',
  swell_id: 'bored',
  position: 1,
  started_at: new Date(Date.now() - 1000).toISOString(),
  ends_at: new Date(Date.now() + endsInMs).toISOString(),
  extended_minutes: 0,
  check_back_id: 'cb1',
});

function setup(d: BreakDetail, active: BreakRun | null) {
  const session = signal<Session | null>(null);
  const activeBreak = signal<BreakRun | null>(active);
  const store = {
    sid: 'sid1',
    session,
    activeBreak,
    busy: signal(false),
    principles: { value: signal([]) },
    startBreak: vi.fn().mockResolvedValue(null),
    extendBreak: vi.fn().mockResolvedValue(undefined),
    finishBreak: vi.fn().mockResolvedValue(undefined),
    log: vi.fn().mockResolvedValue(undefined),
  };
  const seen = vi.fn().mockReturnValue(of({}));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideRouter([]),
      { provide: WaveStore, useValue: store },
      { provide: ApiClient, useValue: { break: () => of(d) } },
      { provide: BreakApi, useValue: { seen } },
    ],
  });
  const f = TestBed.createComponent(BreakPage);
  f.componentRef.setInput('breakId', 'walk');
  return { f, store, seen, activeBreak };
}

const text = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';
const buttons = (f: { nativeElement: HTMLElement }): HTMLButtonElement[] =>
  Array.from(f.nativeElement.querySelectorAll('button'));
const byLabel = (f: { nativeElement: HTMLElement }, label: string) =>
  buttons(f).find((b) => b.textContent?.trim() === label);

describe('break page', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['background-task', 'guided-instructions'] as const)(
    'before it starts (%s): the start label, and a way to try another',
    async (type) => {
      const { f, store } = setup(detail(type), null);
      await settle();
      await f.whenStable();
      expect(text(f)).toContain('Try another');
      expect(byLabel(f, "I'm back")).toBeUndefined();
      byLabel(f, 'Head out')!.click();
      expect(store.startBreak).toHaveBeenCalledWith('walk');
    },
  );

  it('while it runs: a countdown, extend chips, Done, and no "Try another"', async () => {
    const { f, store } = setup(detail('background-task'), run(120_000));
    await settle();
    await f.whenStable();
    expect(text(f)).not.toContain('Try another');
    expect(text(f)).toContain('Time left');
    expect(text(f)).toMatch(/[12]:\d\d/);
    expect(byLabel(f, 'Head out')).toBeUndefined();
    byLabel(f, '+5 min')!.click();
    expect(store.extendBreak).toHaveBeenCalledWith(5);
    byLabel(f, "I'm back")!.click();
    expect(store.finishBreak).toHaveBeenCalled();
  });

  it('a guided break with steps goes Next, then Done', async () => {
    const { f, store } = setup(detail('guided-instructions', true), run(120_000));
    await settle();
    await f.whenStable();
    expect(byLabel(f, "I'm back")).toBeUndefined();
    byLabel(f, 'Next')!.click();
    await f.whenStable();
    expect(text(f)).toContain('Two');
    byLabel(f, "I'm back")!.click();
    expect(store.finishBreak).toHaveBeenCalled();
  });

  it('when time is up: a warm message, Done and more time stay, and it is marked seen', async () => {
    const { f, seen } = setup(detail('background-task'), run(-5_000));
    await settle();
    await f.whenStable();
    expect(text(f)).toContain("Time's up");
    expect(text(f)).toContain('No rush');
    expect(byLabel(f, "I'm back")).toBeDefined();
    expect(byLabel(f, '+1 min')).toBeDefined();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith('cb1');
  });

  it('a page that is not visible does not mark it seen, until it becomes visible', async () => {
    let state: DocumentVisibilityState = 'hidden';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
    const { f, seen } = setup(detail('background-task'), run(-5_000));
    await settle();
    await f.whenStable();
    expect(seen).not.toHaveBeenCalled();
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    await f.whenStable();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
