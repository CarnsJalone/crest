import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ApiClient } from '../../core/api/api-client';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { ReportsStore } from './reports.store';
import { BarListComponent } from './ui/bar-list.component';

@Component({
  selector: 'crest-helps-page',
  imports: [AlertComponent, BarListComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  template: `@if (swells.error() || breaks.error()) {
      <crest-alert message="We couldn't load this report. Try again in a moment." />
    }
    @if (swells.value(); as s) {
      @if (s.items.length === 0 && (breaks.value()?.items?.length ?? 0) === 0) {
        <crest-empty-state />
      } @else {
        <section class="flex flex-col gap-3">
          <h2 class="text-xl">What stirs it up</h2>
          <crest-bar-list [items]="s.items" />
        </section>
        @if (breaks.value(); as b) {
          <section class="flex flex-col gap-3">
            <h2 class="text-xl">What you tried</h2>
            <crest-bar-list [items]="b.items" />
          </section>
        }
      }
    }`,
})
export class HelpsPage {
  private readonly api = inject(ApiClient);
  private readonly store = inject(ReportsStore);

  protected readonly swells = this.store.load((q) => this.api.swellRates(q));
  protected readonly breaks = this.store.load((q) => this.api.breakRates(q));
}
