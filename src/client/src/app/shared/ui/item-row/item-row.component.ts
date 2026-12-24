import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { registerIcons } from '../icon/icon-registry';
import { IconComponent } from '../icon/icon.component';
import { KIT_ICONS } from '../icon/kit-icons';

const BUTTON =
  'relative z-10 flex h-12 w-11 items-center justify-center text-muted disabled:opacity-40';

/** Shape's row: tile, title, badge, detail, up and down, remove, and a way in. */
@Component({
  selector: 'crest-item-row',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<div
    class="relative flex items-center gap-3 py-3"
    [class]="roomy() ? 'px-4 @xl:px-6' : 'px-4'"
    [class.hover:bg-raised]="link()"
  >
    @if (icon()) {
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
      >
        <crest-icon [name]="icon()" />
      </span>
    }
    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5 wrap-break-word">
      @if (link()) {
        <a
          class="font-semibold after:absolute after:inset-0"
          data-stretched
          [routerLink]="link()"
          >{{ title() }}</a
        >
      } @else {
        <span class="font-semibold">{{ title() }}</span>
      }
      <ng-content />
      @if (detail()) {
        <span class="text-sm text-muted">{{ detail() }}</span>
      }
    </div>
    <div class="flex shrink-0 items-center empty:hidden">
      @if (movable()) {
        <button type="button" [class]="button" [disabled]="first()" (click)="moved.emit(-1)">
          <crest-icon name="arrow-up" label="Move {{ title() }} up" />
        </button>
        <button type="button" [class]="button" [disabled]="last()" (click)="moved.emit(1)">
          <crest-icon name="arrow-down" label="Move {{ title() }} down" />
        </button>
      }
      @if (removable()) {
        <button type="button" [class]="button" (click)="removed.emit()">
          <crest-icon name="x" [label]="removeLabel() || 'Remove ' + title()" />
        </button>
      }
      @if (link()) {
        <crest-icon name="chevron-right" class="text-muted" [size]="20" />
      }
    </div>
  </div>`,
})
export class ItemRowComponent {
  readonly title = input.required<string>();
  readonly detail = input('');
  readonly icon = input('');
  /** Router link to the item's own page; null shows no chevron. */
  readonly link = input<string | unknown[] | null>(null);
  readonly movable = input(false);
  readonly first = input(false);
  readonly last = input(false);
  readonly removable = input(false);
  /** What the remove button says, when "Remove <title>" is not enough. */
  readonly removeLabel = input('');
  /** 24 px at the sides, in a split section. */
  readonly roomy = input(false);
  readonly moved = output<-1 | 1>();
  readonly removed = output<void>();
  protected readonly button = BUTTON;

  constructor() {
    registerIcons(KIT_ICONS);
  }
}
