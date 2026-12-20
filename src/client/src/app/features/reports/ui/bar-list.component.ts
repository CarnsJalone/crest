import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ItemRate } from '../../../core/api/models';

/** Horizontal bars: how often each swell or break came up, and how often that wave was ridden out. */
@Component({
  selector: 'crest-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ul class="flex flex-col gap-4">
    @for (i of items(); track i.id) {
      <li class="flex flex-col gap-1">
        <div class="flex items-baseline justify-between gap-3">
          <span class="font-medium">{{ i.name }}</span>
          <span class="text-sm text-muted tabular-nums">
            {{ i.count }} {{ i.count === 1 ? 'time' : 'times' }}
            @if (i.rate !== null) {
              · rode it out {{ percent(i.rate) }}%
            }
          </span>
        </div>
        <div class="h-3 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <div
            class="h-full rounded-full bg-primary"
            [style.width.%]="(i.count / max()) * 100"
          ></div>
        </div>
      </li>
    }
  </ul>`,
})
export class BarListComponent {
  readonly items = input.required<ItemRate[]>();
  protected readonly max = computed(() => Math.max(1, ...this.items().map((i) => i.count)));
  protected percent = (rate: number) => Math.round(rate * 100);
}
