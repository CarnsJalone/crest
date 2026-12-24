import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { RowContext } from '../row/row-context';
import { IconComponent } from '../icon/icon.component';

let next = 0;

/**
 * A password input with a show/hide toggle. `autocomplete` says what it is for, so a password
 * manager fills or offers to save it: `current-password` to sign in, `new-password` to choose one.
 */
@Component({
  selector: 'crest-password-field',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `@if (!bare()) {
      <label class="font-semibold" [for]="id">{{ label() }}</label>
    }
    <div class="relative">
      <input
        [id]="bare() && row ? row.controlId : id"
        [disabled]="disabled()"
        [type]="shown() ? 'text' : 'password'"
        maxlength="256"
        enterkeyhint="done"
        autocapitalize="none"
        spellcheck="false"
        [attr.autocomplete]="autocomplete()"
        [class]="
          bare()
            ? 'field w-full pr-14'
            : 'min-h-12 w-full rounded-xl border border-line-strong bg-surface py-3 pr-14 pl-4 text-ink placeholder:text-muted'
        "
        [value]="value()"
        (input)="value.set($any($event.target).value)"
        [attr.aria-invalid]="(bare() && row?.invalid()) || null"
        [attr.aria-describedby]="bare() && row ? row.describedBy() : hint() ? id + '-hint' : null"
      />
      <button
        type="button"
        class="tap absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-xl text-muted"
        [attr.aria-pressed]="shown()"
        (click)="shown.set(!shown())"
      >
        <crest-icon
          [name]="shown() ? 'eye-off' : 'eye'"
          [label]="shown() ? 'Hide password' : 'Show password'"
        />
      </button>
    </div>
    @if (!bare() && hint()) {
      <span class="text-sm text-muted" [id]="id + '-hint'">{{ hint() }}</span>
    }`,
})
export class PasswordFieldComponent {
  readonly label = input('');
  readonly bare = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  protected readonly row = inject(RowContext, { optional: true });
  readonly hint = input('');
  readonly autocomplete = input<'current-password' | 'new-password'>('current-password');
  readonly value = model('');
  protected readonly shown = signal(false);
  protected readonly id = `crest-password-${next++}`;
}
