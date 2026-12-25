import { provideHttpClient } from '@angular/common/http';
import { signal, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { settle } from '../../../testing';
import { ApiClient } from '../../../../../src/client/src/app/core/api/api-client';
import type {
  BreakDetail,
  BreakRun,
  Session,
} from '../../../../../src/client/src/app/core/api/models';
import type { Game } from '../../../../../src/client/src/app/games/contract';
import {
  GAME_LOADER,
  GameStageComponent,
} from '../../../../../src/client/src/app/games/stage/game-stage.component';
import { BreakApi } from '../../../../../src/client/src/app/features/wave/breaks/break-api';
import { BreakPage } from '../../../../../src/client/src/app/features/wave/break.page';
import { WaveStore } from '../../../../../src/client/src/app/features/wave/wave.store';

const detail = (type: BreakDetail['chosen']['type'], steps = false): BreakDetail => ({
  chosen: {
    id: 'walk',
    name: 'Take a walk',
    type,
    steps: steps ? [{ text: 'One' }, { text: 'Two' }] : [],
    games: [],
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
  pick: 'chosen' as const,
  check_back_id: 'cb1',
});

function setup(d: BreakDetail, active: BreakRun | null, extra: Provider[] = []) {
  const session = signal<Session | null>(null);
  const activeBreak = signal<BreakRun | null>(active);
  const store = {
    sid: 'sid1',
    session,
    activeBreak,
    busy: signal(false),
    principles: { value: signal([]) },
    startBreak: vi.fn().mockResolvedValue(null),
    error: signal(null),
    extendBreak: vi.fn().mockResolvedValue(undefined),
    finishBreak: vi.fn().mockResolvedValue(undefined),
    log: vi.fn().mockResolvedValue(undefined),
    swap: vi.fn().mockResolvedValue(undefined),
  };
  const seen = vi.fn().mockReturnValue(of({}));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideRouter([]),
      { provide: WaveStore, useValue: store },
      { provide: ApiClient, useValue: { break: () => of(d) } },
      { provide: BreakApi, useValue: { seen } },
      ...extra,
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

  it('a contact break has no Start button, even before its view has loaded', async () => {
    const { f } = setup(detail('trusted-contact'), null);
    await settle();
    // Not `whenStable`: the view's chunk may still be on its way.
    expect(byLabel(f, 'Head out')).toBeUndefined();
    expect(text(f)).not.toContain('Head out');
    await f.whenStable();
    expect(byLabel(f, 'Head out')).toBeUndefined();
  });

  it('a contact break that could not start says so, and another error does not', async () => {
    const { f, store } = setup(detail('trusted-contact'), null);
    await settle();
    await f.whenStable();
    store.error.set(new Error('left over') as never);
    await f.whenStable();
    expect(f.nativeElement.querySelector('[role=alert]')).toBeNull();
    await f.componentInstance.start(); // the store answers null: it did not start
    await f.whenStable();
    expect(f.nativeElement.querySelector('[role=alert]')).not.toBeNull();
  });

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

  it('the "Time\'s up" message lives inside the polite live region, which is the timer panel', async () => {
    const { f } = setup(detail('background-task'), run(-5_000));
    await settle();
    await f.whenStable();
    const live = Array.from(
      f.nativeElement.querySelectorAll('[aria-live="polite"]'),
    ) as HTMLElement[];
    expect(live.filter((e) => e.textContent?.includes("Time's up"))).toHaveLength(1);
    expect(live.every((e) => (e.textContent ?? '').trim() !== '')).toBe(true);
  });

  it('before it starts no direct child is an empty slot (an empty view host is hidden)', async () => {
    const { f } = setup(detail('guided-instructions'), null);
    await settle();
    await f.whenStable();
    const kids = Array.from(f.nativeElement.children) as HTMLElement[];
    for (const k of kids) {
      const hasContent = (k.textContent ?? '').trim() !== '' || k.children.length > 0;
      expect(hasContent || k.classList.contains('empty:hidden')).toBe(true);
    }
    expect(f.nativeElement.querySelector(':scope > div[aria-live]')).toBeNull();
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

const capsizeRun = (endsInMs: number, over: Partial<BreakRun> = {}): BreakRun => ({
  ...run(endsInMs),
  pick: 'capsize',
  swell_id: null,
  can_swap: true,
  ...over,
});
const PICKED = 'We picked this one for you';
const SWAP = 'Try a different one';

describe('break page: a capsize break', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says it was picked, and can be swapped while the time runs', async () => {
    const { f, store } = setup(detail('background-task'), capsizeRun(120_000));
    await settle();
    await f.whenStable();
    expect(text(f)).toContain(PICKED);
    byLabel(f, SWAP)!.click();
    expect(store.swap).toHaveBeenCalledTimes(1);
  });

  it('cannot be swapped once the time is up', async () => {
    const { f } = setup(detail('background-task'), capsizeRun(-5_000));
    await settle();
    await f.whenStable();
    expect(text(f)).toContain(PICKED);
    expect(byLabel(f, SWAP)).toBeUndefined();
  });

  it('a chosen break has neither the line nor the swap', async () => {
    const { f } = setup(detail('background-task'), run(120_000));
    await settle();
    await f.whenStable();
    expect(text(f)).not.toContain(PICKED);
    expect(byLabel(f, SWAP)).toBeUndefined();
  });

  it('a new guided run starts at step 1, even for the same break type', async () => {
    const { f, activeBreak } = setup(detail('guided-instructions', true), capsizeRun(120_000));
    await settle();
    await f.whenStable();
    byLabel(f, 'Next')!.click();
    await f.whenStable();
    expect(text(f)).toContain('Step 2 of 2');
    activeBreak.set(capsizeRun(120_000, { id: 'r2' }));
    await settle();
    await f.whenStable();
    expect(text(f)).toContain('Step 1 of 2');
    expect(byLabel(f, 'Next')).toBeDefined();
  });
});

describe('break page: a game fills it', () => {
  afterEach(() => vi.restoreAllMocks());

  const game = (): Game => ({
    mount: () => undefined,
    start: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    stop: () => Promise.resolve(),
    hint: () => undefined,
    inspect: () => ({ tier: 0, value: 0, minTargetPx: 44, status: 'playing', hash: '', log: [] }),
    destroy: () => undefined,
  });
  const loader = { provide: GAME_LOADER, useValue: () => Promise.resolve(game) };
  const playing = (): BreakRun => ({ ...run(120_000), game: 'current' });
  const gameDetail = (): BreakDetail => {
    const d = detail('game');
    return {
      chosen: { ...d.chosen, description: 'A small puzzle.', done_label: "I'm done" },
      principles: [{ id: 'p', name: 'Be kind', description: 'Gently.', scope: 'break' }],
    };
  };

  it('before it starts it is a normal break page: start, description, keep in mind', async () => {
    const { f } = setup(gameDetail(), null, [loader]);
    await settle();
    await f.whenStable();
    expect(text(f)).toContain('A small puzzle.');
    expect(text(f)).toContain('Keep in mind');
    expect(byLabel(f, 'Head out')).toBeDefined();
  });

  it('while it plays: a quiet tide line instead of digits, and nothing else to tap but Done', async () => {
    const { f, store } = setup(gameDetail(), playing(), [loader]);
    await settle();
    await f.whenStable();
    const tide = f.nativeElement.querySelector('[role="timer"]') as HTMLElement;
    expect(tide.getAttribute('aria-label')).toMatch(/^Time left [12]:\d\d$/);
    expect(text(f)).not.toContain('Time left');
    expect(text(f)).not.toContain('A small puzzle.');
    expect(text(f)).not.toContain('Keep in mind');
    expect(byLabel(f, '+5 min')).toBeUndefined();
    expect(f.nativeElement.querySelector('crest-game-stage')).not.toBeNull();
    const done = byLabel(f, "I'm done")!;
    expect(done.className).not.toContain('w-full'); // not an easy stray tap
    expect(f.nativeElement.querySelector('crest-safety-footer')).not.toBeNull();
    done.click();
    await f.whenStable();
    const stage = f.debugElement.query(By.directive(GameStageComponent)).componentInstance;
    stage.finished.emit();
    expect(store.finishBreak).toHaveBeenCalledTimes(1);
  });

  it('a capsize game puts the swap beside its own button, in the bar', async () => {
    const { f } = setup(gameDetail(), { ...capsizeRun(120_000), game: 'current' }, [loader]);
    await settle();
    await f.whenStable();
    const bar = f.nativeElement.querySelector('crest-bottom-bar') as HTMLElement;
    const labels = Array.from(bar.querySelectorAll('button'), (x) => x.textContent?.trim());
    expect(labels).toEqual([SWAP, "I'm done"]);
  });

  it('if the game fails, the usual timer, Extend and Done come back', async () => {
    const { f } = setup(gameDetail(), playing(), [loader]);
    await settle();
    await f.whenStable();
    f.debugElement
      .query(By.directive(GameStageComponent))
      .componentInstance.failed.emit(new Error('boom'));
    await f.whenStable();
    expect(f.nativeElement.querySelector('[role="timer"]')).toBeNull();
    expect(text(f)).toContain('Time left');
    expect(byLabel(f, '+5 min')).toBeDefined();
    expect(byLabel(f, "I'm done")).toBeDefined();
  });
});
