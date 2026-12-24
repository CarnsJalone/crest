import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { INTEGRATION_ITEMS, visibleNav } from '../../layout/nav';
import { PAGE } from '../../shared/page';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';

registerIcons(NAV_ICONS);

/** One line per page; kept here, in the lazy chunk, so the first load stays small. */
const DESCRIPTIONS: Record<string, string> = {
  '/integrations/notifications': 'Services that can nudge you when a wave has been open a while.',
  '/integrations/authentication':
    'How people sign in: passwords, and providers like Authelia, Authentik or Keycloak.',
};

/** `/integrations`: the hub. A touch screen with only the icon rail gets to the sub-pages here. */
@Component({
  selector: 'crest-integrations-hub-page',
  imports: [OptionCardComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-page-title>Integrations</crest-page-title>
    <nav aria-label="Integrations" class="tide-list">
      @for (item of items(); track item.path) {
        <a
          crest-option-card
          [routerLink]="item.path"
          [heading]="item.label"
          [detail]="descriptions[item.path] ?? ''"
          [icon]="item.icon"
        ></a>
      }
    </nav>`,
})
export class IntegrationsHubPage {
  private readonly auth = inject(AuthStore);
  protected readonly items = computed(() => visibleNav(INTEGRATION_ITEMS, this.auth.isAdmin()));
  protected readonly descriptions = DESCRIPTIONS;
}
