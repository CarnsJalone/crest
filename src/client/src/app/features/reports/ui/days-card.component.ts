import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DayCount, ReportOverview } from '../../../core/api/models';
import { clearDaysSentence, sinceSlip } from '../words';
import { CARD } from './card';
import { DayMapComponent } from './day-map.component';

/** Day by day: how many days had no slip logged, then every day as a square. */
@Component({
  selector: 'crest-days-card',
  imports: [DayMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">Day by day</h2>
    <p>{{ sentence() }}</p>
    <crest-day-map [days]="days()" />
    @if (o().days_since_last_slip !== null) {
      <p class="text-sm">{{ since(o().days_since_last_slip!) }}</p>
    }`,
})
export class DaysCardComponent {
  readonly o = input.required<ReportOverview>();
  readonly days = input.required<readonly DayCount[]>();
  protected readonly sentence = computed(() =>
    clearDaysSentence(this.o().recent, this.o().earlier),
  );
  protected readonly since = sinceSlip;
}
