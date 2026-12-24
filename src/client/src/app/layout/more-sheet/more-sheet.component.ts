import { ChangeDetectionStrategy, Component, input, signal, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import type { NavItem } from '../nav';

/** The phone's More sheet: the side menu's rows for everything the bottom bar has no room for. */
@Component({
  selector: 'crest-more-sheet',
  imports: [RouterLink, RouterLinkActive, IconComponent, SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-sheet
    #sheet
    heading="More"
    [handle]="true"
    (opened)="isOpen.set(true)"
    (closed)="isOpen.set(false)"
  >
    <nav aria-label="More" class="flex flex-col gap-1">
      @for (group of groups(); track $index) {
        @if (!$first) {
          <div class="h-px shrink-0 bg-line" data-divider></div>
        }
        @for (item of group; track item.path) {
          <!-- A parent is marked only on its own page: under it, the sub-page is. -->
          <a
            class="menu-row"
            [routerLink]="item.path"
            routerLinkActive="menu-active"
            [routerLinkActiveOptions]="{ exact: item.exact || !!item.children }"
            ariaCurrentWhenActive="page"
            (click)="close()"
          >
            <crest-icon [name]="item.icon" />{{ item.label }}
          </a>
          @for (child of item.children; track child.path) {
            <a
              class="menu-row menu-sub"
              [routerLink]="child.path"
              routerLinkActive="menu-active"
              [routerLinkActiveOptions]="{ exact: child.exact }"
              ariaCurrentWhenActive="page"
              (click)="close()"
            >
              {{ child.label }}
            </a>
          }
        }
      }
    </nav>
  </crest-sheet>`,
})
export class MoreSheetComponent {
  readonly groups = input.required<readonly (readonly NavItem[])[]>();
  readonly isOpen = signal(false);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  open(): void {
    this.sheet().open();
  }

  close(): void {
    this.sheet().close();
    this.isOpen.set(false);
  }
}
