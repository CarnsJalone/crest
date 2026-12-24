import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { useWideFooter } from '../../layout/footer-wide';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { OpenRowComponent } from '../../shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { SectionComponent } from '../../shared/ui/section/section.component';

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
  imports: [OpenRowComponent, PageHeaderComponent, RouterLink, SectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      heading="Settings"
      sentence="Your account, and how crest runs for everyone here."
    />
    <nav aria-label="Settings">
      <crest-section heading="Pages" layout="full" [hideHeading]="true">
        @for (item of items(); track item.path) {
          <a
            crest-open-row
            [routerLink]="item.path"
            [label]="item.label"
            [hint]="descriptions[item.path] ?? ''"
            [icon]="item.icon"
          ></a>
        }
      </crest-section>
    </nav>`,
})
export class SettingsPage {
  protected readonly items = useTabs(SETTINGS_ITEMS);
  protected readonly descriptions = DESCRIPTIONS;

  constructor() {
    useWideFooter();
  }
}
