import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { HeaderComponent } from '../header/header.component';
import { LayoutService } from '../layout.service';
import { AuthStore } from '../../core/auth/auth.store';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { NAV_GROUPS, visibleGroups } from '../nav';
import { SafetyFooterComponent } from '../safety-footer/safety-footer.component';
import { SidebarComponent } from '../sidebar/sidebar.component';

registerIcons(NAV_ICONS);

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
  host: { class: 'block min-h-dvh' },
  template: `<crest-header [name]="name()" />
    <crest-sidebar [groups]="nav()" [name]="name()" />
    <div class="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:min-h-dvh lg:pl-18">
      <main id="main" class="gutter flex flex-1 flex-col py-8 lg:py-12"><router-outlet /></main>
      <div class="gutter">
        <crest-safety-footer
          class="mt-8 border-t border-line pt-6 pb-24 lg:pb-8"
          [class]="layout.footerWide() ? 'page-settings' : 'page-narrow'"
          [showSlip]="layout.footerSlip()"
        />
      </div>
    </div>
    <crest-bottom-nav [groups]="nav()" />`,
})
export class AppShellComponent {
  private readonly auth = inject(AuthStore);
  protected readonly nav = computed(() => visibleGroups(NAV_GROUPS, this.auth.isAdmin()));
  protected readonly name = computed(() => {
    const me = this.auth.me();
    return me?.display_name || me?.username || '';
  });
  protected readonly layout = inject(LayoutService);
}
