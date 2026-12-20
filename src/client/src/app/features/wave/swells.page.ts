import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { PAGE } from '../../shared/page';
import { WaveStore } from './wave.store';

/** Step 1: what is making the wave rise? */
@Component({
  selector: 'crest-swells-page',
  imports: [AlertComponent, OptionCardComponent, PageTitleComponent, SafetyFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-page-title>What's stirring it up?</crest-page-title>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <div class="flex flex-col gap-3">
      @for (s of store.swells.value()?.swells; track s.id) {
        <button
          crest-option-card
          type="button"
          [heading]="s.name"
          [detail]="s.description ?? ''"
          [icon]="s.icon ?? 'waves'"
          [disabled]="store.busy()"
          (click)="store.chooseSwell(s.id)"
        ></button>
      }
    </div>
    <crest-safety-footer [sid]="store.sid" class="mt-auto" />`,
})
export class SwellsPage {
  protected readonly store = inject(WaveStore);
}
