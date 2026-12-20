import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LayoutService } from '../../layout/layout.service';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { TypedTextComponent } from '../../shared/ui/typed-text/typed-text.component';
import { PAGE } from '../../shared/page';
import { HomeStore } from './home.store';

@Component({
  selector: 'crest-home',
  imports: [AlertComponent, ButtonComponent, PageTitleComponent, RouterLink, TypedTextComponent],
  providers: [HomeStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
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
      <section
        class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
        aria-labelledby="checkback"
      >
        <h2 id="checkback" class="text-xl">
          {{ store.checkBackDue() ? 'Earlier you were riding a wave.' : "You're riding a wave." }}
          How did it go?
        </h2>
        <button crest-button [full]="true" [disabled]="store.busy()" (click)="store.rodeIt()">
          I rode it out
        </button>
        <a
          crest-button
          variant="secondary"
          [full]="true"
          [routerLink]="wave.swell_id ? ['/s', wave.id, 'w'] : ['/s', wave.id]"
        >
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
    @if (!store.wave()) {
      <div class="mt-auto flex flex-col gap-3">
        <button
          crest-button
          icon="check"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.checkIn()"
        >
          I'm OK right now
        </button>
        <button
          crest-button
          variant="secondary"
          icon="waves"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.startWave()"
        >
          Riding a wave
        </button>
      </div>
    }`,
})
export class HomeComponent {
  protected readonly store = inject(HomeStore);

  constructor() {
    // The check-back card already offers "I slipped"; don't show a second one in the footer.
    const layout = inject(LayoutService);
    effect(() => layout.footerSlip.set(!this.store.wave()));
    inject(DestroyRef).onDestroy(() => layout.footerSlip.set(true));
  }
}
