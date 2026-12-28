import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { HistoryItem } from '../../core/api/models';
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
  host: { class: 'flex flex-col gap-4' },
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
        <ul class="divide-y divide-line rounded-2xl border border-line bg-surface">
          @for (i of store.items(); track i.id) {
            <li class="flex flex-col gap-1 p-4 lg:px-6">
              <div class="flex items-start justify-between gap-3">
                <span class="min-w-0 font-semibold wrap-break-word">
                  {{ i.kind === 'craving' ? (i.swell?.name ?? 'A wave') : 'Check-in' }}
                </span>
                <time class="shrink-0 text-sm text-muted" [attr.datetime]="i.started_at">
                  {{ i.started_at | date: stamp(i.started_at) }}
                </time>
              </div>
              @if (i.outcome) {
                <span class="text-sm">{{ told(i) }}</span>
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
            class="tap w-full rounded-2xl border border-line-strong bg-surface px-5 font-semibold disabled:opacity-50 lg:w-auto lg:self-start"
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
  /** With the year, when it is not this one. */
  protected stamp(at: string): string {
    const sameYear = new Date(at).getFullYear() === new Date().getFullYear();
    return sameYear ? 'MMM d, h:mm a' : 'MMM d, y, h:mm a';
  }

  /** "Rode it out · 7 to 3"; one number when only one is known. */
  protected told(i: HistoryItem): string {
    const outcome = OUTCOMES[i.outcome ?? ''] ?? i.outcome ?? '';
    const { intensity_start: from, intensity_end: to } = i;
    if (from === null) return outcome;
    return `${outcome} · ${from}${to === null ? '' : ` to ${to}`}`;
  }
  protected names = (bs: { name: string }[]) => bs.map((b) => b.name).join(', ');
}
