import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Sticky thumb-zone action bar; clears the home indicator via safe-area padding. Actions stack
 * full width (thumb reach); with `row` they share one line from `sm` up (the first grows).
 */
@Component({
  selector: 'crest-bottom-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bottom-bar mt-auto block pt-3' },
  template: `<div class="flex flex-col gap-3" [class]="row() ? 'sm:flex-row sm:items-center' : ''">
    <ng-content />
  </div>`,
})
export class BottomBarComponent {
  /** From `sm` up, put the actions in one row instead of a stack. */
  readonly row = input(false);
}
