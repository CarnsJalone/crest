import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';
import type { NavItem } from '../nav';

/**
 * Desktop rail, fixed to the left edge. Collapsed it is icons only (4.5rem); on hover or keyboard
 * focus it widens over the page (it is fixed, so nothing reflows). Labels stay in the DOM so
 * assistive tech always has them; touch devices without hover keep the icon-only rail.
 */
@Component({
  selector: 'crest-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'group/rail fixed inset-y-0 left-0 z-30 hidden lg:block' },
  template: `<nav
    aria-label="Main"
    class="flex h-full w-18 flex-col gap-1 overflow-hidden border-r border-line bg-surface p-3 transition-[width,box-shadow] duration-200 ease-out hover:w-60 hover:delay-[120ms] hover:shadow-xl focus-within:w-60 focus-within:shadow-xl"
  >
    <a
      routerLink="/"
      aria-label="crest, home"
      class="tap mb-4 flex items-center gap-3 rounded-xl px-3 font-serif text-xl font-semibold"
    >
      <crest-icon name="waves" class="text-primary" />
      <span class="rail-label">crest</span>
    </a>
    @for (item of items(); track item.path) {
      <a
        [routerLink]="item.path"
        routerLinkActive="bg-primary-soft text-on-primary-soft"
        [routerLinkActiveOptions]="{ exact: item.exact }"
        ariaCurrentWhenActive="page"
        class="tap flex items-center gap-3 rounded-xl px-3 font-medium"
      >
        <crest-icon [name]="item.icon" />
        <span class="rail-label">{{ item.label }}</span>
      </a>
      @if (item.children; as children) {
        <!-- Sub-pages only while the rail is open; the collapsed rail shows just the parent. -->
        <div class="hidden flex-col gap-1 group-hover/rail:flex group-focus-within/rail:flex">
          @for (child of children; track child.path) {
            <a
              [routerLink]="child.path"
              routerLinkActive="bg-primary-soft text-on-primary-soft"
              [routerLinkActiveOptions]="{ exact: child.exact }"
              ariaCurrentWhenActive="page"
              class="tap flex items-center gap-3 rounded-xl py-1 pr-3 pl-12 text-sm font-medium"
            >
              {{ child.label }}
            </a>
          }
        </div>
      }
    }
    <crest-theme-toggle [labelled]="true" class="mt-auto" />
  </nav>`,
})
export class SidebarComponent {
  readonly items = input.required<readonly NavItem[]>();
}
