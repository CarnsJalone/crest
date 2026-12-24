import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Pick one icon from a list (or none). A radio-like grid of 48px buttons. */
@Component({
  selector: 'crest-icon-picker',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<fieldset class="flex flex-col gap-2 p-4 sm:px-6">
    <legend class="sr-only">{{ label() }}</legend>
    <div class="flex flex-wrap gap-3">
      <button
        type="button"
        class="tap rounded-xl border px-3 text-sm font-semibold"
        [class]="value() === '' ? on : off"
        [attr.aria-pressed]="value() === ''"
        (click)="value.set('')"
      >
        None
      </button>
      @for (name of icons(); track name) {
        <button
          type="button"
          class="tap flex items-center justify-center rounded-xl border"
          [class]="value() === name ? on : off"
          [attr.aria-label]="name"
          [attr.aria-pressed]="value() === name"
          (click)="value.set(name)"
        >
          <crest-icon [name]="name" />
        </button>
      }
    </div>
  </fieldset>`,
})
export class IconPickerComponent {
  readonly label = input('Icon');
  readonly icons = input.required<readonly string[]>();
  readonly value = model('');

  protected readonly on = 'border-primary bg-primary-soft text-on-primary-soft';
  protected readonly off = 'border-line bg-surface text-ink';
}
