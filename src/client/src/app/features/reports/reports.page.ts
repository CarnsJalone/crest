import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { useWideFooter } from '../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../shared/page';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { ReportsStore } from './reports.store';

const TABS = [
  { path: 'overview', label: 'Overview' },
  { path: 'helps', label: 'What helps' },
  { path: 'patterns', label: 'Patterns' },
  { path: 'history', label: 'History' },
] as const;

/**
 * Frame for every report: title and tabs, each tab a child route. The tabs wear the app's wave
 * underline at every width; on a narrow phone the gap shrinks before anything scrolls.
 */
@Component({
  selector: 'crest-reports-page',
  imports: [PageTitleComponent, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [ReportsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-title>Your waves</crest-page-title>
    <nav aria-label="Reports" class="-my-3 shrink-0 overflow-x-auto border-b border-line lg:-my-2">
      <ul class="flex w-max min-w-full gap-[clamp(0.5rem,calc(16vw-2.75rem),1.5rem)]">
        @for (t of tabs; track t.path) {
          <li>
            <a
              class="relative inline-flex min-h-12 items-center whitespace-nowrap text-muted aria-[current=page]:font-semibold aria-[current=page]:text-ink"
              [routerLink]="t.path"
              routerLinkActive
              ariaCurrentWhenActive="page"
              #active="routerLinkActive"
            >
              {{ t.label }}
              @if (active.isActive) {
                <span class="tab-wave" aria-hidden="true"></span>
              }
            </a>
          </li>
        }
      </ul>
    </nav>
    <router-outlet class="hidden" />`,
})
export class ReportsPage {
  protected readonly tabs = TABS;

  constructor() {
    useWideFooter();
  }
}
