import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HEIGHT, WIDTH, growthPath } from './growth-path';

/** Waves ridden over time, as a shape only: the number beside it says it. */
@Component({
  selector: 'crest-growth-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `@if (path(); as p) {
    <svg
      class="block h-28 w-full lg:h-36"
      [attr.viewBox]="box"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path [attr.d]="p.area" class="fill-current opacity-15" />
      <path
        [attr.d]="p.line"
        class="fill-none stroke-current"
        stroke-width="3"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  }`,
})
export class GrowthLineComponent {
  readonly totals = input.required<readonly number[]>();
  protected readonly box = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly path = computed(() => growthPath(this.totals()));
}
