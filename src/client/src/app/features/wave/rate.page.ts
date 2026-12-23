import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ClearButtonComponent } from '../../shared/ui/clear-button/clear-button.component';
import { IntensityChipsComponent } from '../../shared/ui/intensity-chips/intensity-chips.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/** Step 2 (only for swells with intensity on): an optional opening rating. */
@Component({
  selector: 'crest-rate-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    ClearButtonComponent,
    IntensityChipsComponent,
    PageTitleComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link [to]="['/s', store.sid]" label="Change what's stirring" />
    <crest-page-title>How strong is it right now?</crest-page-title>
    <p class="text-muted">Rating it helps you watch it fall. It's optional.</p>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <form
      class="flex flex-1 flex-col gap-6"
      (submit)="$event.preventDefault(); store.rate(value())"
    >
      <crest-intensity-chips legend="Pick a number" clear="none" [(value)]="value" />
      <div class="flex flex-1 items-center py-2">
        <crest-clear-button
          class="w-full"
          label="Clear rating"
          [active]="value() !== null"
          (cleared)="value.set(null)"
        />
      </div>
      <crest-bottom-bar>
        <button crest-button type="submit" [full]="true" [disabled]="store.busy()">Continue</button>
        <button crest-button type="button" variant="ghost" [full]="true" (click)="store.rate(null)">
          Skip rating
        </button>
      </crest-bottom-bar>
    </form>`,
})
export class RatePage {
  protected readonly store = inject(WaveStore);
  protected readonly value = signal<number | null>(this.store.session()?.intensity_start ?? null);
}
