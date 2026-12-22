import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Full-width tappable card: the whole card is the target. Long titles wrap, never truncate. */
@Component({
  selector: 'button[crest-option-card], a[crest-option-card]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'tap flex w-full items-start gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm hover:border-primary',
  },
  template: `@if (icon()) {
      <span
        class="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
      >
        <crest-icon [name]="icon()" />
      </span>
    }
    <span class="flex min-w-0 flex-1 flex-col gap-1">
      <span class="text-lg leading-snug font-semibold wrap-break-word">{{ heading() }}</span>
      @if (tag()) {
        <span
          class="w-fit rounded-full bg-primary-soft px-2.5 py-0.5 text-sm font-medium text-on-primary-soft"
          >{{ tag() }}</span
        >
      }
      @if (detail()) {
        <span class="text-muted">{{ detail() }}</span>
      }
    </span>
    <crest-icon name="chevron-right" class="mt-2 text-muted" />`,
})
export class OptionCardComponent {
  readonly heading = input.required<string>();
  readonly detail = input('');
  readonly icon = input('');
  /** A small pill under the heading, e.g. "Tried this wave". */
  readonly tag = input('');
}
