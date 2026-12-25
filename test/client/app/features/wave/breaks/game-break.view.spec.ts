import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  BreakDetail,
  BreakRun,
  GameId,
} from '../../../../../../src/client/src/app/core/api/models';
import { GAMES } from '../../../../../../src/client/src/app/games/registry';
import type { Game, GameFactory } from '../../../../../../src/client/src/app/games/contract';
import {
  GAME_LOADER,
  GameStageComponent,
} from '../../../../../../src/client/src/app/games/stage/game-stage.component';
import {
  BREAK_HOST,
  type BreakHost,
  type BreakPhase,
  type PrimaryAction,
} from '../../../../../../src/client/src/app/features/wave/breaks/break-host';
import { GameBreakView } from '../../../../../../src/client/src/app/features/wave/breaks/game-break.view';

const detail = (games: GameId[] = []): BreakDetail => ({
  chosen: {
    id: 'play',
    name: 'Play',
    type: 'game',
    steps: [],
    games,
    minutes: 3,
    start_label: 'Play',
    done_label: "I'm done",
  },
  principles: [],
});

const run = (game: string | null): BreakRun =>
  ({
    id: 'run-1',
    break_id: 'play',
    swell_id: 'bored',
    position: 1,
    started_at: '2026-01-01T12:00:00Z',
    ends_at: '2026-01-01T12:03:00Z',
    extended_minutes: 0,
    pick: 'chosen' as const,
    finished_at: null,
    result: null,
    intensity_after: null,
    check_back_id: null,
    game,
    game_plays: 0,
  }) as BreakRun;

const fakeGame = (): Game => ({
  mount: () => undefined,
  start: () => undefined,
  pause: () => undefined,
  resume: () => undefined,
  stop: () => Promise.resolve(),
  hint: vi.fn(),
  inspect: () => ({ tier: 0, value: 0, minTargetPx: 44, status: 'playing', hash: '', log: [] }),
  destroy: () => undefined,
});

function setup(over: Partial<{ run: BreakRun | null; phase: BreakPhase }> = {}) {
  const host = {
    primary: signal<PrimaryAction | null>(null),
    immersive: signal(false),
    run: signal<BreakRun | null>(over.run ?? null),
    phase: signal<BreakPhase>(over.phase ?? 'before'),
    intro: signal(''),
    start: vi.fn(() => Promise.resolve()),
    finish: vi.fn(() => Promise.resolve()),
  } satisfies BreakHost;
  const factory: GameFactory = fakeGame;
  TestBed.configureTestingModule({
    providers: [
      { provide: BREAK_HOST, useValue: host },
      { provide: GAME_LOADER, useValue: () => Promise.resolve(factory) },
    ],
  });
  const f = TestBed.createComponent(GameBreakView);
  const render = async (d: BreakDetail, running: boolean) => {
    f.componentRef.setInput('detail', d);
    f.componentRef.setInput('running', running);
    await f.whenStable();
  };
  const stage = () =>
    f.debugElement.query(By.directive(GameStageComponent))?.componentInstance as
      GameStageComponent | undefined;
  const visible = (state: 'hidden' | 'visible') => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  return { f, host, render, stage, visible };
}

