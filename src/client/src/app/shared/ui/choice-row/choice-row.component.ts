import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One choice of a set, in a pop-up: a native radio and its words, the whole row the target. Give
 * the rows of a set the same `name`, inside a `fieldset` with a legend.
 */
@Component({
  selector: 'crest-choice-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<label
    class="tap flex cursor-pointer items-center gap-4 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus sm:px-6"
    [class.bg-primary-soft]="checked()"
  >
    <input
      type="radio"
      class="size-5 shrink-0 accent-primary"
      [name]="name()"
      [value]="value()"
      [checked]="checked()"
      (change)="picked.emit(value())"
    />
    <span class="flex min-w-0 flex-col wrap-break-word">
      <span class="font-semibold">{{ label() }}</span>
      @if (hint()) {
        <span class="text-sm text-muted">{{ hint() }}</span>
      }
    </span>
  </label>`,
})
export class ChoiceRowComponent {
  readonly name = input.required<string>();
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly checked = input(false);
  readonly picked = output<string>();
}
