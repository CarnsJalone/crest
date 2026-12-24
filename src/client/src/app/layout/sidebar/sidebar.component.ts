import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AvatarComponent } from '../../shared/ui/avatar/avatar.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';
import type { NavItem } from '../nav';

/**
 * The side menu, fixed to the left edge. Collapsed it is icons only (72 px); on hover or keyboard
 * focus it widens over the page (it is fixed, so nothing reflows) and shows the sub-pages. Labels
 * stay in the DOM so assistive tech always has them; touch devices keep the icon rail. Profile and
 * theme toggle stay put; the modules between them scroll if they ever outgrow the window.
 */
@Component({
  selector: 'crest-sidebar',
  imports: [RouterLink, RouterLinkActive, AvatarComponent, IconComponent, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'group/rail fixed inset-y-0 left-0 z-30 hidden lg:block' },
  template: `<nav
    aria-label="Main"
    class="rail relative flex h-full w-18 flex-col gap-2 overflow-hidden bg-surface p-3 transition-[width,box-shadow] duration-200 ease-out hover:w-60 hover:delay-[120ms] focus-within:w-60"
  >
    <a
      routerLink="/settings/account"
      class="flex h-14 shrink-0 items-center gap-3 overflow-hidden rounded-xl pl-1 select-none"
    >
      <crest-avatar [name]="name()" />
      <span class="rail-label flex min-w-0 flex-1 flex-col gap-0.5 whitespace-nowrap">
        <span class="truncate text-sm leading-[17px] font-semibold">{{ name() }}</span>
        <span class="text-xs leading-[15px] text-muted">Account</span>
      </span>
    </a>
    <div class="h-px shrink-0 bg-line" data-divider></div>
    <div class="rail-modules flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto">
      @for (group of groups(); track $index) {
        @if (!$first) {
          <div class="h-px shrink-0 bg-line" data-divider></div>
        }
        @for (item of group; track item.path) {
          <div class="rail-group shrink-0">
            <a
              class="menu-row"
              [routerLink]="item.path"
              routerLinkActive="menu-active"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              [ariaCurrentWhenActive]="item.children ? true : 'page'"
            >
              <crest-icon [name]="item.icon" />
              <span class="rail-label">{{ item.label }}</span>
            </a>
            @if (item.children; as children) {
              <div class="rail-children">
                <div class="rail-children-inner">
                  @for (child of children; track child.path) {
                    <a
                      class="menu-row menu-sub"
                      [routerLink]="child.path"
                      routerLinkActive="menu-active"
                      [routerLinkActiveOptions]="{ exact: child.exact }"
                      ariaCurrentWhenActive="page"
                    >
                      <span class="rail-label">{{ child.label }}</span>
                    </a>
                  }
                </div>
              </div>
            }
          </div>
        }
      }
    </div>
    <crest-theme-toggle [labelled]="true" class="block shrink-0" />
  </nav>`,
})
export class SidebarComponent {
  readonly groups = input.required<readonly (readonly NavItem[])[]>();
  readonly name = input.required<string>();
}
