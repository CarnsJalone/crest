import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { MoreSheetComponent } from '../more-sheet/more-sheet.component';
import type { NavItem } from '../nav';

/**
 * Phone navigation, in the thumb zone and clear of the home indicator: the first group of the
 * menu, and More for the rest.
 */
@Component({
  selector: 'crest-bottom-nav',
  imports: [RouterLink, RouterLinkActive, IconComponent, MoreSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<div
      class="sticky bottom-0 z-20 border-t border-line bg-bg lg:hidden"
      style="padding-bottom: env(safe-area-inset-bottom)"
    >
      <nav aria-label="Main" class="mx-auto grid h-[63px] max-w-md grid-cols-3">
        @for (item of groups()[0]; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="text-primary"
            [routerLinkActiveOptions]="{ exact: item.exact }"
            ariaCurrentWhenActive="page"
            class="tap flex flex-col items-center justify-center gap-0.5 text-sm leading-[17px] font-semibold text-muted"
          >
            <crest-icon [name]="item.icon" />{{ item.label }}
          </a>
        }
        <button
          type="button"
          class="tap flex flex-col items-center justify-center gap-0.5 text-sm leading-[17px] font-semibold text-muted"
          [class.text-primary]="moreActive()"
          aria-haspopup="dialog"
          [attr.aria-expanded]="more.isOpen()"
          (click)="more.open()"
        >
          <crest-icon name="nav-more" />More
        </button>
      </nav>
    </div>
    <crest-more-sheet #more [groups]="rest()" />`,
})
export class BottomNavComponent {
  readonly groups = input.required<readonly (readonly NavItem[])[]>();
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly rest = computed(() => this.groups().slice(1));
  protected readonly moreActive = computed(() => {
    const path = this.url().split(/[?#]/)[0]!;
    return this.rest()
      .flat()
      .some((i) => path === i.path || path.startsWith(i.path + '/'));
  });
}
