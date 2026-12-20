import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import type { NavItem } from '../nav';

/** Desktop navigation (hidden below `lg`; phones use the bottom nav). */
@Component({
  selector: 'crest-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'hidden w-56 shrink-0 lg:block' },
  template: `<nav aria-label="Main" class="sticky top-4 flex flex-col gap-1">
    @for (item of items(); track item.path) {
      <a
        [routerLink]="item.path"
        routerLinkActive="bg-primary-soft text-on-primary-soft"
        [routerLinkActiveOptions]="{ exact: item.exact }"
        ariaCurrentWhenActive="page"
        class="tap flex items-center gap-3 rounded-xl px-4 font-medium"
      >
        <crest-icon [name]="item.icon" />{{ item.label }}
      </a>
    }
  </nav>`,
})
export class SidebarComponent {
  readonly items = input.required<readonly NavItem[]>();
}
