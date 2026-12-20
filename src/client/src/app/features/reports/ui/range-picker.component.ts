import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RANGES, type RangeKey } from '../range';

/** Segmented choice of how far back the reports look. */
@Component({
  selector: 'crest-range-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" aria-label="Time range" class="flex flex-wrap gap-2">
    @for (r of ranges; track r.key) {
      <button
        type="button"
        class="tap rounded-xl border px-4 text-sm font-semibold"
        [class]="
          value() === r.key
            ? 'border-primary bg-primary text-on-primary'
            : 'border-line-strong bg-surface text-ink'
        "
        [attr.aria-pressed]="value() === r.key"
        (click)="picked.emit(r.key)"
      >
        {{ r.label }}
      </button>
    }
  </div>`,
})
export class RangePickerComponent {
  readonly value = input.required<RangeKey>();
  readonly picked = output<RangeKey>();
  protected readonly ranges = RANGES;
}
