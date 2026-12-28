import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import type { HeatCell, HeatData } from '../heat-data';

/**
 * A grid of counts. Every cell prints its number (colour is only a hint), and a tap shows the
 * full sentence below. A wide panel holds all the hours. A narrower one scrolls inside its own
 * box, never the page: it opens at the late hours, shows whole columns, and says to slide.
 */
@Component({
  selector: 'crest-heat-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  styles: `
    :host {
      container-type: inline-size;
    }
    .hours {
      display: grid;
      width: max-content;
      gap: 4px;
      /* The day names take up what is left over, so no column shows in part. */
      grid-template-columns: calc(2.5rem + mod(100cqw - 2.75rem, 3.25rem)) repeat(24, 3rem);
    }
    /* Wide enough for 24 columns of 44px, the least a pointer should have to hit. */
    @container (min-width: 71.75rem) {
      .hours {
        width: auto;
        gap: 2px;
        grid-template-columns: 2.5rem repeat(24, minmax(0, 1fr));
      }
      .hours button {
        min-width: 0;
        min-height: 2.5rem;
      }
      @media (pointer: coarse) {
        .hours button {
          min-height: 3rem;
        }
      }
    }
  `,
  template: `<div
      #scroller
      class="overflow-x-auto py-1 pr-1"
      role="group"
      [attr.aria-label]="label()"
    >
      <div class="hours">
        <span class="sticky left-0 bg-surface"></span>
        @for (c of data().columns; track $index) {
          <span class="hour text-center text-xs text-muted">{{ c }}</span>
        }
        @for (row of data().rows; track row.label) {
          <span class="day sticky left-0 z-10 flex items-center bg-surface text-xs text-muted">{{
            row.label
          }}</span>
          @for (cell of row.cells; track cell.key) {
            <button
              type="button"
              class="tap rounded-lg text-sm tabular-nums forced-colors:border"
              data-compact
              [class]="shade(cell)"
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
      </div>
    </div>
    <p class="min-h-6 text-sm text-muted" aria-live="polite">
      @if (detail()) {
        {{ detail() }}
      } @else {
        @if (overflows()) {
          <span>Slide for earlier hours. </span>
        }
        Tap a square for details.
      }
    </p>`,
})
export class HeatGridComponent {
  readonly data = input.required<HeatData>();
  readonly label = input.required<string>();

  protected readonly picked = signal<string | null>(null);
  protected readonly detail = signal('');
  /** Some hours are out of sight. Measured, not guessed from the window's width. */
  protected readonly overflows = signal(false);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly max = computed(() =>
    Math.max(1, ...this.data().rows.flatMap((r) => r.cells.map((c) => c.value))),
  );

  constructor() {
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.scroller().nativeElement;
      const measure = () => {
        const over = el.scrollWidth - el.clientWidth > 1;
        if (over && !this.overflows()) el.scrollLeft = el.scrollWidth;
        this.overflows.set(over);
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return; // jsdom has no layout to watch
      const watch = new ResizeObserver(measure);
      watch.observe(el);
      destroyed.onDestroy(() => watch.disconnect());
    });
  }
  /** Empty, counted, or one of the busiest (outlined and bold). */
  protected shade(c: HeatCell): string {
    if (!c.value) return 'bg-raised text-ink';
    const busy = c.value > 1 && c.value >= this.max() * 0.75;
    return (
      'bg-primary-soft text-on-primary-soft' + (busy ? ' border-2 border-primary font-bold' : '')
    );
  }

  protected pick(c: HeatCell): void {
    this.picked.set(c.key);
    this.detail.set(c.detail);
  }
}
