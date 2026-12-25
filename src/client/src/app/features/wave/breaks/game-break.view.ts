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
  viewChild,
} from '@angular/core';
import type { BreakDetail, GameId } from '../../../core/api/models';
import type { GameInfo } from '../../../games/contract';
import { GAMES } from '../../../games/registry';
import { seedFrom } from '../../../games/kit/rng';
import { GameStageComponent } from '../../../games/stage/game-stage.component';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { BREAK_HOST } from './break-host';

/**
 * A game break. Before it starts: what is coming. While it runs: the game fills the page, a quiet
 * line shows the time left (the page draws it), and the game ends itself when the time is up (a
 * wave washes it away) or when the person is done. If the game cannot load, the page's own timer
 * and Done come back, so a wave is never lost to a broken game.
 */
@Component({
  selector: 'crest-game-break',
  imports: [ButtonComponent, GameStageComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'empty:hidden' },
  template: `@if (!running()) {
      @if (pinned(); as g) {
        <p class="font-serif text-xl">{{ g.title }}</p>
        <p class="text-ink">{{ g.goal }}</p>
        <p class="text-muted">{{ g.seeIt }}</p>
        <p class="text-sm text-muted">{{ controls(g) }}</p>
      } @else {
        <p class="text-lg">A different game each time. Each one shows you how.</p>
      }
      <p class="text-muted">About {{ minutes() }} {{ minutes() === 1 ? 'minute' : 'minutes' }}.</p>
    } @else if (playing(); as p) {
      <div class="flex items-center gap-2">
        <p class="min-w-0 flex-1 text-sm text-muted">
          <span class="font-serif text-base text-ink">{{ p.info.title }}</span>
          {{ p.info.goal }}
        </p>
        <button
          type="button"
          class="tap inline-flex shrink-0 items-center justify-center rounded-full border border-line text-ink"
          style="min-width: 44px; min-height: 44px"
          aria-label="How to play"
          [attr.aria-expanded]="help()"
          (click)="help.set(!help())"
        >
          <crest-icon name="circle-help" [size]="22" />
        </button>
      </div>
      @if (help()) {
        <section class="tide-list wave-rule gap-1 pb-5 text-sm" aria-label="How to play">
          <p>{{ p.info.goal }}</p>
          <p class="mt-1 text-muted">{{ p.info.seeIt }}</p>
          <p class="mt-1 text-muted">{{ controls(p.info) }}</p>
          <button crest-button variant="secondary" class="mt-3" icon="play" (click)="showMe()">
            Show me
          </button>
        </section>
      }
      <!-- A capsize break has a line above its title and it comes out of the stage. -->
      <div
        class="w-full"
        style="height: clamp(280px, calc(100dvh - var(--stage-chrome)), 125vw)"
        [style.--stage-chrome]="host.run()?.pick === 'capsize' ? '30rem' : '28rem'"
      >
        <crest-game-stage
          [game]="p.id"
          [seed]="p.seed"
          [plays]="p.plays"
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
  protected readonly host = inject(BREAK_HOST);

  private readonly stage = viewChild(GameStageComponent);
  protected readonly help = signal(false);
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
    return { id, info: GAMES[id], seed: seedFrom(run.id), plays: run.game_plays ?? 1 };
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

  /** The controls that fit the device: touch on a phone, keys on a desktop, both on a hybrid. */
  protected controls(info: GameInfo): string {
    const touch = matchMedia('(pointer: coarse)').matches;
    const fine = matchMedia('(pointer: fine)').matches;
    if (touch && !fine) return info.controls.touch;
    if (fine && !touch) return `${info.controls.keys} ${info.controls.touch}`;
    return `${info.controls.touch} ${info.controls.keys}`;
  }

  /** The ghost hand acts out a good next move, and the how-to folds away. */
  protected showMe(): void {
    this.help.set(false);
    this.stage()?.hint();
  }

  protected over(): void {
    if (this.finishedOnce) return;
    this.finishedOnce = true;
    void this.host.finish();
  }
}
