import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { BreakDetail, GameId } from '../../../core/api/models';
import { GAMES } from '../../../games/registry';
import { seedFrom } from '../../../games/kit/rng';
import { GameStageComponent } from '../../../games/stage/game-stage.component';
import { BREAK_HOST } from './break-host';

/**
 * A game break. Before it starts: what is coming. While it runs: the game fills the page, a quiet
 * line shows the time left (the page draws it), and the game ends itself when the time is up (a
 * wave washes it away) or when the person is done. If the game cannot load, the page's own timer
 * and Done come back, so a wave is never lost to a broken game.
 */
@Component({
  selector: 'crest-game-break',
  imports: [GameStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (!running()) {
      @if (pinned(); as g) {
        <p class="font-serif text-xl">{{ g.title }}</p>
        <p class="text-muted">{{ g.howTo }}</p>
      } @else {
        <p class="text-lg">A different game each time.</p>
      }
      <p class="text-muted">About {{ minutes() }} {{ minutes() === 1 ? 'minute' : 'minutes' }}.</p>
    } @else if (playing(); as p) {
      <p class="text-sm text-muted">
        <span class="font-serif text-base text-ink">{{ p.info.title }}</span>
        {{ p.info.howTo }}
      </p>
      <div class="w-full" style="height: clamp(280px, calc(100dvh - 22rem), 125vw)">
        <crest-game-stage
          [game]="p.id"
          [seed]="p.seed"
          [running]="true"
          [ending]="ending()"
          (finished)="over()"
          (failed)="failed.set(true)"
        />
      </div>
    } @else {
      <p class="text-center text-lg" role="status">
        This game didn't load. Your timer is still running: breathe slowly until it ends.
      </p>
    }`,
})
export class GameBreakView {
  readonly detail = input.required<BreakDetail>();
  readonly running = input(false);
  private readonly host = inject(BREAK_HOST);

  protected readonly failed = signal(false);
  protected readonly ending = signal(false);
  private readonly visible = signal(document.visibilityState === 'visible');
  private finishedOnce = false;

  protected readonly minutes = computed(() => this.detail().chosen.minutes);
  protected readonly pinned = computed(() => {
    const games = this.detail().chosen.games;
    return games.length === 1 ? GAMES[games[0] as GameId] : null;
  });

  /** The game this run plays, or null when the server named none we know (or it failed). */
  protected readonly playing = computed(() => {
    const run = this.host.run();
    const id = run?.game;
    if (!run || !id || !(id in GAMES) || this.failed()) return null;
    return { id, info: GAMES[id], seed: seedFrom(run.id) };
  });

  constructor() {
    // Pressing Play is then instant: the candidates are tiny chunks.
    effect(() => {
      const games = this.detail().chosen.games;
      const ids = (games.length ? games : Object.keys(GAMES)) as GameId[];
      untracked(() => {
        for (const id of ids) void GAMES[id].load().catch(() => undefined);
      });
    });

    // While it runs and plays, the game owns the page; otherwise the page's own controls stay.
    effect(() => {
      const on = this.running() && this.playing() !== null;
      const label = this.detail().chosen.done_label;
      untracked(() => {
        this.host.immersive.set(on);
        this.host.primary.set(
          on
            ? {
                label,
                icon: 'check',
                disabled: this.ending(),
                run: () => this.ending.set(true),
              }
            : null,
        );
      });
    });

    // Time is up and the page is on screen: wash it away. A tab hidden at time up waits.
    effect(() => {
      if (this.running() && this.host.phase() === 'over' && this.visible()) {
        untracked(() => this.ending.set(true));
      }
    });

    const onVisible = () => this.visible.set(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisible);
      this.host.immersive.set(false);
    });
  }

  protected over(): void {
    if (this.finishedOnce) return;
    this.finishedOnce = true;
    void this.host.finish();
  }
}
