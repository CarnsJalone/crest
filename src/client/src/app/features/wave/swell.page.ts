import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { RandomizerComponent, type Picked } from '../../shared/ui/randomizer/randomizer.component';
import { ReturningNotesComponent } from '../../shared/ui/returning-notes/returning-notes.component';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { PAGE } from '../../shared/page';
import { RememberWhyComponent } from './remember-why.component';
import { WaveStore } from './wave.store';

/** How long to let the "I can't decide" result sit on screen before opening it. */
const SETTLE_MS = 700;

/** Step 3: the breaks for this swell, plus "I can't decide". Also where "still riding" lands. */
@Component({
  selector: 'crest-swell-page',
  imports: [
    BackLinkComponent,
    OptionCardComponent,
    PageTitleComponent,
    RandomizerComponent,
    RememberWhyComponent,
    ReturningNotesComponent,
    RouterLink,
    SafetyFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `@if (store.swell(); as detail) {
      <crest-back-link [to]="['/s', store.sid]" label="All swells" />
      <crest-page-title>{{ detail.swell.name }}</crest-page-title>
      @if (detail.swell.description) {
        <p class="text-lg text-muted">{{ detail.swell.description }}</p>
      }
      @if (store.notes().length) {
        <crest-returning-notes [notes]="store.notes()" (hide)="hideNote($event)" />
      }
      <p class="font-medium">
        {{ tried().size ? 'Still riding. Pick one more thing to try:' : 'Pick one thing to try:' }}
      </p>
      @if (picks().length > 1) {
        <crest-randomizer [items]="picks()" [(active)]="active" (chosen)="onPicked($event)" />
      }
      <div
        class="tide-list"
        [class.pointer-events-none]="locked()"
        [class.tide-instant]="locked()"
        [attr.aria-disabled]="locked() ? 'true' : null"
        [attr.inert]="locked() ? '' : null"
      >
        @for (b of detail.breaks; track b.id) {
          <a
            crest-option-card
            [routerLink]="['/s', store.sid, 'b', b.id]"
            [heading]="b.name"
            [detail]="b.summary ?? b.description ?? ''"
            [icon]="b.icon ?? 'circle'"
            [tag]="tried().has(b.id) ? 'Tried this wave' : ''"
            [compact]="true"
            [lit]="active() === b.id"
          ></a>
        }
      </div>
      @if (store.principles.value(); as principles) {
        @if (principles.length) {
          <crest-remember-why
            [principles]="principles"
            (seen)="store.log({ type: 'principle_viewed', principle_id: $event })"
          />
        }
      }
      <crest-safety-footer [sid]="store.sid" class="mt-auto" />
    }
    <p class="sr-only" aria-live="polite">{{ announcement() }}</p>`,
})
export class SwellPage {
  protected readonly store = inject(WaveStore);
  protected readonly picks = computed(
    () => this.store.swell()?.breaks.map((b) => ({ id: b.id, title: b.name })) ?? [],
  );

  /** The breaks this wave has already run (they stay selectable). */
  protected readonly tried = computed(
    () =>
      new Set(
        (this.store.session()?.break_runs ?? [])
          .filter((r) => r.result !== 'skipped') // swapped away: never tried
          .map((r) => r.break_id),
      ),
  );

  /** Said to screen readers after a note is hidden (the row, and maybe the panel, is gone). */
  protected readonly announcement = signal('');

  protected async hideNote(id: string): Promise<void> {
    this.announcement.set('');
    this.announcement.set(
      (await this.store.hideNote(id))
        ? 'Hidden. You can bring it back on your notes page.'
        : "That didn't work. Try again in a moment.",
    );
  }

  /** The break being lit by "I can't decide" (an id). */
  protected readonly active = signal<string | null>(null);
  private readonly picker = viewChild(RandomizerComponent);
  private readonly settling = signal(false);
  /** While the shuffle runs and settles, the rows ignore taps, so a tap cannot race the pick. */
  protected readonly locked = computed(
    () => (this.picker()?.spinning() ?? false) || this.settling(),
  );

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Leaving during the pause must not log a pick or navigate afterwards.
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected onPicked(p: Picked): void {
    this.settling.set(true);
    this.timer = setTimeout(
      () => void this.store.picked(p.id, p.candidates).finally(() => this.settling.set(false)),
      SETTLE_MS,
    );
  }
}
