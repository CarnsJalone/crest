import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import type { NavItem } from '../nav';

/** Phone navigation: at most 3 items, in the thumb zone, clear of the home indicator. */
@Component({
  selector: 'crest-bottom-nav',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'sticky bottom-0 z-20 block border-t border-line bg-bg/95 backdrop-blur lg:hidden',
    style: 'padding-bottom: env(safe-area-inset-bottom)',
  },
  template: `<nav aria-label="Main" class="mx-auto flex max-w-md">
    @for (item of items(); track item.path) {
      <a
        [routerLink]="item.path"
        routerLinkActive="text-primary"
        [routerLinkActiveOptions]="{ exact: item.exact }"
        ariaCurrentWhenActive="page"
        class="tap flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-sm font-medium text-muted"
      >
        <crest-icon [name]="item.icon" />{{ item.label }}
      </a>
    }
  </nav>`,
})
export class BottomNavComponent {
  readonly items = input.required<readonly NavItem[]>();
}
