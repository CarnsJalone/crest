import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  model,
} from '@angular/core';
import { RowContext } from '../row/row-context';

let next = 0;

/**
 * One-line text input: 16px (no iOS zoom), enterkeyhint=done, label always visible. `bare` is the
 * input alone, for a `crest-row`, which supplies its label, hint and problem.
 */
@Component({
  selector: 'crest-text-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `@if (!bare()) {
      <label class="font-semibold" [for]="id">{{ label() }}</label>
    }
    <input
      [id]="bare() && row ? row.controlId : id"
      [type]="type()"
      maxlength="2000"
      enterkeyhint="done"
      [disabled]="disabled()"
      [attr.autocomplete]="autocomplete()"
      [attr.autocapitalize]="type() === 'text' && autocomplete() === 'off' ? null : 'none'"
      [attr.spellcheck]="autocomplete() === 'off' ? null : 'false'"
      [class]="
        bare()
          ? 'field'
          : 'min-h-12 rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink placeholder:text-muted'
      "
      [value]="value()"
      (input)="onInput($event)"
      [attr.aria-label]="bare() && !row ? label() : null"
      [attr.aria-invalid]="(bare() && row?.invalid()) || null"
      [attr.aria-describedby]="bare() && row ? row.describedBy() : hint() ? id + '-hint' : null"
    />
    @if (!bare() && hint()) {
      <span class="text-sm text-muted" [id]="id + '-hint'">{{ hint() }}</span>
    }`,
})
export class TextFieldComponent {
  readonly label = input('');
  readonly hint = input('');
  readonly value = model('');
  /** `url` and `email` bring the right phone keyboard. */
  readonly type = input<'text' | 'url' | 'email'>('text');
  /** Off by default (most fields are not for a browser to fill). Use `username` for a sign-in name. */
  readonly autocomplete = input('off');
  readonly bare = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  protected readonly row = inject(RowContext, { optional: true });
  protected readonly id = `crest-field-${next++}`;

  protected onInput(e: Event): void {
    this.value.set((e.target as HTMLInputElement).value);
  }
}
