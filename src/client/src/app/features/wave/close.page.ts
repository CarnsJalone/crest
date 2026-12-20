import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { IntensityChipsComponent } from '../../shared/ui/intensity-chips/intensity-chips.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/** Step 5: how is the wave now? Rode it out, or slipped. */
@Component({
  selector: 'crest-close-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    IntensityChipsComponent,
    PageTitleComponent,
    RouterLink,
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
        <crest-intensity-chips legend="Rate it again (optional)" [(value)]="value" />
      }
      <crest-bottom-bar>
        <button crest-button type="submit" [full]="true" icon="waves" [disabled]="store.busy()">
          I rode it out
        </button>
        <a
          crest-button
          variant="slip"
          [full]="true"
          routerLink="/slip"
          [queryParams]="{ sid: store.sid }"
        >
          I slipped
        </a>
      </crest-bottom-bar>
    </form>`,
})
export class ClosePage {
  protected readonly store = inject(WaveStore);
  protected readonly value = signal<number | null>(null);
}
