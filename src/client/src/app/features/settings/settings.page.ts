import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { PAGE } from '../../shared/page';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';

/** `/settings`: the hub. On a phone this is the menu; on desktop the sidebar lists the same pages. */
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
          [detail]="item.description ?? ''"
          [icon]="item.icon"
        ></a>
      }
    </nav>`,
})
export class SettingsPage {
  protected readonly items = SETTINGS_ITEMS;
}
