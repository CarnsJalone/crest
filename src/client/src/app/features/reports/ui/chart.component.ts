import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  ArcElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import type { ElementRef } from '@angular/core';
import { PREFERS_REDUCED_MOTION } from '../../../core/tokens';
import type { AnyChart, TableData } from '../chart-data';

// Only what the reports use, so the lazy chunk stays small.
Chart.register(
  ArcElement,
  CategoryScale,
  DoughnutController,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
);

/**
 * A Chart.js canvas plus the same numbers as a table. The table is the accessible version
 * (a canvas is a picture), and anyone can flip to it.
 */
@Component({
  selector: 'crest-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `<div class="relative h-64 w-full" [class.hidden]="asTable()">
      <canvas #canvas role="img" [attr.aria-label]="label()"></canvas>
    </div>
    @if (asTable()) {
      <div class="overflow-x-auto rounded-xl border border-line">
        <table class="w-full text-left text-sm">
          <caption class="sr-only">
            {{
              label()
            }}
          </caption>
          <thead class="bg-raised">
            <tr>
              @for (h of table().head; track h) {
                <th scope="col" class="px-3 py-2 font-semibold">{{ h }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of table().rows; track $index) {
              <tr class="border-t border-line">
                @for (cell of row; track $index) {
                  <td class="px-3 py-2 tabular-nums">{{ cell }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    <button
      type="button"
      class="tap w-fit self-start rounded-xl px-3 text-muted underline underline-offset-4"
      [attr.aria-pressed]="asTable()"
      (click)="asTable.set(!asTable())"
    >
      {{ asTable() ? 'View as chart' : 'View as table' }}
    </button>`,
})
export class ChartComponent {
  readonly config = input.required<AnyChart>();
  readonly table = input.required<TableData>();
  readonly label = input.required<string>();

  protected readonly asTable = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly reduced = inject(PREFERS_REDUCED_MOTION);
  private chart: Chart | null = null;

  constructor() {
    effect(() => {
      const config = this.config();
      const el = this.canvas().nativeElement;
      untracked(() => {
        this.chart?.destroy();
        this.chart = new Chart(el, {
          ...config,
          options: { ...config.options, ...(this.reduced() ? { animation: false } : {}) },
        } as ChartConfiguration);
      });
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }
}
