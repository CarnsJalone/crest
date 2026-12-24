import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** An empty collection, still a row in its panel: one sentence and an optional button. */
@Component({
  selector: 'crest-empty-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col items-start gap-3 p-4 @xl:flex-row @xl:items-center @xl:justify-between @xl:px-6',
  },
  template: `<p class="text-muted">{{ text() }}</p>
    <ng-content />`,
})
export class EmptyRowComponent {
  readonly text = input.required<string>();
}
