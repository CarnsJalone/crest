import { TestBed } from '@angular/core/testing';
import { PREFERS_REDUCED_MOTION } from '../../../../../src/client/src/app/core/tokens';
import type {
  Game,
  GameContext,
  GameFactory,
  GameInspect,
} from '../../../../../src/client/src/app/games/contract';
import {
  GAME_LOADER,
  GameStageComponent,
} from '../../../../../src/client/src/app/games/stage/game-stage.component';

class FakeGame implements Game {
  readonly calls: string[] = [];
  ctx: GameContext | null = null;
  stopResult: Promise<void> = Promise.resolve();
  throwOn: string | null = null;
  private hit(name: string): void {
    this.calls.push(name);
    if (this.throwOn === name) throw new Error(`${name} broke`);
  }
  mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.hit('mount');
    const c = document.createElement('canvas');
    ctx.host.appendChild(c);
  }
  start(): void {
    this.hit('start');
  }
  pause(): void {
    this.hit('pause');
  }
  resume(): void {
    this.hit('resume');
  }
  stop(): Promise<void> {
    this.hit('stop');
    return this.stopResult;
  }
  hint(): void {
    this.hit('hint');
  }
  inspect(): GameInspect {
    return { tier: 1, value: 0, minTargetPx: 44, status: 'playing', hash: '', log: [] };
  }
  destroy(): void {
    this.hit('destroy');
    this.ctx?.host.replaceChildren();
  }
}

function setup(opts: { load?: () => Promise<GameFactory>; reduced?: boolean } = {}) {
  const game = new FakeGame();
  TestBed.configureTestingModule({
    providers: [
      { provide: GAME_LOADER, useValue: opts.load ?? (() => Promise.resolve(() => game)) },
      { provide: PREFERS_REDUCED_MOTION, useValue: () => opts.reduced ?? false },
    ],
  });
  const f = TestBed.createComponent(GameStageComponent);
  f.componentRef.setInput('game', 'current');
  f.componentRef.setInput('seed', 7);
  const seen = { ready: 0, ended: 0, failed: [] as Error[] };
  f.componentInstance.ready.subscribe(() => seen.ready++);
  f.componentInstance.finished.subscribe(() => seen.ended++);
  f.componentInstance.failed.subscribe((e) => seen.failed.push(e));
  const settle = async (ms = 0) => {
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    f.detectChanges();
  };
  const set = (name: string, value: unknown) => f.componentRef.setInput(name, value);
  const visibility = (state: 'hidden' | 'visible') => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  return { f, game, seen, settle, set, visibility };
}

