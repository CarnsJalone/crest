import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AvatarComponent } from '../avatar/avatar.component';
import { IconComponent } from '../icon/icon.component';

export interface RowBadge {
  readonly text: string;
  readonly problem?: boolean;
}

/**
 * A person, a device, a connected sign-in: tile or avatar, title, detail, up to two facts, then one
 * action or a chevron. With `openLabel` the whole row is a button; a projected action sits above it.
 */
@Component({
  selector: 'crest-list-row',
  imports: [AvatarComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<div
    class="relative flex items-center gap-3 p-4 @xl:gap-5 @xl:px-6"
    [class.hover:bg-raised]="openLabel()"
  >
    @if (avatar()) {
      <crest-avatar [name]="avatar()" />
    } @else if (icon()) {
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
      >
        <crest-icon [name]="icon()" />
      </span>
    }
    <div class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-break-word">
      <span class="flex flex-wrap items-center gap-x-2">
        <span class="font-semibold">{{ title() }}</span>
        @for (b of badges(); track b.text) {
          <span
            class="inline-flex h-6 items-center rounded-full px-3 text-xs font-medium"
            [class]="
              b.problem
                ? 'bg-coral-soft text-on-coral-soft'
                : 'bg-primary-soft text-on-primary-soft'
            "
            >{{ b.text }}</span
          >
        }
      </span>
      @if (detail() || facts().length) {
        <span class="text-sm text-muted">
          {{ detail() }}
          @if (facts().length) {
            <span class="@xl:hidden">{{ detail() ? ' · ' : '' }}{{ facts().join(' · ') }}</span>
          }
        </span>
      }
    </div>
    @for (fact of facts(); track $index) {
      <span class="hidden w-45 shrink-0 text-sm text-muted @xl:block">{{ fact }}</span>
    }
    @if (openLabel()) {
      <button
        type="button"
        class="absolute inset-0 z-0"
        [attr.aria-label]="openLabel()"
        (click)="opened.emit()"
      ></button>
    }
    <div class="relative z-10 shrink-0 empty:hidden">
      <ng-content />
    </div>
    @if (openLabel()) {
      <crest-icon name="chevron-right" class="pointer-events-none text-muted" [size]="20" />
    }
  </div>`,
})
export class ListRowComponent {
  readonly title = input.required<string>();
  readonly detail = input('');
  readonly icon = input('');
  readonly avatar = input('');
  readonly badges = input<readonly RowBadge[]>([]);
  readonly facts = input<readonly string[]>([]);
  readonly openLabel = input('');
  readonly opened = output<void>();
}
