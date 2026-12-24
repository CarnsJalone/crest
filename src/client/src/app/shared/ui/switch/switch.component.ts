import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  model,
  output,
} from '@angular/core';
import { RowContext } from '../row/row-context';

/**
 * An on/off setting with its label; the whole row is the tap target. `bare` is the toggle alone, for
 * a `crest-row`: it never flips itself, it only asks (`asked`), and shows what it is given.
 */
@Component({
  selector: 'crest-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<button
    type="button"
    role="switch"
    class="tap flex items-center gap-4 text-left disabled:opacity-50"
    [class]="
      bare()
        ? 'justify-center rounded-full'
        : 'w-full justify-between rounded-xl border border-line-strong bg-surface px-4 py-2'
    "
    [disabled]="disabled()"
    [attr.id]="bare() && row ? row.controlId : null"
    [attr.aria-label]="bare() && label() ? label() : null"
    [attr.aria-labelledby]="bare() && !label() && row ? row.labelId : null"
    [attr.aria-describedby]="bare() && row ? row.describedBy() : null"
    [attr.aria-checked]="checked()"
    (click)="press()"
  >
    @if (!bare()) {
      <span class="flex flex-col">
        <span class="font-semibold">{{ label() }}</span>
        @if (hint()) {
          <span class="text-sm text-muted">{{ hint() }}</span>
        }
      </span>
    }
    <span
      class="relative h-7 w-12 shrink-0 rounded-full border border-line-strong transition-colors"
      [class]="checked() ? 'bg-primary' : 'bg-raised'"
      aria-hidden="true"
    >
      <span
        class="absolute top-0.5 left-0.5 size-5 rounded-full transition-transform"
        [class]="checked() ? 'translate-x-5 bg-on-primary' : 'bg-ink'"
      ></span>
    </span>
  </button>`,
})
export class SwitchComponent {
  readonly label = input('');
  readonly hint = input('');
  readonly bare = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  readonly checked = model(false);
  /** The value a press asks for. A bare switch leaves it to the page to show it. */
  readonly asked = output<boolean>();
  protected readonly row = inject(RowContext, { optional: true });

  protected press(): void {
    const next = !this.checked();
    if (!this.bare()) this.checked.set(next);
    this.asked.emit(next);
  }
}
