import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Game } from '../../../../../src/client/src/app/games/contract';
import { GAME_LOADER } from '../../../../../src/client/src/app/games/stage/game-stage.component';
import {
  GameLabPage,
  percentile,
} from '../../../../../src/client/src/app/features/dev/game-lab.page';

function setup(params: Record<string, string> = {}) {
  const calls: string[] = [];
  const game: Game = {
    mount: () => calls.push('mount'),
    start: () => calls.push('start'),
    pause: () => calls.push('pause'),
    resume: () => calls.push('resume'),
    stop: () => (calls.push('stop'), Promise.resolve()),
    hint: () => undefined,
    inspect: () => ({ tier: 0, value: 0, minTargetPx: 44, status: 'playing', hash: '', log: [] }),
    destroy: () => calls.push('destroy'),
  };
  const loaded: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: GAME_LOADER,
        useValue: (id: string) => {
          loaded.push(id);
          return Promise.resolve(() => game);
        },
      },
    ],
  });
  const f = TestBed.createComponent(GameLabPage);
  for (const [k, v] of Object.entries(params)) f.componentRef.setInput(k, v);
  const button = (label: string) =>
    Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (b) => b.textContent?.trim() === label,
    )!;
  return { f, calls, loaded, button };
}

const settle = async (f: { whenStable(): Promise<unknown> }) => {
  await f.whenStable();
  await new Promise((r) => setTimeout(r, 0));
  await f.whenStable();
};

describe('game lab', () => {
  it('renders the setup, the controls, the diagnostics and the log', async () => {
    const { f } = setup();
    await settle(f);
    const text = f.nativeElement.textContent as string;
    for (const word of ['Game lab', 'Start', "Time's up", 'Restart', 'Speed', 'Memory and leaks']) {
      expect(text).toContain(word);
    }
    expect(f.nativeElement.querySelector('crest-game-stage')).not.toBeNull();
  });

  it('Start runs the chosen game, and Time’s up washes it away', async () => {
    const { f, calls, loaded, button } = setup({ game: 'tidepool', seed: '42', t: '0' });
    await settle(f);
    expect(loaded).toEqual(['tidepool']);
    expect(calls).toEqual(['mount']);
    button('Start').click();
    await settle(f);
    expect(calls).toEqual(['mount', 'start']);
    button("Time's up").click();
    await settle(f);
    expect(calls).toContain('stop');
    expect(f.nativeElement.textContent).toContain("time's up");
  });

  it('keeps a shareable link in step with the setup', async () => {
    const { f } = setup({ game: 'tidepool', seed: '42', t: '15' });
    await settle(f);
    const link = (f.nativeElement.querySelector('crest-code-block') as HTMLElement).textContent;
    expect(link).toContain('game=tidepool');
    expect(link).toContain('seed=42');
    expect(link).toContain('t=15');
  });

  it('ignores a game it does not have', async () => {
    const { f, loaded } = setup({ game: 'checkers' });
    await settle(f);
    expect(loaded).toEqual(['current']);
  });

  it('takes percentiles of frame times', () => {
    expect(percentile([], 0.5)).toBe(0);
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(sorted, 0.5)).toBe(51);
    expect(percentile(sorted, 0.95)).toBe(96);
    expect(percentile([7], 0.95)).toBe(7);
  });
});
