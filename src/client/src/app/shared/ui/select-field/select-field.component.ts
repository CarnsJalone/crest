import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import type { Choice } from '../choice-list/choice-list.component';
import { registerIcons } from '../icon/icon-registry';
import { IconComponent } from '../icon/icon.component';
import { KIT_ICONS } from '../icon/kit-icons';

let next = 0;

/** A labelled native select. The placeholder is its first option, so choosing it clears. */
@Component({
  selector: 'crest-select-field',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<label class="mb-2 block font-semibold" [for]="id">{{ label() }}</label>
    <div class="relative">
      <select
        class="field w-full appearance-none pr-12"
        [id]="id"
        (change)="value.set($any($event.target).value || null)"
      >
        <option value="" [selected]="value() === null">{{ placeholder() }}</option>
        @for (o of options(); track o.id) {
          <option [value]="o.id" [selected]="value() === o.id">{{ o.label }}</option>
        }
      </select>
      <crest-icon name="chevron-down" class="pointer-events-none absolute top-3 right-4" />
    </div>`,
})
export class SelectFieldComponent {
  readonly label = input.required<string>();
  readonly options = input.required<readonly Choice[]>();
  readonly placeholder = input.required<string>();
  readonly value = model<string | null>(null);
  protected readonly id = `crest-select-${next++}`;

  constructor() {
    registerIcons(KIT_ICONS);
  }
}
