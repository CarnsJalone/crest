import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CARD } from './card';

/** Shown until there are two months to compare. */
@Component({
  selector: 'crest-first-days-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">Waves are often biggest at the start</h2>
    <p>
      The first weeks can feel stronger than the ones before. That is common, and for most people it
      eases over months.
    </p>
    <p class="text-sm text-muted">
      Once two separate months have about eight rated waves each, you will see them side by side
      here.
    </p>`,
})
export class FirstDaysCardComponent {}
