import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  inject,
  input,
  ElementRef,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ReportsApi } from '../reports-api';
import { ReportsStore } from '../reports.store';

/**
 * "Suggest it first": the break moves to the top of every swell that offers it. Once it has, the
 * button becomes a line saying so, with Undo; focus stays on whichever control replaced the one
 * pressed, and the change is announced politely.
 */
@Component({
  selector: 'crest-suggest-first',
  imports: [ButtonComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `<div aria-live="polite">
      @if (first()) {
        <div class="flex items-center gap-3">
          <crest-icon name="check" />
          <p class="min-w-0 flex-1">It goes first when a swell offers it.</p>
          <button
            #undo
            crest-button
            type="button"
            variant="ghost"
            size="compact"
            [disabled]="busy()"
            (click)="restore()"
          >
            Undo
          </button>
        </div>
      }
    </div>
    @if (!first()) {
      <button
        #suggest
        crest-button
        type="button"
        class="lg:w-fit"
        [disabled]="busy()"
        (click)="choose()"
      >
        Suggest it first
      </button>
    }
    @if (failed()) {
      <p class="text-sm text-on-coral-soft" role="alert">That didn't save. Try again.</p>
    }`,
})
export class SuggestFirstComponent {
  readonly breakId = input.required<string>();
  readonly isFirst = input(false);

  private readonly api = inject(ReportsApi);
  private readonly store = inject(ReportsStore);
  private readonly injector = inject(Injector);
  protected readonly first = linkedSignal(() => this.isFirst());
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  private readonly undoButton = viewChild('undo', { read: ElementRef<HTMLElement> });
  private readonly suggestButton = viewChild('suggest', { read: ElementRef<HTMLElement> });

  protected choose(): Promise<void> {
    return this.save(async () => {
      const before = (await firstValueFrom(this.api.settings())).first_break_id;
      await firstValueFrom(this.api.updateSettings({ first_break_id: this.breakId() }));
      if (before !== this.breakId()) this.store.previousFirst.set(this.breakId(), before);
      this.first.set(true);
    });
  }

  protected restore(): Promise<void> {
    return this.save(async () => {
      const previous = this.store.previousFirst.get(this.breakId()) ?? null;
      await firstValueFrom(this.api.updateSettings({ first_break_id: previous }));
      this.first.set(false);
    });
  }

  private async save(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      await work();
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
      afterNextRender(
        () => (this.first() ? this.undoButton() : this.suggestButton())?.nativeElement.focus(),
        { injector: this.injector },
      );
    }
  }
}
