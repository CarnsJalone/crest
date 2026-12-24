import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Marks something that comes from the config files and can't be changed in the app. */
@Component({
  selector: 'crest-lock-badge',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': `quiet()
      ? 'inline-flex h-6 w-fit items-center rounded-full bg-raised px-3 text-xs font-medium text-ink'
      : 'inline-flex w-fit items-center gap-1.5 rounded-full border border-line-strong bg-surface px-2.5 py-0.5 text-sm text-ink'`,
  },
  template: `@if (!quiet()) {
      <crest-icon name="lock" [size]="14" />
    }
    {{ text() }}`,
})
export class LockBadgeComponent {
  readonly text = input('From your config files');
  readonly quiet = input(false);
}
