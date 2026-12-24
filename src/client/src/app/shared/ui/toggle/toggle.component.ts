import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface ToggleChoice {
  readonly id: string;
  readonly label: string;
}

let next = 0;

/** Two choices side by side: a radio group underneath. */
@Component({
  selector: 'crest-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<fieldset class="grid grid-cols-2 gap-2">
    <legend class="sr-only">{{ legend() }}</legend>
    @for (c of choices(); track c.id) {
      <label
        class="tap flex cursor-pointer items-center justify-center rounded-xl border px-3 text-center font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
        [class]="
          value() === c.id
            ? 'border-primary bg-primary-soft text-on-primary-soft'
            : 'border-line-strong text-ink'
        "
      >
        <input
          type="radio"
          class="sr-only"
          [name]="name"
          [value]="c.id"
          [checked]="value() === c.id"
          (change)="value.set(c.id)"
        />{{ c.label }}
      </label>
    }
  </fieldset>`,
})
export class ToggleComponent {
  readonly legend = input.required<string>();
  readonly choices = input.required<readonly ToggleChoice[]>();
  readonly value = model.required<string>();
  protected readonly name = `crest-toggle-${next++}`;
}
