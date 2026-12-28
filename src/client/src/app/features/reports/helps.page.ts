import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { ReportsApi } from './reports-api';
import { ReportsStore } from './reports.store';
import { EasesCardComponent } from './ui/eases-card.component';
import { LearningCardComponent } from './ui/learning-card.component';
import { NotesCardComponent } from './ui/notes-card.component';

@Component({
  selector: 'crest-helps-page',
  imports: [
    AlertComponent,
    EasesCardComponent,
    EmptyStateComponent,
    LearningCardComponent,
    NotesCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `@if (helps.error()) {
      <crest-alert message="We couldn't load this report. Try again in a moment." />
    }
    @if (store.noWaves()) {
      <crest-empty-state />
    } @else if (helps.hasValue()) {
      @let h = helps.value();
      <div
        class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6"
      >
        @if (h.ranked.length) {
          <crest-eases-card [helps]="h" />
        } @else {
          <crest-learning-card [learning]="h.learning" />
        }
        <crest-notes-card [notes]="h.notes" />
      </div>
    }`,
})
export class HelpsPage {
  private readonly api = inject(ReportsApi);
  protected readonly store = inject(ReportsStore);
  protected readonly helps = rxResource({ stream: () => this.api.helps() });
}
