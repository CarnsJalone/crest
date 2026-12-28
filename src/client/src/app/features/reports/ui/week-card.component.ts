import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { OpenRowComponent } from '../../../shared/ui/open-row/open-row.component';
import { hourlyHeat } from '../heat-data';
import { HeatGridComponent } from './heat-grid.component';

/** Every wave on a weekday by hour grid, closed until asked for. */
@Component({
  selector: 'crest-week-card',
  imports: [HeatGridComponent, OpenRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container block overflow-hidden rounded-2xl border border-line bg-surface' },
  template: `<h2 class="font-sans">
      <button
        crest-open-row
        type="button"
        label="By weekday and hour"
        hint="Every wave, on a grid."
        [expanded]="open()"
        [attr.aria-expanded]="open()"
        (click)="open.set(!open())"
      ></button>
    </h2>
    @if (open()) {
      <div class="border-t border-line p-3 lg:px-4">
        <crest-heat-grid label="Waves by weekday and hour" [data]="data()" />
      </div>
    }`,
})
export class WeekCardComponent {
  readonly hours = input.required<number[][]>();
  protected readonly open = signal(false);
  protected readonly data = computed(() => hourlyHeat(this.hours()));
}
