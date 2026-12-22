import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { BREAK_MINUTES, CHECK_BACK_MINUTES, GeneralStore } from './general.store';

/** `/settings/general`: the default break timer and when crest checks back in. */
@Component({
  selector: 'crest-general-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    LockBadgeComponent,
    PageTitleComponent,
    TextFieldComponent,
  ],
  providers: [GeneralStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings" label="Settings" />
    <crest-page-title>General</crest-page-title>
    @if (store.overview.value()) {
      @if (store.savingOff()) {
        <crest-alert message="Saving is turned off on this server." />
      } @else if (store.locked()) {
        <div
          class="flex flex-col gap-2 rounded-2xl border border-dashed border-line-strong bg-raised p-4"
        >
          <crest-lock-badge />
          <p>
            These come from <code>crest.yaml</code> in your config files. Change them there; they
            will show up here after a restart.
          </p>
        </div>
      }
      @if (store.error(); as e) {
        @if (!store.issues().length) {
          <crest-alert [message]="e.message" />
        }
      }
      @if (store.saved()) {
        <p role="status" class="rounded-lg bg-primary-soft px-3 py-2 text-on-primary-soft">
          Saved.
        </p>
      }
      <form class="flex flex-1 flex-col gap-5" (submit)="$event.preventDefault(); save()">
        <fieldset class="flex flex-col gap-5" [disabled]="store.locked()">
          <div class="flex flex-col gap-1">
            <crest-text-field
              label="Default break timer (minutes)"
              hint="Every break starts with this long, unless it sets its own. You can add more time while it runs."
              [value]="breakMinutes()"
              (valueChange)="breakMinutes.set($event)"
            />
            @for (m of store.messages('/break_minutes'); track m) {
              <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
            }
          </div>
          <div class="flex flex-col gap-1">
            <crest-text-field
              label="Check back after (minutes)"
              hint="How long a wave can sit open before crest asks how it's going."
              [value]="checkBack()"
              (valueChange)="checkBack.set($event)"
            />
            @for (m of store.messages('/check_back_minutes'); track m) {
              <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
            }
          </div>
        </fieldset>
        @if (!store.locked()) {
          <button crest-button type="submit" icon="check" [full]="true" [disabled]="store.busy()">
            Save
          </button>
        }
      </form>
    }`,
})
export class GeneralPage {
  protected readonly store = inject(GeneralStore);
  protected readonly breakMinutes = signal('');
  protected readonly checkBack = signal('');
  private loaded = false;

  constructor() {
    effect(() => {
      if (!this.store.overview.value() || this.loaded) return;
      const b = this.store.breakMinutes();
      const c = this.store.checkBackMinutes();
      untracked(() => {
        this.breakMinutes.set(String(b));
        this.checkBack.set(String(c));
        this.loaded = true;
      });
    });
  }

  protected save(): void {
    // A blank or nonsense entry falls back to the default; the server still has the last word.
    const num = (v: string, fallback: number) => {
      const n = Math.trunc(Number(v));
      return Number.isFinite(n) && v.trim() !== '' ? n : fallback;
    };
    void this.store.save(
      num(this.breakMinutes(), BREAK_MINUTES.fallback),
      num(this.checkBack(), CHECK_BACK_MINUTES.fallback),
    );
  }
}
