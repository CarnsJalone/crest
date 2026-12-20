import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The page's one h1. Focusable (tabindex -1) so FocusService can move focus here after navigation. */
@Component({
  selector: 'crest-page-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h1 tabindex="-1" class="font-serif text-3xl leading-tight outline-none sm:text-4xl">
    <ng-content />
  </h1>`,
})
export class PageTitleComponent {}
