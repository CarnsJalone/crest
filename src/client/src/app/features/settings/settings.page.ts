import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { SETTINGS_ITEMS, visibleNav } from '../../layout/nav';
import { PAGE } from '../../shared/page';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { GENERAL_ICONS } from './general-icons';
import { SHAPE_ICONS } from '../shape/shape-icons';
import { INTEGRATION_ICONS } from '../integrations/integration-icons';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';

/** `/settings`: the hub. On a phone this is the menu; on desktop the sidebar lists the same pages. */
/** One line per page; kept here, in the lazy chunk, so the first load stays small. */
const DESCRIPTIONS: Record<string, string> = {
  '/settings/account': 'Your name, password, connected sign-ins and the devices signed in.',
  '/settings/users': 'Who can sign in, and who is an admin.',
  '/settings/general': 'Your default break timer and when crest checks back in.',
  '/settings/integrations': 'Services that can nudge you when a wave has been open a while.',
  '/settings/shape':
    'Swells, breaks and principles: what makes a wave rise, and what it breaks on.',
};

@Component({
  selector: 'crest-settings-page',
  imports: [OptionCardComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-page-title>Settings</crest-page-title>
    <nav aria-label="Settings" class="flex flex-col gap-3">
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

  constructor() {
    registerIcons({ ...GENERAL_ICONS, ...SHAPE_ICONS, ...INTEGRATION_ICONS, ...ACCOUNT_ICONS }); // the pages listed here bring their own icons
  }
}
