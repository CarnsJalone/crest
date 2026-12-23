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
import type { BreakDetail } from '../../../core/api/models';
import { BREAK_HOST } from './break-host';

/**
 * Read it, or, when it has steps, go through them one at a time. Before the break starts the
 * steps are a preview; once it runs they are shown one by one, with Next on the main button until
 * the last one (then the page's Done button takes over). A step's timer only counts down.
 */
@Component({
  selector: 'crest-guided-break',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'empty:hidden' },
  template: `@if (!running()) {
      @if (steps().length) {
        <ol class="flex list-decimal flex-col gap-2 pl-6">
          @for (s of steps(); track $index) {
            <li>{{ s.text }}</li>
          }
        </ol>
      }
    } @else if (step(); as s) {
      <section class="sandbar flex flex-col gap-3 px-5 pt-7 pb-5" aria-live="polite">
        <p class="text-sm font-medium">Step {{ index() + 1 }} of {{ steps().length }}</p>
        <p class="font-serif text-2xl leading-snug">{{ s.text }}</p>
        @if (s.seconds) {
          <p class="text-lg tabular-nums" aria-hidden="true">{{ left() }}s</p>
        }
      </section>
    }`,
})
export class GuidedBreakView {
  readonly detail = input.required<BreakDetail>();
  readonly running = input(false);
  private readonly host = inject(BREAK_HOST);

  protected readonly steps = computed(() => this.detail().chosen.steps);
  protected readonly index = signal(0);
  protected readonly step = computed(() => this.steps()[this.index()] ?? null);
  protected readonly left = signal(0);

  constructor() {
    // While running, the main button is Next until the last step; then the page shows Done.
    effect(() => {
      const more = this.running() && this.index() < this.steps().length - 1;
      this.host.primary.set(
        more
          ? { label: 'Next', icon: 'chevron-right', run: () => this.index.update((i) => i + 1) }
          : null,
      );
    });

    // A step's timer restarts when the step changes.
    let timer: ReturnType<typeof setInterval> | undefined;
    effect(() => {
      const seconds = this.running() ? (this.step()?.seconds ?? 0) : 0;
      untracked(() => {
        clearInterval(timer);
        this.left.set(seconds);
        if (seconds > 0) {
          timer = setInterval(() => this.left.update((n) => Math.max(0, n - 1)), 1000);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
