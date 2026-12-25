import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { IntensityChipsComponent } from '../../shared/ui/intensity-chips/intensity-chips.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SelectFieldComponent } from '../../shared/ui/select-field/select-field.component';
import { lastRun } from './wave-path';
import { WaveStore, type Answers } from './wave.store';

/**
 * After a capsize break: how strong it was, how strong it is, and what stirred it, all asked only
 * now and all optional. Then the same three endings as any wave.
 */
@Component({
  selector: 'crest-capsize-close-page',
  imports: [
    AlertComponent,
    BottomBarComponent,
    ButtonComponent,
    IntensityChipsComponent,
    PageTitleComponent,
    SelectFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page-narrow flex flex-1 flex-col gap-4 sm:gap-6' },
  template: `<div class="flex flex-col gap-2">
      <crest-page-title>How's the wave now?</crest-page-title>
      <p class="text-sm text-muted">You made it through a break. Answer what you like.</p>
    </div>
    @if (store.error(); as e) {
      <crest-alert [message]="e.message" />
    }
    <form
      class="flex flex-1 flex-col gap-4 sm:gap-6"
      (submit)="$event.preventDefault(); store.rodeItOutAfter(answers())"
    >
      <crest-intensity-chips
        legend="How strong was it when you tapped?"
        clear="legend"
        [(value)]="before"
      />
      <crest-intensity-chips legend="How strong is it now?" clear="legend" [(value)]="now" />
      <crest-select-field
        label="What stirred it up? (optional)"
        placeholder="Choose a swell"
        [options]="swells()"
        [(value)]="swell"
      />
      <crest-bottom-bar>
        <button crest-button type="submit" [full]="true" icon="waves" [disabled]="store.busy()">
          I rode it out
        </button>
        <button
          crest-button
          type="button"
          variant="secondary"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.stillRidingAfter(answers())"
        >
          I'm still riding
        </button>
        <button
          crest-button
          type="button"
          variant="slip"
          [full]="true"
          [disabled]="store.busy()"
          (click)="store.slipAfter(answers())"
        >
          I slipped
        </button>
      </crest-bottom-bar>
    </form>`,
})
export class CapsizeClosePage {
  protected readonly store = inject(WaveStore);

  // Start from what is already saved, so a reload or Back loses nothing.
  private readonly session = this.store.session();
  private readonly run = this.session ? lastRun(this.session) : null;
  protected readonly before = signal<number | null>(this.run?.intensity_before ?? null);
  protected readonly now = signal<number | null>(this.run?.intensity_after ?? null);
  protected readonly swell = signal<string | null>(this.session?.swell_id ?? null);

  protected readonly swells = computed(() =>
    (this.store.swells.value()?.swells ?? []).map((s) => ({ id: s.id, label: s.name })),
  );

  protected answers(): Answers {
    return { before: this.before(), now: this.now(), swell: this.swell() };
  }
}
