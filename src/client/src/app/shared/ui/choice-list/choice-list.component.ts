import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { ClearButtonComponent } from '../clear-button/clear-button.component';

export interface Choice {
  id: string;
  label: string;
}

let next = 0;

/** A single choice from a list (radio group) that can be cleared. Rows are tide rows. */
@Component({
  selector: 'crest-choice-list',
  imports: [ClearButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<fieldset class="flex flex-col">
    <legend class="mb-3 font-semibold">{{ legend() }}</legend>
    <div class="tide-list">
      @for (option of options(); track option.id) {
        <label
          class="tap tide-row wave-rule flex cursor-pointer items-center gap-3 px-3 py-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
          [attr.data-lit]="value() === option.id ? '' : null"
        >
          <span class="tide-fill" aria-hidden="true"></span>
          @if (value() === option.id) {
            <span class="tide-crest" aria-hidden="true"></span>
          }
          <input
            type="radio"
            class="size-5 accent-primary"
            [name]="name"
            [value]="option.id"
            [checked]="value() === option.id"
            (change)="value.set(option.id)"
          />
          <span class="tide-heading">{{ option.label }}</span>
        </label>
      }
    </div>
    @if (clear() === 'inline') {
      <crest-clear-button
        class="mt-2"
        label="Clear choice"
        [active]="value() !== null"
        (cleared)="value.set(null)"
      />
    }
  </fieldset>`,
})
export class ChoiceListComponent {
  readonly legend = input.required<string>();
  readonly options = input.required<readonly Choice[]>();
  readonly value = model<string | null>(null);
  /** `inline`: a right-aligned Clear under the list. `none`: the page places its own. */
  readonly clear = input<'inline' | 'none'>('inline');
  protected readonly name = `crest-choice-${next++}`;
}
