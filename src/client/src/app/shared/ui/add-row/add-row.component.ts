import { ChangeDetectionStrategy, Component } from '@angular/core';
import { registerIcons } from '../icon/icon-registry';
import { IconComponent } from '../icon/icon.component';
import { KIT_ICONS } from '../icon/kit-icons';

/** The last row of a panel, adding to it: `<button crest-add-row>Add a break</button>`. */
@Component({
  selector: 'a[crest-add-row], button[crest-add-row]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex min-h-14 w-full items-center gap-3 px-4 text-left font-semibold text-primary @xl:px-6 hover:bg-raised select-none disabled:opacity-50',
  },
  template: `<crest-icon name="plus" [size]="20" /><span><ng-content /></span>`,
})
export class AddRowComponent {
  constructor() {
    registerIcons(KIT_ICONS);
  }
}
