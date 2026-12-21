import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { PAGE } from '../../shared/page';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { SHAPE_ICONS } from '../shape/shape-icons';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';

/** `/settings`: the hub. On a phone this is the menu; on desktop the sidebar lists the same pages. */
/** One line per page; kept here, in the lazy chunk, so the first load stays small. */
const DESCRIPTIONS: Record<string, string> = {
  '/settings/shape': 'Swells, breaks and principles: what makes a wave rise, and what helps.',
};

@Component({
  selector: 'crest-settings-page',
  imports: [OptionCardComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-page-title>Settings</crest-page-title>
    <nav aria-label="Settings" class="flex flex-col gap-3">
      @for (item of items; track item.path) {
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
  protected readonly items = SETTINGS_ITEMS;
  protected readonly descriptions = DESCRIPTIONS;

  constructor() {
    registerIcons(SHAPE_ICONS); // the pages listed here bring their own icons
  }
}
