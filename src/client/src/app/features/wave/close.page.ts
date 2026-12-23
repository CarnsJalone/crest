import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { ClearButtonComponent } from '../../shared/ui/clear-button/clear-button.component';
import { IntensityChipsComponent } from '../../shared/ui/intensity-chips/intensity-chips.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/**
 * Step 5: how is the wave now? Rate it again (if it rates), then one of three endings: rode it
 * out, still riding (the wave stays open and you pick another break), or slipped.
 */
@Component({
  selector: 'crest-close-page',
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
  template: `<crest-back-link [to]="['/s', store.sid, 'w']" label="Not yet" />
    <crest-page-title>How's the wave now?</crest-page-title>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <form
      class="flex flex-1 flex-col gap-6"
      (submit)="$event.preventDefault(); store.rodeItOut(value())"
    >
      @if (store.rates) {
        <crest-intensity-chips legend="Rate it again (optional)" clear="none" [(value)]="value" />
        <div class="flex flex-1 items-center py-2">
          <crest-clear-button
            class="w-full"
            label="Clear rating"
            [active]="value() !== null"
            (cleared)="value.set(null)"
          />
        </div>
      }
      <crest-bottom-bar>
        <button crest-button type="submit" [full]="true" icon="waves" [disabled]="store.busy()">
          I rode it out
        </button>
        <button
          crest-button
          type="button"
          variant="secondary"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.stillRiding(value())"
        >
          I'm still riding
        </button>
        <button
          crest-button
          type="button"
          variant="slip"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.slipFromClose(value())"
        >
          I slipped
        </button>
      </crest-bottom-bar>
    </form>`,
})
export class ClosePage {
  protected readonly store = inject(WaveStore);
  protected readonly value = signal<number | null>(null);
}
