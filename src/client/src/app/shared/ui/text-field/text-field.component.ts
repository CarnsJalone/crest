import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

let next = 0;

/** One-line text input: 16px (no iOS zoom), enterkeyhint=done, label always visible. */
@Component({
  selector: 'crest-text-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `<label class="font-semibold" [for]="id">{{ label() }}</label>
    <input
      [id]="id"
      [type]="type()"
      maxlength="2000"
      enterkeyhint="done"
      [attr.autocomplete]="autocomplete()"
      [attr.autocapitalize]="type() === 'text' && autocomplete() === 'off' ? null : 'none'"
      [attr.spellcheck]="autocomplete() === 'off' ? null : 'false'"
      class="min-h-12 rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink placeholder:text-muted"
      [value]="value()"
      (input)="onInput($event)"
      [attr.aria-describedby]="hint() ? id + '-hint' : null"
    />
    @if (hint()) {
      <span class="text-sm text-muted" [id]="id + '-hint'">{{ hint() }}</span>
    }`,
})
export class TextFieldComponent {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly value = model('');
  /** `url` and `email` bring the right phone keyboard. */
  readonly type = input<'text' | 'url' | 'email'>('text');
  /** Off by default (most fields are not for a browser to fill). Use `username` for a sign-in name. */
  readonly autocomplete = input('off');
  protected readonly id = `crest-field-${next++}`;

  protected onInput(e: Event): void {
    this.value.set((e.target as HTMLInputElement).value);
  }
}
