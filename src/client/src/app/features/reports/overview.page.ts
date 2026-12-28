import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { ReportsApi } from './reports-api';
import { ReportsStore } from './reports.store';
import { ComparisonCardComponent } from './ui/comparison-card.component';
import { DaysCardComponent } from './ui/days-card.component';
import { FirstDaysCardComponent } from './ui/first-days-card.component';
import { TotalCardComponent } from './ui/total-card.component';

@Component({
  selector: 'crest-overview-page',
  imports: [
    AlertComponent,
    ComparisonCardComponent,
    DaysCardComponent,
    EmptyStateComponent,
    FirstDaysCardComponent,
    TotalCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 lg:gap-6' },
  template: `@if (overview.error() || days.error()) {
      <crest-alert message="We couldn't load your reports. Try again in a moment." />
    }
    @if (store.noWaves()) {
      <crest-empty-state />
    } @else if (overview.hasValue()) {
      @let o = overview.value();
      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <crest-total-card class="lg:col-span-2" [o]="o" />
        @if (o.comparison; as c) {
          <crest-comparison-card [c]="c" [suggestion]="o.suggestion" />
        } @else if (o.first_days) {
          <crest-first-days-card />
        }
        @if (days.hasValue()) {
          <crest-days-card [o]="o" [days]="days.value().days" />
        }
      </div>
    }`,
})
export class OverviewPage {
  private readonly api = inject(ReportsApi);
  protected readonly store = inject(ReportsStore);
  protected readonly overview = rxResource({ stream: () => this.api.overview() });
  protected readonly days = rxResource({ stream: () => this.api.days() });
}
