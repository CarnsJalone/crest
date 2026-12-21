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
import { WaveStore } from '../wave.store';
import { BREAK_HOST } from './break-host';

/**
 * Read it and press Done, or, when it has steps, go through them one at a time. A step may have
 * a timer; it only counts down, it never moves you on.
 */
@Component({
  selector: 'crest-guided-break',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (step(); as s) {
    <section class="flex flex-col gap-3 rounded-2xl bg-sand p-5 text-on-sand" aria-live="polite">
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
  private readonly store = inject(WaveStore);
  private readonly host = inject(BREAK_HOST);

  protected readonly steps = computed(() => this.detail().chosen.steps);
  protected readonly index = signal(0);
  protected readonly step = computed(() => this.steps()[this.index()] ?? null);
  protected readonly left = signal(0);

  constructor() {
    // The primary button follows the step: Next until the last one, then Done.
    effect(() => {
      const last = this.index() >= this.steps().length - 1;
      const id = this.detail().chosen.id;
      this.host.primary.set(
        last
          ? { label: 'Done', icon: 'check', run: () => void this.store.leaveBreak(id, 'done') }
          : { label: 'Next', icon: 'chevron-right', run: () => this.index.update((i) => i + 1) },
      );
    });

    // A step's timer restarts when the step changes.
    let timer: ReturnType<typeof setInterval> | undefined;
    effect(() => {
      const seconds = this.step()?.seconds ?? 0;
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