describe('game break view', () => {
  afterEach(() =>
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }),
  );

  it('before it starts, names a pinned game and says how to play it', async () => {
    const { f, render } = setup();
    await render(detail(['tidepool']), false);
    expect(f.nativeElement.textContent).toContain(GAMES.tidepool.title);
    expect(f.nativeElement.textContent).toContain(GAMES.tidepool.goal);
    expect(f.nativeElement.textContent).toContain(GAMES.tidepool.seeIt);
    expect(f.nativeElement.textContent).toContain('3 minutes');
  });

  it('before it starts, a random break promises a different game each time', async () => {
    const { f, render } = setup();
    await render(detail(), false);
    expect(f.nativeElement.textContent).toContain('A different game each time.');
    expect(f.nativeElement.textContent).not.toContain(GAMES.current.title);
  });

  it('warms the candidate games so Play is instant', async () => {
    const load = vi.spyOn(GAMES.tidepool as { load: () => Promise<GameFactory> }, 'load');
    const other = vi.spyOn(GAMES.current as { load: () => Promise<GameFactory> }, 'load');
    const { render } = setup();
    await render(detail(['tidepool']), false);
    expect(load).toHaveBeenCalled();
    expect(other).not.toHaveBeenCalled();
    load.mockRestore();
    other.mockRestore();
  });

  it('while it runs, plays the run’s game with a seed from the run, and takes over the page', async () => {
    const { f, host, render, stage } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    const s = stage();
    expect(s?.game()).toBe('current');
    expect(s?.seed()).toBe(stage()?.seed());
    expect(host.immersive()).toBe(true);
    expect(host.primary()?.label).toBe("I'm done");
    expect(f.nativeElement.textContent).toContain(GAMES.current.goal);
    expect(stage()?.plays()).toBe(0); // a first play opens the tutorial board
  });

  it('the same run always opens the same board (the seed comes from the run id)', async () => {
    const a = setup({ run: run('current'), phase: 'running' });
    await a.render(detail(), true);
    const first = a.stage()?.seed();
    TestBed.resetTestingModule();
    const b = setup({ run: run('current'), phase: 'running' });
    await b.render(detail(), true);
    expect(b.stage()?.seed()).toBe(first);
  });

  it('Done washes the game away, then finishes the break exactly once', async () => {
    const { f, host, render, stage } = setup({ run: run('tidepool'), phase: 'running' });
    await render(detail(), true);
    host.primary()?.run();
    await f.whenStable();
    expect(stage()?.ending()).toBe(true);
    stage()?.finished.emit();
    stage()?.finished.emit();
    expect(host.finish).toHaveBeenCalledTimes(1);
  });

  it('when time is up it washes by itself', async () => {
    const { f, host, render, stage } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    expect(stage()?.ending()).toBe(false);
    host.phase.set('over');
    await f.whenStable();
    expect(stage()?.ending()).toBe(true);
  });

  it('a tab hidden when time is up waits until it is back', async () => {
    const { f, host, render, stage, visible } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    visible('hidden');
    host.phase.set('over');
    await f.whenStable();
    expect(stage()?.ending()).toBe(false);
    visible('visible');
    await f.whenStable();
    expect(stage()?.ending()).toBe(true);
  });

  it('if the game fails, says so kindly and gives the page its own timer and Done back', async () => {
    const { f, host, render, stage } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    stage()?.failed.emit(new Error('boom'));
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain("didn't load");
    expect(f.nativeElement.textContent).toContain('Your timer is still running');
    expect(host.immersive()).toBe(false);
    expect(host.primary()).toBeNull();
    expect(stage()).toBeUndefined();
  });

  it('a run with no game, or one this app does not know, falls back the same way', async () => {
    for (const game of [null, 'checkers']) {
      TestBed.resetTestingModule();
      const { f, host, render } = setup({ run: run(game), phase: 'running' });
      await render(detail(), true);
      expect(f.nativeElement.textContent).toContain("didn't load");
      expect(host.immersive()).toBe(false);
    }
  });

  it('gives the page back when it goes away', async () => {
    const { f, host, render } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    expect(host.immersive()).toBe(true);
    f.destroy();
    expect(host.immersive()).toBe(false);
  });

  it('has a "How to play" button that opens the how-to, and "Show me" asks the game for its hint', async () => {
    const { f, render, stage } = setup({ run: run('current'), phase: 'running' });
    await render(detail(), true);
    const button = f.nativeElement.querySelector(
      'button[aria-label="How to play"]',
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();
    expect(f.nativeElement.querySelector('section[aria-label="How to play"]')).toBeNull();
    button.click();
    f.detectChanges();
    const panel = f.nativeElement.querySelector('section[aria-label="How to play"]') as HTMLElement;
    expect(panel.textContent).toContain(GAMES.current.seeIt);
    const hint = vi.spyOn(stage() as GameStageComponent, 'hint');
    const show = [...panel.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Show me'),
    );
    show?.click();
    f.detectChanges();
    expect(hint).toHaveBeenCalled();
    expect(f.nativeElement.querySelector('section[aria-label="How to play"]')).toBeNull();
  });
});
