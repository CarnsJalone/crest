import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ApiClient } from '../../core/api/api-client';
import { ThemeService } from '../../core/theme.service';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import { crestTable, toCrestChart } from './chart-data';
import { ReportsStore } from './reports.store';
import { ChartComponent } from './ui/chart.component';

/** "The crest": how strong a wave felt when it rose and how strong when it passed. */
@Component({
  selector: 'crest-crest-page',
  imports: [AlertComponent, ChartComponent, EmptyStateComponent, StatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  template: `@if (data.error()) {
      <crest-alert message="We couldn't load this report. Try again in a moment." />
    }
    @if (data.value(); as c) {
      @if (c.n === 0) {
        <crest-empty-state
          detail="Rate a wave at the start and again at the end, and you'll see how it eases."
        />
      } @else {
        <div class="grid grid-cols-2 gap-3">
          <crest-stat [value]="c.n" label="waves rated" tone="plain" />
          <crest-stat [value]="drop()" label="average drop" />
        </div>
        @if (chart(); as ch) {
          <crest-chart
            label="Average intensity at the start and the end"
            [config]="ch.config"
            [table]="ch.table"
          />
        }
      }
    }`,
})
export class CrestPage {
  private readonly api = inject(ApiClient);
  private readonly store = inject(ReportsStore);
  private readonly theme = inject(ThemeService);

  protected readonly data = this.store.load((q, b) => this.api.crest(q, b));
  protected readonly drop = computed(() => {
    const c = this.data.value();
    return c?.avg_start != null && c.avg_end != null ? (c.avg_start - c.avg_end).toFixed(1) : '–';
  });
  protected readonly chart = computed(() => {
    const c = this.data.value();
    return c && c.n > 0
      ? { config: toCrestChart(c, this.theme.palette()), table: crestTable(c) }
      : null;
  });
}
