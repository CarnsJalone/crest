import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/api/api-client';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import { PAGE } from '../../shared/page';

@Component({
  selector: 'crest-checked-in-page',
  imports: [BottomBarComponent, ButtonComponent, PageTitleComponent, RouterLink, StatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<div class="mt-10 flex flex-col gap-4">
      <crest-page-title>Nice. Logged.</crest-page-title>
      <p class="text-lg text-muted">Checking in when things are calm counts too.</p>
      @if (summary.value(); as s) {
        <div class="grid grid-cols-2 gap-3">
          <crest-stat [value]="s.waves_ridden_week" label="waves ridden this week" />
          <crest-stat [value]="s.checkins_total" label="check-ins" tone="plain" />
        </div>
      }
    </div>
    <crest-bottom-bar>
      <a crest-button variant="ghost" routerLink="/" [full]="true">Back home</a>
    </crest-bottom-bar>`,
})
export class CheckedInPage {
  private readonly api = inject(ApiClient);
  protected readonly summary = rxResource({ stream: () => this.api.summary() });
}
