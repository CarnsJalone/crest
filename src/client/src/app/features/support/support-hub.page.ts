import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { useWideFooter } from '../../layout/footer-wide';
import { SUPPORT_ITEMS } from '../../layout/nav';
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
  '/support/trusted-contacts': 'People you can text when a wave is big.',
  '/support/notes': 'What you told yourself to try.',
};

/** `/support`: the hub. A touch screen with only the icon rail gets to the sub-pages here. */
@Component({
  selector: 'crest-support-hub-page',
  imports: [OpenRowComponent, PageHeaderComponent, RouterLink, SectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      heading="Support"
      sentence="Someone to lean on when a wave is big."
    />
    <nav aria-label="Support">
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
export class SupportHubPage {
  protected readonly items = useTabs(SUPPORT_ITEMS);
  protected readonly descriptions = DESCRIPTIONS;

  constructor() {
    useWideFooter();
  }
}
