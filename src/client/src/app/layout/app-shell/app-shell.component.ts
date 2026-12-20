import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { HeaderComponent } from '../header/header.component';
import { NAV_ITEMS } from '../nav';
import { SafetyFooterComponent } from '../safety-footer/safety-footer.component';
import { SidebarComponent } from '../sidebar/sidebar.component';

/** Chrome for browsing pages (home, reports): header, sidebar on desktop, bottom nav on phones. */
@Component({
  selector: 'crest-app-shell',
  imports: [
    RouterOutlet,
    HeaderComponent,
    SidebarComponent,
    BottomNavComponent,
    SafetyFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `<crest-header />
    <div class="mx-auto flex w-full max-w-5xl flex-1 gap-8 px-4 py-6">
      <crest-sidebar [items]="nav" />
      <main id="main" class="flex min-w-0 flex-1 flex-col gap-6"><router-outlet /></main>
    </div>
    <crest-safety-footer class="pb-4" />
    <crest-bottom-nav [items]="nav" />`,
})
export class AppShellComponent {
  protected readonly nav = NAV_ITEMS;
}
