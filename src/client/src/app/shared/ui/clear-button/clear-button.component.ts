import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';

/**
 * "Clear" for an optional choice. Its space is always reserved (hidden and inert until there is
 * something to clear), so picking a value never shifts the layout. Right-aligned.
 */
@Component({
  selector: 'crest-clear-button',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex justify-end' },
  template: `<button
    crest-button
    type="button"
    variant="ghost"
    icon="x"
    [class.invisible]="!active()"
    [disabled]="!active()"
    [attr.aria-hidden]="active() ? null : 'true'"
    [attr.aria-label]="label()"
    [attr.tabindex]="active() ? null : -1"
    (click)="cleared.emit()"
  >
    Clear
  </button>`,
})
export class ClearButtonComponent {
  /** True when there is a value to clear. */
  readonly active = input(false);
  /** The accessible name, e.g. "Clear rating". */
  readonly label = input('Clear');
  readonly cleared = output();
}