describe('GameStageComponent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('mounts into its box and tells the host it is ready, then starts when running', async () => {
    const { f, game, seen, settle, set } = setup();
    f.detectChanges();
    await settle();
    expect(game.calls).toEqual(['mount']);
    expect(seen.ready).toBe(1);
    expect(game.ctx?.seed).toBe(7);
    expect(game.ctx?.host.isConnected).toBe(true);
    set('running', true);
    await settle();
    expect(game.calls).toEqual(['mount', 'start']);
  });

  it('pauses while the tab is hidden and resumes when it is back', async () => {
    const { f, game, settle, set, visibility } = setup();
    set('running', true);
    f.detectChanges();
    await settle();
    visibility('hidden');
    visibility('hidden');
    visibility('visible');
    expect(game.calls).toEqual(['mount', 'start', 'pause', 'resume']);
  });

  it('lets the game settle, washes, then destroys it and says ended', async () => {
    const { f, game, seen, settle, set } = setup();
    set('running', true);
    f.detectChanges();
    await settle();
    set('ending', true);
    await settle();
    expect(game.calls).toEqual(['mount', 'start', 'stop']);
    expect(seen.ended).toBe(0); // the wash is still sweeping
    expect(f.nativeElement.querySelector('.sweep')).not.toBeNull();
    await settle(2100);
    expect(game.calls).toEqual(['mount', 'start', 'stop', 'destroy']);
    expect(seen.ended).toBe(1);
  });

  it('does not wait forever on a stop that never settles', async () => {
    const { f, game, seen, settle, set } = setup();
    game.stopResult = new Promise<void>(() => undefined);
    set('running', true);
    f.detectChanges();
    await settle();
    set('ending', true);
    await settle(599);
    expect(f.nativeElement.querySelector('.sweep')).toBeNull();
    await settle(2 + 2100);
    expect(seen.ended).toBe(1);
  });

  it('fades instead of sweeping under reduced motion', async () => {
    const { f, seen, settle, set } = setup({ reduced: true });
    set('running', true);
    f.detectChanges();
    await settle();
    set('ending', true);
    await settle();
    expect(f.nativeElement.querySelector('.sweep')).toBeNull();
    expect(f.nativeElement.querySelector('.layer').classList).toContain('calm');
    await settle(500);
    expect(seen.ended).toBe(1);
  });

  it('says failed, once, when the game is too slow to load', async () => {
    const { f, seen, settle } = setup({ load: () => new Promise<GameFactory>(() => undefined) });
    f.detectChanges();
    await settle(2600);
    expect(seen.failed).toHaveLength(1);
    expect(seen.failed[0]?.message).toContain('too long');
    expect(seen.ready).toBe(0);
  });

  it('says failed when the chunk will not load', async () => {
    const { f, seen, settle } = setup({ load: () => Promise.reject(new Error('offline')) });
    f.detectChanges();
    await settle();
    expect(seen.failed.map((e) => e.message)).toEqual(['offline']);
  });

  it('says failed once, and cleans up, when a game throws', async () => {
    const { f, game, seen, settle, set } = setup();
    game.throwOn = 'mount';
    f.detectChanges();
    await settle();
    expect(seen.failed.map((e) => e.message)).toEqual(['mount broke']);
    expect(game.calls).toContain('destroy');
    set('running', true);
    await settle();
    expect(seen.failed).toHaveLength(1);
  });

  it('can still end when there is no game to wash away', async () => {
    const { f, seen, settle, set } = setup({ load: () => Promise.reject(new Error('offline')) });
    f.detectChanges();
    await settle();
    set('ending', true);
    await settle(2100);
    expect(seen.ended).toBe(1);
  });

  it('remounts for a new seed, and destroys the game with the component', async () => {
    const { f, game, settle, set } = setup();
    f.detectChanges();
    await settle();
    set('seed', 8);
    await settle();
    expect(game.calls).toEqual(['mount', 'destroy', 'mount']);
    f.destroy();
    expect(game.calls.at(-1)).toBe('destroy');
  });

  it('can be held still from outside (the lab), and let go again', async () => {
    const { f, game, settle, set } = setup();
    set('running', true);
    f.detectChanges();
    await settle();
    set('paused', true);
    await settle();
    set('paused', false);
    await settle();
    expect(game.calls).toEqual(['mount', 'start', 'pause', 'resume']);
  });

  it('tells the game how many times it was played, and passes the ghost hand on once it runs', async () => {
    const { f, game, settle, set } = setup();
    set('plays', 0);
    f.detectChanges();
    await settle();
    expect(game.ctx?.plays).toBe(0);
    f.componentInstance.hint(); // not started yet: nothing happens
    expect(game.calls).not.toContain('hint');
    set('running', true);
    await settle();
    f.componentInstance.hint();
    expect(game.calls).toContain('hint');
    expect(f.componentInstance.inspect()?.minTargetPx).toBe(44);
    set('ending', true);
    await settle();
    const hints = game.calls.filter((c) => c === 'hint').length;
    f.componentInstance.hint(); // ending: the game is on its way out
    expect(game.calls.filter((c) => c === 'hint')).toHaveLength(hints);
  });
});
