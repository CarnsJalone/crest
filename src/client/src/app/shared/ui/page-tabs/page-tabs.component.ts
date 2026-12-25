import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

export interface PageTab {
  readonly path: string;
  readonly label: string;
}

/** Links to sibling pages, on wide windows only; nothing when there is only one to show, unless `always`. */
@Component({
  selector: 'crest-page-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'hidden empty:hidden lg:block' },
  template: `@if (items().length > (always() ? 0 : 1)) {
    <nav class="flex gap-8 border-b border-line" [attr.aria-label]="label()">
      @for (item of items(); track item.path) {
        <a
          class="relative flex h-12 items-center font-medium text-muted aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          [routerLink]="item.path"
          routerLinkActive
          #active="routerLinkActive"
          [attr.aria-current]="active.isActive ? 'page' : null"
          >{{ item.label }}
          @if (active.isActive) {
            <span class="tab-wave" aria-hidden="true"></span>
          }
        </a>
      }
    </nav>
  }`,
})
export class PageTabsComponent {
  readonly items = input.required<readonly PageTab[]>();
  readonly label = input.required<string>();
  readonly always = input(false);
}
