import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ReportOverview } from '../../../core/api/models';
import { shortDate } from '../words';
import { GrowthLineComponent } from './growth-line.component';

/** The headline: waves ridden, all time. It only ever grows. */
@Component({
  selector: 'crest-total-card',
  imports: [GrowthLineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'grid gap-3 rounded-2xl bg-sand p-4 text-on-sand lg:grid-cols-[18rem_minmax(0,1fr)] lg:content-center lg:gap-x-12 lg:p-8',
  },
  template: `<p class="flex flex-wrap items-baseline gap-x-3 lg:self-end">
      <span class="font-serif text-6xl leading-none font-semibold">{{
        o().ridden_total
      }}</span>&ngsp;<span class="text-lg">{{
        o().ridden_total === 1 ? 'wave ridden' : 'waves ridden'
      }}</span>
    </p>
    @if (o().since; as since) {
      <div class="flex flex-col gap-2 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <crest-growth-line [totals]="totals()" />
        <p class="flex justify-between gap-4 text-sm">
          <span>Since {{ date(since) }}</span>
          <span>Today</span>
        </p>
      </div>
    }
    <p class="lg:self-start">
      {{ o().first_days ? 'Every one counts from here on.' : 'Every one still counts.' }}
    </p>`,
})
export class TotalCardComponent {
  readonly o = input.required<ReportOverview>();
  protected readonly totals = computed(() => this.o().growth.map((p) => p.total));
  protected readonly date = (iso: string) => shortDate(iso);
}
