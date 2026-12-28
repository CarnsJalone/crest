import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { BrowserPush } from '../integrations/browser-push';
import { ReportsApi } from './reports-api';
import { ReportsStore } from './reports.store';
import { PlanSheetComponent } from './ui/plan-sheet.component';
import { SwellsCardComponent } from './ui/swells-card.component';
import { TimesCardComponent } from './ui/times-card.component';
import { WeekCardComponent } from './ui/week-card.component';

@Component({
  selector: 'crest-patterns-page',
  imports: [
    AlertComponent,
    EmptyStateComponent,
    PlanSheetComponent,
    SwellsCardComponent,
    TimesCardComponent,
    WeekCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 lg:gap-6' },
  template: `@if (patterns.error()) {
      <crest-alert message="We couldn't load your patterns. Try again in a moment." />
    }
    @if (store.noWaves()) {
      <crest-empty-state />
    } @else if (patterns.hasValue()) {
      @let p = patterns.value();
      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <crest-times-card #times [p]="p" [unnotified]="unnotified()" (open)="sheet()?.open()" />
        <crest-swells-card [p]="p" />
      </div>
      <crest-week-card [hours]="p.hours" />
      <crest-plan-sheet [p]="p" (changed)="times.expect($event); patterns.reload()" />
    }`,
})
export class PatternsPage {
  private readonly api = inject(ReportsApi);
  private readonly push = inject(BrowserPush);
  protected readonly store = inject(ReportsStore);
  protected readonly patterns = rxResource({ stream: () => this.api.patterns() });
  protected readonly sheet = viewChild(PlanSheetComponent);

  /** Notifications could be on here and are not. Reading that asks no permission. */
  protected readonly unnotified = computed(() =>
    ['off', 'blocked', 'needs-install'].includes(this.push.state()),
  );

  constructor() {
    // Offline or refused: simply say nothing about notifications.
    void this.push.refresh().catch(() => undefined);
  }
}
