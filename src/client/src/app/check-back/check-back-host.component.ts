import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  afterRenderEffect,
  inject,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import { ButtonComponent } from '../shared/ui/button/button.component';
import { IconComponent } from '../shared/ui/icon/icon.component';
import { CheckBackStore } from './check-back.store';
import { planSentence } from './plan-words';

/**
 * "How's the water?": a small card, lower right on desktop and above the bottom nav on a phone.
 * It does not take focus or block the page; a screen reader hears it politely. While it is up the
 * page gets room below, so on a phone nothing stays hidden behind it.
 */
@Component({
  selector: 'crest-check-back-host',
  imports: [ButtonComponent, IconComponent],
  providers: [CheckBackStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (store.plan(); as plan) {
      <aside
        #card
        role="region"
        aria-label="How's the water?"
        aria-live="polite"
        class="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-ink shadow-xl lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-96"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex min-w-0 flex-col gap-1 wrap-break-word">
            <h2 class="text-lg font-semibold">How's the water?</h2>
            <p class="text-muted">{{ sentence(plan) }}</p>
          </div>
          <button
            type="button"
            class="tap -mt-2 -mr-2 flex items-center justify-center rounded-full text-muted"
            [disabled]="store.busy()"
            (click)="store.calm()"
          >
            <crest-icon name="x" label="Waters are calm" />
          </button>
        </div>
        <button
          crest-button
          icon="waves"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.startPlan()"
        >
          {{ plan.break ? 'Start it now' : "There's a wave swelling" }}
        </button>
        <button
          crest-button
          variant="ghost"
          [full]="true"
          [strong]="true"
          [disabled]="store.busy()"
          (click)="store.calm()"
        >
          Waters are calm
        </button>
      </aside>
    }
    @if (store.active(); as cb) {
      <aside
        #card
        role="region"
        aria-label="How's the water?"
        aria-live="polite"
        class="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-ink shadow-xl lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-96"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold">How's the water?</h2>
            <p class="text-muted">
              {{
                cb.reason === 'break_timer'
                  ? 'Your break is up. How is the wave now?'
                  : 'You have been riding for a while. How is it going?'
              }}
            </p>
          </div>
          <button
            type="button"
            class="tap -mt-2 -mr-2 flex items-center justify-center rounded-full text-muted"
            [disabled]="store.busy()"
            (click)="store.snooze()"
          >
            <crest-icon name="x" label="Not now" />
          </button>
        </div>
        @if (cb.reason === 'break_timer') {
          <button
            crest-button
            variant="secondary"
            icon="check"
            [full]="true"
            [disabled]="store.busy()"
            (click)="store.toBreak()"
          >
            Back to my break
          </button>
        }
        <button
          crest-button
          icon="waves"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.rodeItOut()"
        >
          I rode it out
        </button>
        <button
          crest-button
          variant="slip"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.slipped()"
        >
          I slipped
        </button>
        @if (cb.can_snooze) {
          <button
            crest-button
            variant="ghost"
            [full]="true"
            [disabled]="store.busy()"
            (click)="store.snooze()"
          >
            Still riding. Ask again in 5 minutes
          </button>
        }
      </aside>
    }`,
})
export class CheckBackHostComponent {
  protected readonly store = inject(CheckBackStore);
  protected readonly sentence = planSentence;
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    afterRenderEffect(() => {
      const height = this.card()?.nativeElement.offsetHeight;
      if (height) root.style.setProperty('--card-room', `${height + 12}px`);
      else root.style.removeProperty('--card-room');
    });
    inject(DestroyRef).onDestroy(() => root.style.removeProperty('--card-room'));
  }
}
