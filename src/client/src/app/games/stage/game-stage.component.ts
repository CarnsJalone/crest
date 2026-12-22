import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import type { GameId } from '../../core/api/models';
import { PREFERS_REDUCED_MOTION } from '../../core/tokens';
import { WaveWashComponent } from '../../shared/ui/wave-wash/wave-wash.component';
import type { Game, GameFactory, GameInspect } from '../contract';
import { readPalette } from '../kit/palette';
import { GAMES } from '../registry';

/** How a game is loaded. A token so tests (and the lab) can swap in their own. */
export const GAME_LOADER = new InjectionToken<(id: GameId) => Promise<GameFactory>>('GAME_LOADER', {
  providedIn: 'root',
  factory: () => (id) => GAMES[id].load(),
});

export const LOAD_TIMEOUT_MS = 2500;
export const STOP_WAIT_MS = 600;

export interface StageReady {
  readonly loadMs: number;
  readonly mountMs: number;
}

/**
 * Runs one game: loads it, mounts it into a box, starts it, pauses it while the tab is hidden,
 * and, when `ending` turns true, lets the current move land and washes it away. The only place
 * the games meet Angular, so a wave and the lab run exactly the same thing.
 */
@Component({
  selector: 'crest-game-stage',
  imports: [WaveWashComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block h-full w-full overflow-hidden rounded-2xl bg-bg' },
  styles: `
    .layer {
      overscroll-behavior: contain;
      transition:
        transform 1.4s ease-in-out,
        opacity 1.4s ease-in-out,
        filter 1.4s ease-in-out;
    }
    .layer.pushed {
      transform: translateY(-40%);
      opacity: 0;
      filter: blur(4px);
    }
    .layer.pushed.calm {
      transform: none;
      filter: none;
      transition-duration: 250ms;
    }
  `,
  template: `<div
      #layer
      class="layer absolute inset-0"
      [class.pushed]="washing()"
      [class.calm]="calm()"
    ></div>
    <crest-wave-wash [play]="washing()" (done)="washed()" />
    <div class="sr-only" aria-live="polite">{{ live() }}</div>`,
})
export class GameStageComponent {
  readonly game = input.required<GameId>();
  readonly seed = input.required<number>();
  /** Earlier runs of this game the person started. 0 opens the tutorial board with the ghost hand. */
  readonly plays = input(1);
  /** Start (and keep going) while true. */
  readonly running = input(false);
  /** Turns true when time is up or the person is done: stop, wash, then `ended`. */
  readonly ending = input(false);
  /** Hold the game still (the lab's Pause). A hidden tab pauses it too, whatever this says. */
  readonly paused = input(false);
  readonly reducedMotion = input<boolean | undefined>(undefined);

  readonly ready = output<StageReady>();
  readonly finished = output<void>();
  readonly failed = output<Error>();

  protected readonly washing = signal(false);
  protected readonly calm = signal(false);
  protected readonly live = signal('');

  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');
  private readonly loader = inject(GAME_LOADER);
  private readonly prefersReduced = inject(PREFERS_REDUCED_MOTION);

  private instance: Game | null = null;
  private token = 0;
  private started = false;
  private isPaused = false;
  private finishing = false;
  private hasFailed = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    effect(() => {
      const id = this.game();
      const seed = this.seed();
      untracked(() => void this.mount(id, seed));
    });
    effect(() => {
      if (this.running()) untracked(() => this.start());
    });
    effect(() => {
      if (this.ending()) untracked(() => void this.finish());
    });
    effect(() => {
      this.paused();
      untracked(() => this.visibility());
    });

    const onVisibility = (): void => this.visibility();
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      this.token++;
      this.teardown();
      for (const t of this.timers) clearTimeout(t);
      this.timers.clear();
    });
  }

  private reduced(): boolean {
    return this.reducedMotion() ?? this.prefersReduced();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.timers.delete(t);
        resolve();
      }, ms);
      this.timers.add(t);
    });
  }

  private teardown(): void {
    const g = this.instance;
    this.instance = null;
    this.started = false;
    this.isPaused = false;
    if (g) this.safely(() => g.destroy());
  }

  private safely(fn: () => void): boolean {
    try {
      fn();
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }

  private fail(e: unknown): void {
    if (this.hasFailed) return;
    this.hasFailed = true;
    this.token++;
    const g = this.instance;
    this.instance = null;
    try {
      g?.destroy();
    } catch {
      // already failing; there is nothing more to learn from a second error
    }
    this.failed.emit(e instanceof Error ? e : new Error(String(e)));
  }

  private async mount(id: GameId, seed: number): Promise<void> {
    this.teardown();
    const mine = ++this.token;
    this.hasFailed = false;
    this.finishing = false;
    this.washing.set(false);
    this.calm.set(false);
    const t0 = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const factory = await Promise.race([
        this.loader(id),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${id} took too long to load`)),
            LOAD_TIMEOUT_MS,
          );
        }),
      ]);
      clearTimeout(timer);
      if (mine !== this.token) return;
      const loadMs = Date.now() - t0;
      const host = this.layer().nativeElement;
      const game = factory();
      this.instance = game;
      const m0 = Date.now();
      game.mount({
        host,
        seed,
        reducedMotion: this.reduced(),
        plays: this.plays(),
        palette: readPalette(host),
        announce: (text) => this.live.set(text),
      });
      this.ready.emit({ loadMs, mountMs: Date.now() - m0 });
      if (this.running() && !this.finishing) this.start();
      this.visibility();
    } catch (e) {
      clearTimeout(timer);
      if (mine === this.token) this.fail(e);
    }
  }

  /** Show the ghost hand acting out a good next move (the "Show me" button). */
  hint(): void {
    const g = this.instance;
    if (!g || !this.started || this.finishing) return;
    this.safely(() => g.hint());
  }

  /** What the lab reads. Null before a game is mounted. */
  inspect(): GameInspect | null {
    const g = this.instance;
    if (!g) return null;
    try {
      return g.inspect();
    } catch {
      return null;
    }
  }

  private start(): void {
    const g = this.instance;
    if (!g || this.started || this.finishing) return;
    this.started = true;
    this.safely(() => g.start());
  }

  private visibility(): void {
    const g = this.instance;
    if (!g || !this.started || this.finishing) return;
    const hidden = document.visibilityState === 'hidden' || this.paused();
    if (hidden && !this.isPaused) {
      this.isPaused = true;
      this.safely(() => g.pause());
    } else if (!hidden && this.isPaused) {
      this.isPaused = false;
      this.safely(() => g.resume());
    }
  }

  private async finish(): Promise<void> {
    if (this.finishing) return;
    this.finishing = true;
    const g = this.instance;
    if (g) {
      let settled: Promise<void>;
      try {
        settled = g.stop();
      } catch (e) {
        this.fail(e);
        return;
      }
      await Promise.race([settled.catch(() => undefined), this.sleep(STOP_WAIT_MS)]);
    } else {
      this.token++; // a load still in flight is no longer wanted
    }
    this.calm.set(this.reduced());
    this.washing.set(true);
  }

  /** The wash covers the box: the game is gone for good. */
  protected washed(): void {
    if (!this.finishing) return;
    this.teardown();
    this.finished.emit();
  }
}
