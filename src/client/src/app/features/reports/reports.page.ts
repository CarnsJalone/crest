import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PAGE_WIDE } from '../../shared/page';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { RangePickerComponent } from './ui/range-picker.component';
import { ReportsStore } from './reports.store';

const TABS = [
  { path: 'overview', label: 'Overview' },
  { path: 'patterns', label: 'Patterns' },
  { path: 'crest', label: 'The crest' },
  { path: 'helps', label: 'What helps' },
  { path: 'history', label: 'History' },
] as const;

/** Frame for every report: title, range picker and tabs. Each tab is a child route. */
@Component({
  selector: 'crest-reports-page',
  imports: [PageTitleComponent, RangePickerComponent, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [ReportsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_WIDE },
  template: `<crest-page-title>Your waves</crest-page-title>
    <crest-range-picker [value]="store.range()" (picked)="store.setRange($event)" />
    <nav aria-label="Reports" class="-mx-4 overflow-x-auto px-4">
      <ul class="flex w-max gap-2">
        @for (t of tabs; track t.path) {
          <li>
            <a
              class="tap inline-flex items-center rounded-xl px-4 font-semibold text-muted"
              [routerLink]="t.path"
              queryParamsHandling="preserve"
              routerLinkActive="bg-primary-soft text-on-primary-soft"
              ariaCurrentWhenActive="page"
            >
              {{ t.label }}
            </a>
          </li>
        }
      </ul>
    </nav>
    <router-outlet />`,
})
export class ReportsPage {
  protected readonly store = inject(ReportsStore);
  protected readonly tabs = TABS;
}
