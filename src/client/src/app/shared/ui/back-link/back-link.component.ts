import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'crest-back-link',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a
    [routerLink]="to()"
    class="tap -ml-3 inline-flex w-fit items-center gap-1 rounded-xl px-3 text-muted"
    ><crest-icon name="chevron-left" />{{ label() }}</a
  >`,
})
export class BackLinkComponent {
  readonly to = input.required<string | unknown[]>();
  readonly label = input('Back');
}
