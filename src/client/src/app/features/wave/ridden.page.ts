import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/api/api-client';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/** The wave is over, and it was ridden. Celebrate warmly; the headline stat is "waves ridden". */
@Component({
  selector: 'crest-ridden-page',
  imports: [BottomBarComponent, ButtonComponent, PageTitleComponent, RouterLink, StatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<div class="mt-10 flex flex-col gap-4">
      <crest-page-title>You rode it out.</crest-page-title>
      @if (store.session(); as s) {
        @if (s.intensity_start && s.intensity_end) {
          <p class="text-lg">
            It went from {{ s.intensity_start }} to {{ s.intensity_end }}. Waves fall.
          </p>
        } @else {
          <p class="text-lg">That one passed. They do.</p>
        }
      }
      @if (summary.value(); as sum) {
        <div class="grid grid-cols-2 gap-3">
          <crest-stat [value]="sum.waves_ridden_total" label="waves ridden" />
          <crest-stat [value]="sum.waves_ridden_week" label="this week" tone="plain" />
        </div>
      }
    </div>
    <crest-bottom-bar>
      <a crest-button routerLink="/" [full]="true">Back home</a>
    </crest-bottom-bar>`,
})
export class RiddenPage {
  protected readonly store = inject(WaveStore);
  private readonly api = inject(ApiClient);
  protected readonly summary = rxResource({ stream: () => this.api.summary() });
}
