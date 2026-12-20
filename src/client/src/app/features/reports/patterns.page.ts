import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ApiClient } from '../../core/api/api-client';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { calendarHeat, hasHeat, hourlyHeat } from './chart-data';
import { ReportsStore } from './reports.store';
import { HeatGridComponent } from './ui/heat-grid.component';

@Component({
  selector: 'crest-patterns-page',
  imports: [AlertComponent, EmptyStateComponent, HeatGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  template: `@if (heatmap.error() || hourly.error()) {
      <crest-alert message="We couldn't load your patterns. Try again in a moment." />
    }
    @if (calendar(); as cal) {
      @if (!seen()) {
        <crest-empty-state />
      } @else {
        <section class="flex flex-col gap-3">
          <h2 class="text-xl">Day by day</h2>
          <p class="text-muted">Cravings per day, newest on the right.</p>
          <crest-heat-grid label="Cravings per day" [data]="cal" />
        </section>
        @if (hours(); as h) {
          <section class="flex flex-col gap-3">
            <h2 class="text-xl">Time of day</h2>
            <p class="text-muted">When waves tend to rise, by weekday and hour.</p>
            <crest-heat-grid label="Cravings by weekday and hour" [data]="h" />
          </section>
        }
      }
    }`,
})
export class PatternsPage {
  private readonly api = inject(ApiClient);
  private readonly store = inject(ReportsStore);

  protected readonly heatmap = this.store.load((q) => this.api.heatmap(q));
  protected readonly hourly = this.store.load((q) => this.api.hourly(q));

  protected readonly calendar = computed(() => {
    const h = this.heatmap.value();
    return h ? calendarHeat(h) : null;
  });
  protected readonly hours = computed(() => {
    const h = this.hourly.value();
    return h ? hourlyHeat(h) : null;
  });
  protected readonly seen = computed(() => {
    const c = this.calendar();
    return c !== null && hasHeat(c);
  });
}
