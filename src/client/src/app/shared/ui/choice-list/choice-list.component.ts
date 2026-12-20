import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface Choice {
  id: string;
  label: string;
}

let next = 0;

/** A single choice from a list (radio group) that can be cleared. */
@Component({
  selector: 'crest-choice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<fieldset class="flex flex-col gap-2">
    <legend class="mb-3 font-semibold">{{ legend() }}</legend>
    @for (option of options(); track option.id) {
      <label
        class="tap flex cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-surface px-4 py-3 has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
      >
        <input
          type="radio"
          class="size-5 accent-primary"
          [name]="name"
          [value]="option.id"
          [checked]="value() === option.id"
          (change)="value.set(option.id)"
        />{{ option.label }}
      </label>
    }
    @if (value() !== null) {
      <button
        type="button"
        class="tap w-fit self-start rounded-xl px-3 text-muted underline underline-offset-4"
        (click)="value.set(null)"
      >
        Clear
      </button>
    }
  </fieldset>`,
})
export class ChoiceListComponent {
  readonly legend = input.required<string>();
  readonly options = input.required<readonly Choice[]>();
  readonly value = model<string | null>(null);
  protected readonly name = `crest-choice-${next++}`;
}
