import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Helps } from '../../../core/api/models';
import { ReportBarComponent } from '../../../shared/ui/report-bar/report-bar.component';
import { aboutPoints, count, fullBar, learningLine } from '../words';
import { CARD } from './card';
import { SuggestFirstComponent } from './suggest-first.component';

/** Breaks with enough rated waves, ranked by the points they usually take off. */
@Component({
  selector: 'crest-eases-card',
  imports: [ReportBarComponent, SuggestFirstComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">{{ title() }}</h2>
    @if (helps().best; as best) {
      <p>{{ best.name }} usually takes about {{ points(best.eases) }} off.</p>
    }
    @for (r of helps().ranked; track r.id) {
      <crest-report-bar [label]="r.name" [value]="value(r)" [fill]="r.eases / full()" />
    }
    @if (helps().learning.length) {
      <p class="text-sm text-muted">{{ learning() }}</p>
    }
    @if (helps().best; as best) {
      <crest-suggest-first [breakId]="best.id" [isFirst]="best.is_first" />
    }`,
})
export class EasesCardComponent {
  readonly helps = input.required<Helps>();
  protected readonly title = computed(() =>
    this.helps().best ? 'One break eases your waves most' : 'No break stands out yet',
  );
  protected readonly full = computed(() => fullBar(this.helps().ranked));
  protected readonly learning = computed(() => learningLine(this.helps().learning));
  protected readonly points = aboutPoints;
  protected value(r: Helps['ranked'][number]): string {
    return r.eases > 0 ? `${r.eases.toFixed(1)} points, ${count(r.n, 'wave')}` : 'about the same';
  }
}
