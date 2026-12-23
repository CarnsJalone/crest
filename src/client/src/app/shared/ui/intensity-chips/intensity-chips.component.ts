import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { ClearButtonComponent } from '../clear-button/clear-button.component';

let next = 0;

/** 1-10 as big chips (a radio group), not a thin slider. Optional groups can be cleared. */
@Component({
  selector: 'crest-intensity-chips',
  imports: [ClearButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<fieldset class="flex flex-col gap-3" [attr.aria-describedby]="id + '-scale'">
    <legend class="mb-3 font-semibold">{{ legend() }}</legend>
    <div class="grid grid-cols-5 gap-2">
      @for (n of levels; track n) {
        <label
          class="tap relative flex cursor-pointer items-center justify-center rounded-xl border border-line-strong bg-surface text-lg font-semibold has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
        >
          <input
            type="radio"
            class="sr-only"
            [name]="id"
            [value]="n"
            [checked]="value() === n"
            (change)="value.set(n)"
          />{{ n }}
        </label>
      }
    </div>
    <div [id]="id + '-scale'" class="flex justify-between text-sm text-muted">
      <span>1 is barely there</span><span>10 is overwhelming</span>
    </div>
    @if (clear() === 'inline') {
      <crest-clear-button
        label="Clear rating"
        [active]="value() !== null"
        (cleared)="value.set(null)"
      />
    }
  </fieldset>`,
})
export class IntensityChipsComponent {
  readonly legend = input('How strong is it?');
  readonly value = model<number | null>(null);
  /** `inline`: a right-aligned Clear under the scale. `none`: the page places its own. */
  readonly clear = input<'inline' | 'none'>('inline');
  protected readonly levels = Array.from({ length: 10 }, (_, i) => i + 1);
  protected readonly id = `crest-intensity-${next++}`;
}
