import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BrandComponent } from '../brand/brand.component';

/**
 * A slim way home for the craving flow: the brand link and nothing else (the flow stays low on
 * exits). Going home is safe, the open wave waits there. Not sticky, so it never eats height.
 */
@Component({
  selector: 'crest-flow-header',
  imports: [BrandComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex h-12 items-center' },
  template: `<crest-brand class="-ml-3" />`,
})
export class FlowHeaderComponent {}
