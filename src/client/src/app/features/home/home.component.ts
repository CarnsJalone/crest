import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LayoutService } from '../../layout/layout.service';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SeaButtonComponent } from '../../shared/ui/sea-button/sea-button.component';
import { TypedTextComponent } from '../../shared/ui/typed-text/typed-text.component';
import { resumePath } from '../wave/wave-path';
import { PAGE } from '../../shared/page';
import { HomeStore } from './home.store';

@Component({
  selector: 'crest-home',
  imports: [
    AlertComponent,
    ButtonComponent,
    PageTitleComponent,
    RouterLink,
    SeaButtonComponent,
    TypedTextComponent,
  ],
  providers: [HomeStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // On phones the last lines sit right above the bottom nav, without scrolling.
  host: { class: PAGE + ' -mb-8 lg:mb-0' },
  template: `<crest-page-title>
      @if (store.greeting.value(); as g) {
        <crest-typed-text [text]="g.text" />
      } @else {
        <span class="invisible">&nbsp;</span>
      }
    </crest-page-title>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    @if (store.wave(); as wave) {
      <section class="tide-list wave-rule gap-3 pb-6" aria-labelledby="checkback">
        <h2 id="checkback" class="text-xl">
          {{ store.checkBackDue() ? 'Earlier you were riding a wave.' : "You're riding a wave." }}
          How did it go?
        </h2>
        <button crest-button [full]="true" [disabled]="store.busy()" (click)="store.rodeIt()">
          I rode it out
        </button>
        <a crest-button variant="secondary" [full]="true" [routerLink]="resume(wave)">
          Still riding it
        </a>
        <a
          crest-button
          variant="slip"
          [full]="true"
          routerLink="/slip"
          [queryParams]="{ sid: wave.id }"
        >
          I slipped
        </a>
      </section>
    }
    <div class="flex flex-col gap-3">
      @if (!store.wave()) {
        <button
          crest-sea-button
          type="button"
          sea="swelling"
          heading="There's a wave swelling"
          hint="Rate it, then pick a break"
          [disabled]="store.busy()"
          (click)="store.startWave()"
        ></button>
      }
      <button
        crest-sea-button
        type="button"
        sea="capsizing"
        heading="I'm about to capsize"
        hint="Start a break right now"
        [disabled]="store.busy()"
        (click)="store.capsize()"
      ></button>
      @if (!store.wave()) {
        <button
          crest-sea-button
          type="button"
          sea="calm"
          heading="Waters are calm right now"
          hint="Check in and carry on"
          [disabled]="store.busy()"
          (click)="store.checkIn()"
        ></button>
      }
    </div>`,
})
export class HomeComponent {
  protected readonly store = inject(HomeStore);
  protected readonly resume = resumePath;

  constructor() {
    // The check-back card already offers "I slipped"; don't show a second one in the footer.
    const layout = inject(LayoutService);
    effect(() => layout.footerSlip.set(!this.store.wave()));
    inject(DestroyRef).onDestroy(() => layout.footerSlip.set(true));
  }
}
