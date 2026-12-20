import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Sticky thumb-zone action bar; clears the home indicator via safe-area padding. */
@Component({
  selector: 'crest-bottom-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bottom-bar mt-auto block pt-3' },
  template: `<div class="flex flex-col gap-3"><ng-content /></div>`,
})
export class BottomBarComponent {}
