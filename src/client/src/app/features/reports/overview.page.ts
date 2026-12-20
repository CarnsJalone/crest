import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ApiClient } from '../../core/api/api-client';
import { ThemeService } from '../../core/theme.service';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import {
  outcomesTable,
  outcomesTotal,
  toOutcomesChart,
  toTrendChart,
  trendTable,
} from './chart-data';
import { ReportsStore } from './reports.store';
import { ChartComponent } from './ui/chart.component';

@Component({
  selector: 'crest-overview-page',
  imports: [AlertComponent, ChartComponent, EmptyStateComponent, StatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  template: `@if (summary.error() || trend.error() || outcomes.error()) {
      <crest-alert message="We couldn't load your reports. Try again in a moment." />
    }
    @if (summary.value(); as s) {
      <div class="grid grid-cols-2 gap-3">
        <crest-stat [value]="s.waves_ridden_total" label="waves ridden, all time" />
        <crest-stat [value]="s.waves_ridden_week" label="waves ridden this week" />
      </div>
      @if (s.range.cravings + s.range.checkins === 0) {
        <crest-empty-state />
      } @else {
        <div class="grid grid-cols-3 gap-3">
          <crest-stat [value]="s.range.cravings" label="cravings" tone="plain" />
          <crest-stat [value]="s.range.ridden" label="ridden out" tone="plain" />
          <crest-stat [value]="s.range.checkins" label="check-ins" tone="plain" />
        </div>
        @if (trendChart(); as c) {
          <section class="flex flex-col gap-3">
            <h2 class="text-xl">Over time</h2>
            <crest-chart
              label="Waves ridden and slips over time"
              [config]="c.config"
              [table]="c.table"
            />
          </section>
        }
        @if (outcomesChart(); as c) {
          <section class="flex flex-col gap-3">
            <h2 class="text-xl">How waves ended</h2>
            <crest-chart label="How waves ended" [config]="c.config" [table]="c.table" />
          </section>
        }
      }
      @if (s.days_since_last_slip !== null) {
        <p class="text-sm text-muted">
          {{ s.days_since_last_slip }} {{ s.days_since_last_slip === 1 ? 'day' : 'days' }} since the
          last slip. It's only a number; the waves you ride are what count.
        </p>
      }
    }`,
})
export class OverviewPage {
  private readonly api = inject(ApiClient);
  private readonly store = inject(ReportsStore);
  private readonly theme = inject(ThemeService);

  protected readonly summary = this.store.load((q) => this.api.summary(q));
  protected readonly trend = this.store.load((q, b) => this.api.trend(q, b));
  protected readonly outcomes = this.store.load((q) => this.api.outcomes(q));

  protected readonly trendChart = computed(() => {
    const t = this.trend.value();
    return t ? { config: toTrendChart(t, this.theme.palette()), table: trendTable(t) } : null;
  });
  protected readonly outcomesChart = computed(() => {
    const o = this.outcomes.value();
    return o && outcomesTotal(o) > 0
      ? { config: toOutcomesChart(o, this.theme.palette()), table: outcomesTable(o) }
      : null;
  });
}
