import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Comparison, EasedBreak } from '../../../core/api/models';
import { ReportBarComponent } from '../../../shared/ui/report-bar/report-bar.component';
import { comparisonWords } from '../words';
import { CARD } from './card';
import { SuggestFirstComponent } from './suggest-first.component';

/** The last four weeks beside an earlier four: how strong waves start. */
@Component({
  selector: 'crest-comparison-card',
  imports: [ReportBarComponent, SuggestFirstComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">{{ words().title }}</h2>
    <p>{{ words().sentence }}</p>
    <crest-report-bar
      [label]="words().fromLabel"
      [value]="outOfTen(c().from.avg)"
      [fill]="c().from.avg / 10"
      tone="quiet"
    />
    <crest-report-bar
      label="Last four weeks"
      [value]="outOfTen(c().to.avg)"
      [fill]="c().to.avg / 10"
    />
    <p class="text-sm text-muted">From {{ c().from.n }} and {{ c().to.n }} rated waves.</p>
    @if (c().kind === 'rougher') {
      @if (suggestion(); as s) {
        <p>Waves come and go in size. {{ s.name }} has eased yours most.</p>
        <crest-suggest-first [breakId]="s.id" [isFirst]="s.is_first" />
      } @else {
        <p>Waves come and go in size.</p>
      }
    }`,
})
export class ComparisonCardComponent {
  readonly c = input.required<Comparison>();
  readonly suggestion = input<EasedBreak | null>(null);
  protected readonly words = computed(() => comparisonWords(this.c()));
  protected readonly outOfTen = (avg: number) => `${avg.toFixed(1)} out of 10`;
}
