import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Patterns } from '../../../core/api/models';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { ReportBarComponent } from '../../../shared/ui/report-bar/report-bar.component';
import { PART_LABELS, count, dayWord, hourText, partTitle } from '../words';
import { CARD } from './card';

/** When waves rise, by part of the day, and the check-in planned for the busiest one. */
@Component({
  selector: 'crest-times-card',
  imports: [ButtonComponent, ReportBarComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 #heading tabindex="-1" class="text-xl font-semibold">{{ title() }}</h2>
    <p>{{ sentence() }}</p>
    @for (p of p().parts; track p.part) {
      <crest-report-bar
        [label]="labels[p.part]"
        [value]="'' + p.count"
        [fill]="p.count / most()"
        [tone]="p.part === this.p().top_part ? 'now' : 'quiet'"
      />
    }
    @if (p().plan; as plan) {
      <div class="flex items-center gap-3">
        <div class="flex min-w-0 flex-1 flex-col wrap-break-word">
          <p class="font-semibold">
            Planned for {{ day(plan.hour, plan.when) }}, {{ at(plan.hour) }}
          </p>
          <p class="text-sm text-muted">{{ plan.break?.name ?? 'Just a check-in' }}</p>
        </div>
        <button
          #change
          crest-button
          type="button"
          variant="ghost"
          size="compact"
          (click)="open.emit()"
        >
          Change
        </button>
      </div>
    } @else if (p().next_check; as next) {
      <button #plan crest-button type="button" class="lg:w-fit" (click)="open.emit()">
        Plan for {{ day(next.hour, next.when) }}
      </button>
    }
    @if ((p().plan || p().next_check) && unnotified()) {
      <p class="text-sm text-muted">
        <a class="underline" routerLink="/integrations/notifications">Turn on notifications</a> to
        hear from crest when it is closed.
      </p>
    }
    <p class="sr-only" aria-live="polite">{{ said() }}</p>`,
})
export class TimesCardComponent {
  readonly p = input.required<Patterns>();
  /** This browser could be notified and is not. */
  readonly unnotified = input(false);
  /** Set or change the plan. */
  readonly open = output<void>();

  /** What became of the plan, for screen readers. */
  protected readonly said = signal('');
  private readonly awaiting = signal<{ done: 'saved' | 'cancelled'; stale: Patterns } | null>(null);
  private readonly changeButton = viewChild('change', { read: ElementRef<HTMLElement> });
  private readonly planButton = viewChild('plan', { read: ElementRef<HTMLElement> });
  private readonly heading = viewChild.required('heading', { read: ElementRef<HTMLElement> });

  constructor() {
    // The control that was pressed is usually replaced once the new report lands.
    afterRenderEffect(() => {
      const wait = this.awaiting();
      const p = this.p();
      if (!wait || p === wait.stale) return;
      (this.changeButton() ?? this.planButton() ?? this.heading()).nativeElement.focus();
      this.said.set(this.news(wait.done, p));
      this.awaiting.set(null);
    });
  }

  /** The plan was saved or cancelled, and a fresh report is on its way. */
  expect(done: 'saved' | 'cancelled'): void {
    this.said.set('');
    this.awaiting.set({ done, stale: this.p() });
  }

  private news(done: 'saved' | 'cancelled', p: Patterns): string {
    if (done === 'cancelled') return 'Plan cancelled.';
    const plan = p.plan;
    if (!plan) return 'Plan saved.';
    const what = plan.break?.name ?? 'Just a check-in';
    return `Planned for ${dayWord(plan.hour, plan.when)}, ${hourText(plan.hour)}: ${what}.`;
  }

  protected readonly labels = PART_LABELS;
  protected readonly day = dayWord;
  protected readonly at = hourText;
  protected readonly title = computed(() => partTitle(this.p().top_part));
  protected readonly most = computed(() => Math.max(1, ...this.p().parts.map((x) => x.count)));
  protected readonly sentence = computed(() => {
    const p = this.p();
    const top = p.parts.find((x) => x.part === p.top_part);
    return top
      ? `${top.count} of your last ${count(p.total, 'wave')} came then.`
      : `${count(p.total, 'wave')} in the last 90 days.`;
  });
}
