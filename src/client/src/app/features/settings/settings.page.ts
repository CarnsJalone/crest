import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { SETTINGS_ITEMS, visibleNav } from '../../layout/nav';
import { PAGE } from '../../shared/page';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';

registerIcons(NAV_ICONS);

/** One line per page; kept here, in the lazy chunk, so the first load stays small. */
const DESCRIPTIONS: Record<string, string> = {
  '/settings/account': 'Your name, password, connected sign-ins and the devices signed in.',
  '/settings/users': 'Who can sign in, and who is an admin.',
  '/settings/general': 'Your default break timer and when crest checks back in.',
  '/settings/shape':
    'Swells, breaks and principles: what makes a wave rise, and what it breaks on.',
};

/** `/settings`: the hub. The menus list the same pages. */
@Component({
  selector: 'crest-settings-page',
  imports: [OptionCardComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-page-title>Settings</crest-page-title>
    <nav aria-label="Settings" class="tide-list">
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
export class SettingsPage {
  private readonly auth = inject(AuthStore);
  protected readonly items = computed(() => visibleNav(SETTINGS_ITEMS, this.auth.isAdmin()));
  protected readonly descriptions = DESCRIPTIONS;
}
