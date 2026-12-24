import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { registerIcons } from '../icon/icon-registry';
import { IconComponent } from '../icon/icon.component';
import { KIT_ICONS } from '../icon/kit-icons';

/** A row that is all one link or button: `<a crest-open-row>` or `<button crest-open-row>`. */
@Component({
  selector: 'a[crest-open-row], button[crest-open-row]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex min-h-16 w-full items-center gap-4 p-4 text-left @xl:px-6 hover:bg-raised select-none',
  },
  template: `@if (icon()) {
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
      >
        <crest-icon [name]="icon()" />
      </span>
    }
    <span class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-break-word">
      <span class="font-semibold">{{ label() }}</span>
      @if (hint()) {
        <span class="text-sm text-muted">{{ hint() }}</span>
      }
    </span>
    <ng-content />
    <crest-icon
      [name]="expanded() ? 'chevron-down' : 'chevron-right'"
      class="text-muted"
      [size]="20"
    />`,
})
export class OpenRowComponent {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly icon = input('');
  /** For a row that opens something under itself: turns the chevron down. */
  readonly expanded = input(false);

  constructor() {
    registerIcons(KIT_ICONS);
  }
}
