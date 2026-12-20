import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { ChoiceListComponent } from '../../shared/ui/choice-list/choice-list.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { PAGE } from '../../shared/page';
import { SlipStore } from './slip.store';

/** A compassionate slip log: one moment, not a reset. Everything on it is optional. */
@Component({
  selector: 'crest-slip-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    ChoiceListComponent,
    PageTitleComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link [to]="store.back" />
    <crest-page-title>Thank you for being honest.</crest-page-title>
    <p class="text-lg">
      A slip is one moment, not a reset of everything you've built. What you do next matters more.
    </p>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <form class="flex flex-1 flex-col gap-6" (submit)="$event.preventDefault(); submit()">
      <crest-choice-list
        legend="What stirred it up? (optional)"
        [options]="choices()"
        [(value)]="swell"
      />
      <crest-text-field
        label="What might help next time?"
        hint="One small change is plenty."
        [(value)]="note"
      />
      <p class="text-muted">If you can, reach out to someone instead of being alone with this.</p>
      <crest-bottom-bar>
        <button crest-button type="submit" [full]="true" [disabled]="store.busy()">
          Log it and move on
        </button>
      </crest-bottom-bar>
    </form>`,
})
export class SlipPage {
  protected readonly store = inject(SlipStore);
  protected readonly swell = signal<string | null>(null);
  protected readonly note = signal('');
  protected readonly choices = computed(
    () => this.store.swells.value()?.swells.map((s) => ({ id: s.id, label: s.name })) ?? [],
  );

  constructor() {
    // Start on the swell the wave already has, but never overwrite a choice the person made.
    effect(() => {
      const id = this.store.current.value()?.swell_id;
      if (id) untracked(() => this.swell.update((v) => v ?? id));
    });
  }

  protected submit(): void {
    void this.store.submit(this.swell(), this.note());
  }
}
