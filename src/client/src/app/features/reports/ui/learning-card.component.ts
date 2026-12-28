import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { Helps } from '../../../core/api/models';
import { ReportBarComponent } from '../../../shared/ui/report-bar/report-bar.component';
import { CARD } from './card';

const NEEDED = 5;

/** Before any break has enough rated waves: how far each one is. */
@Component({
  selector: 'crest-learning-card',
  imports: [ReportBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">Still learning what helps</h2>
    <p>A break needs about five rated waves before it shows up here.</p>
    @for (l of learning(); track l.id) {
      <crest-report-bar
        [label]="l.name"
        [value]="l.n + ' of ' + needed + ' waves'"
        [fill]="l.n / needed"
        tone="quiet"
      />
    }`,
})
export class LearningCardComponent {
  readonly learning = input.required<Helps['learning']>();
  protected readonly needed = NEEDED;
}
