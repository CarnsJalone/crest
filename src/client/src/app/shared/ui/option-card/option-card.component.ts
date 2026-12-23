import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/**
 * A tide row: a choice that sits on the page between two wave rules (put rows in a
 * `tide-list`). Choosing fills the row with water from the bottom. The whole row is the target.
 * Long titles wrap, never truncate.
 */
@Component({
  selector: 'button[crest-option-card], a[crest-option-card]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'tap tide-row wave-rule flex w-full items-start gap-4 px-3 text-left disabled:opacity-60 aria-disabled:opacity-60',
    '[class.py-4]': '!compact()',
    '[class.py-3]': 'compact()',
    '[attr.data-lit]': 'lit() ? "" : null',
  },
  template: `<span class="tide-fill" aria-hidden="true"></span>
    @if (lit()) {
      <span class="tide-crest" aria-hidden="true"></span>
    }
    @if (icon()) {
      <crest-icon [name]="icon()" [size]="27" class="mt-0.5 text-primary" />
    }
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span
        class="tide-heading font-serif leading-snug font-medium wrap-break-word"
        [class]="compact() ? 'text-lg' : 'text-xl'"
        >{{ heading() }}</span
      >
      @if (tag()) {
        <span class="flex items-center gap-1 text-sm text-primary">
          <crest-icon name="check" [size]="16" />{{ tag() }}
        </span>
      }
      @if (detail()) {
        <span class="tide-detail" [class.line-clamp-1]="compact()">{{ detail() }}</span>
      }
    </span>`,
})
export class OptionCardComponent {
  readonly heading = input.required<string>();
  readonly detail = input('');
  readonly icon = input('');
  /** A small line under the heading, e.g. "Tried this wave". */
  readonly tag = input('');
  /** Tighter rows with the detail on one line, so a long list fits on screen. */
  readonly compact = input(false);
  /** Shown filled with a crest bar: "the randomizer is here". */
  readonly lit = input(false);
}
