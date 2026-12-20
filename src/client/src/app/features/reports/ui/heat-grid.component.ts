import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { HeatCell, HeatData } from '../chart-data';

/**
 * A grid of counts. Every cell prints its number (colour is only a hint), and a tap shows the
 * full sentence below. It scrolls inside its own box, never the page.
 */
@Component({
  selector: 'crest-heat-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `<div
      class="overflow-x-auto rounded-2xl border border-line bg-surface p-2"
      role="group"
      [attr.aria-label]="label()"
    >
      <div class="grid w-max gap-1" [style.grid-template-columns]="cols()">
        <span></span>
        @for (c of data().columns; track $index) {
          <span class="text-center text-xs text-muted">{{ c }}</span>
        }
        @for (row of data().rows; track row.label) {
          <span class="flex items-center pr-2 text-xs text-muted">{{ row.label }}</span>
          @for (cell of row.cells; track cell.key) {
            @if (cell.blank) {
              <span></span>
            } @else {
              <button
                type="button"
                class="tap rounded-lg text-sm tabular-nums text-ink"
                [style.background-color]="shade(cell)"
                [attr.aria-label]="cell.detail"
                [attr.aria-pressed]="picked() === cell.key"
                [class.outline-2]="picked() === cell.key"
                [class.outline-ink]="picked() === cell.key"
                (click)="pick(cell)"
              >
                {{ cell.value || '' }}
              </button>
            }
          }
        }
      </div>
    </div>
    <p class="min-h-6 text-sm text-muted" aria-live="polite">
      {{ detail() || 'Tap a square for details.' }}
    </p>`,
})
export class HeatGridComponent {
  readonly data = input.required<HeatData>();
  readonly label = input.required<string>();

  protected readonly picked = signal<string | null>(null);
  protected readonly detail = signal('');
  private readonly max = computed(() =>
    Math.max(1, ...this.data().rows.flatMap((r) => r.cells.map((c) => c.value))),
  );
  protected readonly cols = computed(
    () => `auto repeat(${this.data().columns.length}, minmax(3rem, 3rem))`,
  );

  /** Capped at 40% so the printed number stays readable in both themes. */
  protected shade(c: HeatCell): string {
    const pct = c.value ? 10 + (30 * c.value) / this.max() : 0;
    return `color-mix(in srgb, var(--primary) ${pct}%, var(--raised))`;
  }

  protected pick(c: HeatCell): void {
    this.picked.set(c.key);
    this.detail.set(c.detail);
  }
}
