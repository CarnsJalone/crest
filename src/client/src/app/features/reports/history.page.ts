import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { HistoryStore, type Kind } from './history.store';

const KINDS: { value: Kind; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'craving', label: 'Cravings' },
  { value: 'ok_checkin', label: 'Check-ins' },
];

const OUTCOMES: Record<string, string> = {
  rode_it_out: 'Rode it out',
  slipped: 'Slipped',
  abandoned: 'Moved on',
  ok: 'Doing okay',
};

@Component({
  selector: 'crest-history-page',
  imports: [AlertComponent, DatePipe, EmptyStateComponent],
  providers: [HistoryStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  template: `<div role="group" aria-label="Show" class="flex flex-wrap gap-2">
      @for (k of kinds; track k.label) {
        <button
          type="button"
          class="tap rounded-xl border px-4 text-sm font-semibold"
          [class]="
            store.kind() === k.value
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line-strong bg-surface text-ink'
          "
          [attr.aria-pressed]="store.kind() === k.value"
          (click)="store.kind.set(k.value)"
        >
          {{ k.label }}
        </button>
      }
    </div>
    @if (store.error()) {
      <crest-alert message="We couldn't load your history. Try again in a moment." />
    }
    @if (store.loaded()) {
      @if (store.items().length === 0) {
        <crest-empty-state />
      } @else {
        <ul class="flex flex-col gap-3">
          @for (i of store.items(); track i.id) {
            <li class="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3">
                <span class="font-semibold">
                  {{ i.kind === 'craving' ? (i.swell?.name ?? 'A wave') : 'Check-in' }}
                </span>
                <time class="text-sm text-muted" [attr.datetime]="i.started_at">
                  {{ i.started_at | date: 'MMM d, h:mm a' }}
                </time>
              </div>
              @if (i.outcome) {
                <span class="text-sm">
                  {{ outcome(i.outcome) }}
                  @if (i.intensity_start !== null) {
                    · {{ i.intensity_start
                    }}{{ i.intensity_end !== null ? ' → ' + i.intensity_end : '' }}
                  }
                </span>
              } @else if (i.kind === 'craving') {
                <span class="text-sm text-muted">Still open</span>
              }
              @if (i.breaks.length) {
                <span class="text-sm text-muted">Tried: {{ names(i.breaks) }}</span>
              }
            </li>
          }
        </ul>
        @if (store.failed()) {
          <crest-alert message="We couldn't load more. Try again." />
        }
        @if (store.cursor()) {
          <button
            type="button"
            class="tap w-full rounded-2xl border border-line bg-surface px-5 font-semibold disabled:opacity-50"
            [disabled]="store.loadingMore()"
            (click)="store.more()"
          >
            Load more
          </button>
        }
      }
    }`,
})
export class HistoryPage {
  protected readonly store = inject(HistoryStore);
  protected readonly kinds = KINDS;
  protected outcome = (o: string) => OUTCOMES[o] ?? o;
  protected names = (bs: { name: string }[]) => bs.map((b) => b.name).join(', ');
}
