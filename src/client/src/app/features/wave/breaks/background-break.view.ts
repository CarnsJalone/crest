import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { BreakDetail } from '../../../core/api/models';

/**
 * "Go do it": away from the screen. The page owns Start, the countdown, Extend and Done; this
 * only says what the break is and, while it runs, keeps the words warm.
 */
@Component({
  selector: 'crest-background-break',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'empty:hidden' },
  template: `@if (running()) {
      <p class="text-center text-lg">Put the phone down. We'll be here.</p>
    } @else {
      <p class="text-muted">About {{ minutes() }} {{ minutes() === 1 ? 'minute' : 'minutes' }}.</p>
    }`,
})
export class BackgroundBreakView {
  readonly detail = input.required<BreakDetail>();
  readonly running = input(false);
  protected readonly minutes = computed(() => this.detail().chosen.minutes);
}
