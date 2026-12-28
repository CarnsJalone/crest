import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/** "Still riding" after a capsize or planned break: another at random, or choose one. Same wave. */
@Component({
  selector: 'crest-still-riding-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    PageTitleComponent,
    RouterLink,
    SafetyFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link [to]="['/s', store.sid, 'after']" label="Back" />
    <crest-page-title>Still riding. That's okay.</crest-page-title>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <p class="text-lg">Some waves take more than one break. This is still the same wave.</p>
    <div class="flex flex-col gap-3">
      <button
        crest-button
        type="button"
        icon="shuffle"
        [full]="true"
        [disabled]="store.busy()"
        (click)="store.anotherRandom()"
      >
        Another random break
      </button>
      <a crest-button variant="secondary" [full]="true" [routerLink]="choose()">Let me choose</a>
    </div>
    <crest-safety-footer [sid]="store.sid" class="mt-auto" />`,
})
export class StillRidingPage {
  protected readonly store = inject(WaveStore);
  protected readonly choose = computed(() =>
    this.store.session()?.swell_id ? ['/s', this.store.sid, 'w'] : ['/s', this.store.sid],
  );
}
