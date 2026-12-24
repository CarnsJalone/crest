import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** One check: a tick or a cross (said aloud too), with the fix under a failing one. */
@Component({
  selector: 'crest-check-row',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex gap-4 p-4 @xl:px-6' },
  template: `<crest-icon
      [name]="ok() ? 'check' : 'x'"
      [class]="ok() ? 'text-primary' : 'text-on-coral-soft'"
      [label]="ok() ? 'OK' : 'Needs a fix'"
    />
    <div class="flex min-w-0 flex-col gap-0.5 wrap-break-word">
      <span class="font-semibold">{{ label() }}</span>
      @if (!ok() && fix()) {
        <span class="text-sm text-muted">{{ fix() }}</span>
      }
    </div>`,
})
export class CheckRowComponent {
  readonly ok = input.required<boolean>();
  readonly label = input.required<string>();
  readonly fix = input('');
}
