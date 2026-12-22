import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Marks something you made that cannot be used right now until you fix it. */
@Component({
  selector: 'crest-fix-badge',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'inline-flex w-fit items-center gap-1.5 rounded-full bg-coral-soft px-2.5 py-0.5 text-sm font-semibold text-on-coral-soft',
  },
  template: `<crest-icon name="settings" [size]="14" />{{ text() }}`,
})
export class FixBadgeComponent {
  readonly text = input('Needs a fix');
}
