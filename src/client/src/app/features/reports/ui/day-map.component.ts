import {
  ChangeDetectionStrategy,
  Component,
  afterRenderEffect,
  computed,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import type { DayCount } from '../../../core/api/models';
import { CELL, GAP, buildMap, dots, level, longName, move, nearest, shortText } from './day-map';
import type { Spot } from './day-map';

/** Written out so Tailwind finds each class. 0 is raised; 1 to 4 are primary at 25 to 100 %. */
const FILLS = [
  'bg-raised',
  'bg-[color-mix(in_srgb,var(--primary)_25%,var(--surface))]',
  'bg-[color-mix(in_srgb,var(--primary)_50%,var(--surface))]',
  'bg-[color-mix(in_srgb,var(--primary)_75%,var(--surface))]',
  'bg-primary',
];

/**
 * One square a day, weeks across and Monday on top. The shade is waves ridden; each slip is a
 * dot, and never changes the shade. One tab stop: the arrows pick a day, and a tap anywhere picks
 * the nearest one, so small squares are easy to hit. It opens at the newest end.
 */
@Component({
  selector: 'crest-day-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  // As many whole weeks as there is room for (15 at most on phones, 25 wider), so none shows in part.
  styles: `
    .room {
      container-type: inline-size;
    }
    .weeks {
      max-width: min(304px, calc(round(down, 100cqw - 4px, 20px) + 4px));
    }
    @media (min-width: 64rem) {
      .weeks {
        max-width: min(504px, calc(round(down, 100cqw - 4px, 20px) + 4px));
      }
    }
  `,
  template: `<div class="flex">
      <div class="flex w-7 shrink-0 flex-col gap-0.75 pt-5.5 text-xs text-muted" aria-hidden="true">
        @for (label of rowLabels; track $index) {
          <span class="flex h-4.25 items-center">{{ label }}</span>
        }
      </div>
      <!-- The padding keeps the focus and picked rings inside the scroller. -->
      <div class="room -m-1 min-w-0 flex-1">
        <div
          #scroller
          class="weeks overflow-x-auto p-1"
          (scroll)="scrolled.set(scroller.scrollLeft)"
        >
          <div
            class="relative h-4.5 text-xs text-muted"
            aria-hidden="true"
            [style.width.px]="width()"
          >
            @for (m of map().months; track m.column) {
              <!-- A name scrolled partly out of sight would read as another word: hide it. -->
              <span
                class="absolute top-0 whitespace-nowrap"
                [class.invisible]="m.column * pitch + 4 < scrolled()"
                [style.left.px]="m.column * pitch"
                >{{ m.label }}</span
              >
            }
          </div>
          <!-- The keys are handled here; the one focusable square is inside. -->
          <!-- eslint-disable-next-line @angular-eslint/template/interactive-supports-focus -->
          <div
            role="grid"
            aria-label="Day by day"
            class="mt-1 flex w-max cursor-pointer flex-col gap-0.75"
            (click)="tap($event)"
            (keydown)="key($event)"
          >
            @for (row of rows(); track $index; let day = $index) {
              <div role="row" class="flex gap-0.75">
                @for (cell of row; track $index; let week = $index) {
                  @if (cell) {
                    <div
                      role="gridcell"
                      class="flex size-4.25 items-center justify-center gap-px rounded-sm forced-colors:border"
                      [class]="
                        fill(cell.ridden) + (isPicked(week, day) ? ' outline-2 outline-ink' : '')
                      "
                      [attr.tabindex]="isStop(week, day) ? 0 : -1"
                      [attr.aria-label]="name(cell)"
                      [attr.aria-selected]="isPicked(week, day)"
                      [attr.data-spot]="week + '-' + day"
                      [attr.data-date]="cell.date"
                    >
                      @for (dot of marks(cell.slipped); track $index) {
                        <span
                          class="size-0 rounded-full border-2"
                          [class]="level(cell.ridden) >= 3 ? 'border-on-primary' : 'border-ink'"
                        ></span>
                      }
                    </div>
                  } @else {
                    <div role="gridcell" class="size-4.25"></div>
                  }
                }
              </div>
            }
          </div>
        </div>
      </div>
    </div>
    <div class="flex flex-col gap-2 text-sm text-muted lg:flex-row lg:items-center lg:gap-4">
      <p class="flex flex-wrap items-center gap-1">
        <span class="mr-1">Fewer</span>
        @for (f of fills; track $index) {
          <span class="size-4.25 rounded-sm forced-colors:border" [class]="f" aria-hidden="true">
          </span>
        }
        <span class="ml-1">More waves ridden</span>
      </p>
      <p class="flex items-center gap-2">
        <span
          class="flex size-4.25 items-center justify-center rounded-sm bg-raised forced-colors:border"
          aria-hidden="true"
          ><span class="size-0 rounded-full border-2 border-ink"></span
        ></span>
        A mark is a slip
      </p>
    </div>
    <p class="min-h-6 text-sm text-muted" aria-live="polite">{{ detail() }}</p>`,
})
export class DayMapComponent {
  readonly days = input.required<readonly DayCount[]>();

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  protected readonly fills = FILLS;
  protected readonly pitch = CELL + GAP;
  protected readonly rowLabels = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
  protected readonly level = level;
  protected readonly name = (d: DayCount) => longName(d);
  protected readonly fill = (ridden: number) => FILLS[level(ridden)]!;
  protected readonly marks = (slipped: number) => Array<null>(dots(slipped)).fill(null);

  protected readonly map = computed(() => buildMap(this.days()));
  protected readonly width = computed(() => this.map().weeks.length * this.pitch - GAP);
  /** The map turned on its side: a grid row is a weekday across the weeks. */
  protected readonly rows = computed(() =>
    Array.from({ length: 7 }, (_, day) => this.map().weeks.map((week) => week[day] ?? null)),
  );

  protected readonly picked = signal<Spot | null>(null);
  /** How far the weeks are scrolled, in px. */
  protected readonly scrolled = signal(0);
  /** The one square Tab reaches: the picked one, else the newest day. */
  private readonly stop = linkedSignal<Spot | null>(() => {
    const picked = this.picked();
    if (picked) return picked;
    const weeks = this.map().weeks;
    const week = weeks.length - 1;
    const day = (weeks[week]?.filter(Boolean).length ?? 0) - 1;
    return day < 0 ? null : { week, day };
  });

  protected readonly detail = computed(() => {
    const at = this.picked();
    const day = at && this.map().weeks[at.week]?.[at.day];
    return day ? shortText(day) : 'Tap a day for details.';
  });

  constructor() {
    // Open at the newest end, and again if the days change.
    afterRenderEffect(() => {
      this.map();
      const el = this.scroller().nativeElement;
      el.scrollLeft = el.scrollWidth;
      this.scrolled.set(el.scrollLeft);
    });
  }

  protected isPicked(week: number, day: number): boolean {
    const at = this.picked();
    return at?.week === week && at.day === day;
  }

  protected isStop(week: number, day: number): boolean {
    const at = this.stop();
    return at?.week === week && at.day === day;
  }

  protected tap(event: MouseEvent): void {
    const grid = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // A click made by a keyboard or a screen reader carries no position: use its square.
    const spot =
      event.detail === 0
        ? this.spotOf(event.target)
        : nearest(this.map(), event.clientX - grid.left, event.clientY - grid.top);
    if (spot) this.pick(event.currentTarget as HTMLElement, spot);
  }

  protected key(event: KeyboardEvent): void {
    const from = this.spotOf(event.target);
    if (!from) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' '];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    this.pick(event.currentTarget as HTMLElement, move(this.map(), from, event.key));
  }

  private spotOf(target: EventTarget | null): Spot | null {
    const at = (target as HTMLElement | null)?.closest?.('[data-spot]')?.getAttribute('data-spot');
    if (!at) return null;
    const [week = 0, day = 0] = at.split('-').map(Number);
    return { week, day };
  }

  private pick(grid: HTMLElement, spot: Spot): void {
    this.picked.set(spot);
    grid.querySelector<HTMLElement>(`[data-spot="${spot.week}-${spot.day}"]`)?.focus();
  }
}
