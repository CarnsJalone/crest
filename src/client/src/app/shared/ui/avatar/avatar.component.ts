import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initials } from './initials';

/** A person's initials in a circle. Decorative: the link around it carries the name. */
@Component({
  selector: 'crest-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm leading-[17px] font-semibold text-on-primary',
    'aria-hidden': 'true',
  },
  template: `{{ letters() }}`,
})
export class AvatarComponent {
  readonly name = input.required<string>();
  protected readonly letters = computed(() => initials(this.name()));
}
