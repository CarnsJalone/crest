import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Patterns } from '../../../core/api/models';
import { ReportBarComponent } from '../../../shared/ui/report-bar/report-bar.component';
import { CARD } from './card';

const SHOWN = 6;

/** What stirs the waves up, most first. */
@Component({
  selector: 'crest-swells-card',
  imports: [ReportBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">
      {{ p().top_swell ? 'One swell comes up most' : 'No one swell stands out' }}
    </h2>
    @if (p().top_swell; as top) {
      <p>{{ top.name }} stirred up {{ top.count }} of them.</p>
    }
    @for (s of shown(); track s.id) {
      <crest-report-bar
        [label]="s.name"
        [value]="'' + s.count"
        [fill]="s.count / most()"
        [tone]="s.id === p().top_swell?.id ? 'now' : 'quiet'"
      />
    }`,
})
export class SwellsCardComponent {
  readonly p = input.required<Patterns>();
  protected readonly shown = computed(() => this.p().swells.slice(0, SHOWN));
  protected readonly most = computed(() => Math.max(1, ...this.p().swells.map((s) => s.count)));
}
