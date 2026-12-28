import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A name, its number, and a bar under them. The numbers are text; the bar only draws them.
 * `now` is the one being talked about, `quiet` what it is compared with.
 */
@Component({
  selector: 'crest-report-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `<div class="flex items-start justify-between gap-4">
      <span class="min-w-0 wrap-break-word">{{ label() }}</span>
      <span class="shrink-0 text-sm text-muted tabular-nums">{{ value() }}</span>
    </div>
    <div class="h-3 overflow-hidden rounded-full bg-raised forced-colors:border" aria-hidden="true">
      <div
        class="h-full rounded-full forced-colors:bg-[CanvasText]"
        [class]="tone() === 'now' ? 'bg-primary' : 'bg-line-strong'"
        [style.width.%]="percent()"
      ></div>
    </div>`,
})
export class ReportBarComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  /** How full the bar is, 0 to 1. */
  readonly fill = input.required<number>();
  readonly tone = input<'now' | 'quiet'>('now');

  protected readonly percent = computed(() => Math.min(Math.max(this.fill(), 0), 1) * 100);
}
