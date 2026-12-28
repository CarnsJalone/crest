import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PlansApi } from '../../../check-back/plans-api';
import type { Patterns } from '../../../core/api/models';
import { AuthStore } from '../../../core/auth/auth.store';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { ChoiceRowComponent } from '../../../shared/ui/choice-row/choice-row.component';
import { SheetComponent } from '../../../shared/ui/sheet/sheet.component';
import { aboutPoints, bookingWhen, dayWord, hourText } from '../words';

/** The choice that means "just check on me". */
const NONE = '';

/** Plan a check-in: which break to have ready, or none. */
@Component({
  selector: 'crest-plan-sheet',
  imports: [ButtonComponent, ChoiceRowComponent, SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-sheet
    #sheet
    [heading]="'Plan for ' + day()"
    [description]="'Which break do you want ready at ' + at() + '?'"
    [kit]="true"
  >
    <fieldset class="block divide-y divide-line">
      <legend class="sr-only">Break to have ready</legend>
      @for (b of choices(); track b.id) {
        <crest-choice-row
          name="plan-break"
          [value]="b.id"
          [label]="b.name"
          [hint]="b.eases === null ? '' : 'Eases about ' + points(b.eases)"
          [checked]="choice() === b.id"
          (picked)="choice.set($event)"
        />
      }
      <crest-choice-row
        name="plan-break"
        value=""
        label="Decide when it comes"
        hint="Just check on me."
        [checked]="choice() === ''"
        (picked)="choice.set($event)"
      />
    </fieldset>
    @if (failed()) {
      <p class="px-4 py-2 text-sm text-on-coral-soft sm:px-6" role="alert">
        That didn't save. Try again.
      </p>
    }
    @if (p().plan) {
      <button
        sheetFoot
        crest-button
        type="button"
        variant="ghost"
        size="compact"
        class="mr-auto"
        [disabled]="busy()"
        (click)="cancelPlan()"
      >
        Cancel this plan
      </button>
    }
    <button sheetFoot crest-button type="button" variant="ghost" size="compact" (click)="close()">
      Cancel
    </button>
    <button
      sheetFoot
      crest-button
      type="button"
      size="compact"
      [disabled]="busy()"
      (click)="save()"
    >
      Check on me at {{ at() }}
    </button>
  </crest-sheet>`,
})
export class PlanSheetComponent {
  readonly p = input.required<Patterns>();
  readonly changed = output<'saved' | 'cancelled'>();

  private readonly api = inject(PlansApi);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly choice = signal(NONE);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly points = aboutPoints;

  private readonly zone = inject(AuthStore).me;
  private readonly openedAt = signal(Date.now());
  /** A plan being changed keeps its hour; a new one takes the busiest part's. */
  private readonly time = computed(() => this.p().plan ?? this.p().next_check);
  /** The day saving will book, which for a plan already due is not the day it was for. */
  protected readonly day = computed(() => {
    const t = this.time();
    if (!t) return '';
    return dayWord(t.hour, bookingWhen(t.due_at, this.openedAt(), this.zone()?.timezone));
  });
  /** The best breaks, and the planned one even when it is no longer among them. */
  protected readonly choices = computed(() => {
    const { plan, plan_choices } = this.p();
    const best: { id: string; name: string; eases: number | null }[] = plan_choices;
    const planned = plan?.break;
    if (!planned || best.some((b) => b.id === planned.id)) return best;
    return [...best, { ...planned, eases: null }];
  });
  protected readonly at = computed(() => hourText(this.time()?.hour ?? 0));

  open(): void {
    const { plan, plan_choices } = this.p();
    this.choice.set(plan ? (plan.break?.id ?? NONE) : (plan_choices[0]?.id ?? NONE));
    this.openedAt.set(Date.now());
    this.failed.set(false);
    this.sheet().open();
  }

  protected close(): void {
    this.sheet().close();
  }

  protected save(): Promise<void> {
    const hour = this.time()!.hour;
    return this.write('saved', () =>
      firstValueFrom(this.api.set({ hour, break_id: this.choice() || null })),
    );
  }

  protected cancelPlan(): Promise<void> {
    return this.write('cancelled', () => firstValueFrom(this.api.cancel()));
  }

  private async write(done: 'saved' | 'cancelled', action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      await action();
      this.close();
      this.changed.emit(done);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
