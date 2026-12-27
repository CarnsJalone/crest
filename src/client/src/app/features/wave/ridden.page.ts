import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiError } from '../../core/http/api-error';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { NextTimeNoteComponent } from '../../shared/ui/next-time-note/next-time-note.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import { PAGE } from '../../shared/page';
import { NotesApi } from '../support/notes-api';
import { WaveStore } from './wave.store';

/** One wave's note as this page knows it. */
interface Draft {
  readonly sid: string;
  readonly askSwell: boolean;
  textTouched: boolean;
  swellTouched: boolean;
  /** The text field has held the saved note. */
  shown: boolean;
  saved: { text: string; swell: string | null };
  loaded: boolean;
  loading: Promise<void>;
}

/** The wave is over, and it was ridden. Celebrate warmly; the headline stat is "waves ridden". */
@Component({
  selector: 'crest-ridden-page',
  imports: [
    AlertComponent,
    BottomBarComponent,
    ButtonComponent,
    NextTimeNoteComponent,
    PageTitleComponent,
    RouterLink,
    StatComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<div class="mt-10 flex flex-col gap-4">
      <crest-page-title>You rode it out.</crest-page-title>
      @if (store.session(); as s) {
        @if (s.intensity_start && s.intensity_end) {
          <p class="text-lg">
            It went from {{ s.intensity_start }} to {{ s.intensity_end }}. Waves fall.
          </p>
        } @else {
          <p class="text-lg">That one passed. They do.</p>
        }
      }
      @if (summary.value(); as sum) {
        <div class="grid grid-cols-2 gap-3">
          <crest-stat [value]="sum.waves_ridden_total" label="waves ridden" />
          <crest-stat [value]="sum.waves_ridden_week" label="this week" tone="plain" />
        </div>
      }
    </div>
    @if (failed()) {
      <crest-alert
        message="Couldn't save your note just now. It's still here; leave again to carry on."
      />
    }
    <crest-next-time-note
      hint="Optional. What helped, or what to try."
      [askSwell]="askSwell()"
      [options]="choices()"
      [swellKnown]="!askSwell()"
      [swell]="swell()"
      (swellChange)="pickSwell($event)"
      [text]="text()"
      (textChange)="type($event)"
    />
    <crest-bottom-bar>
      <a crest-button routerLink="/" [full]="true">Back home</a>
    </crest-bottom-bar>`,
})
export class RiddenPage {
  protected readonly store = inject(WaveStore);
  private readonly api = inject(ApiClient);
  private readonly notes = inject(NotesApi);
  protected readonly summary = rxResource({ stream: () => this.api.summary() });

  protected readonly text = signal('');
  protected readonly swell = signal<string | null>(null);
  protected readonly failed = signal(false);
  /** The wave never got a swell (a capsize), so the note asks for one. */
  protected readonly askSwell = computed(() => this.store.session()?.swell_id == null);
  protected readonly choices = computed(
    () => this.store.swells.value()?.swells.map((s) => ({ id: s.id, label: s.name })) ?? [],
  );

  /** The note of the wave on screen; null until there is one. */
  private draft: Draft | null = null;
  private saving: Promise<boolean> | null = null;

  constructor() {
    // Going back through history can move to another wave without remaking this page.
    const sid = computed(() => this.store.session()?.id);
    effect(() => {
      const id = sid();
      if (id) untracked(() => this.show(id));
    });
  }

  private show(sid: string): void {
    const last = this.draft;
    if (last?.sid === sid) return;
    if (last) {
      // Leaving a wave this way runs no guard, so keep what was typed on it.
      void this.write(last, this.text(), this.swell()).catch(() => undefined);
      this.text.set('');
      this.swell.set(null);
      this.failed.set(false);
      this.saving = null;
    }
    const draft: Draft = {
      sid,
      askSwell: this.askSwell(),
      textTouched: false,
      swellTouched: false,
      shown: false,
      saved: { text: '', swell: null },
      loaded: false,
      loading: Promise.resolve(),
    };
    this.draft = draft;
    draft.loading = this.prefill(draft);
  }

  /** A reload or Back shows what was saved, without ever overwriting what is being typed. */
  private async prefill(draft: Draft): Promise<void> {
    try {
      const { note } = await firstValueFrom(this.notes.forSession(draft.sid));
      draft.loaded = true;
      if (!note) return;
      draft.saved = { text: note.text, swell: note.swell_id };
      if (this.draft !== draft) return; // they have moved to another wave
      // Each field on its own: picking a swell must not leave the text looking erased.
      if (!draft.textTouched) {
        this.text.set(note.text);
        draft.shown = true;
      }
      if (!draft.swellTouched) this.swell.set(note.swell_id);
    } catch {
      // The field just starts empty.
    }
  }

  protected type(text: string): void {
    this.text.set(text);
    if (this.draft) this.draft.textTouched = true;
  }

  protected pickSwell(swell: string | null): void {
    this.swell.set(swell);
    if (this.draft) this.draft.swellTouched = true;
  }

  /** Writes what they changed on `draft`'s wave; nothing they did not touch can delete or clear. */
  private async write(draft: Draft, typed: string, picked: string | null): Promise<void> {
    if (!draft.textTouched && !draft.swellTouched) return;
    // A swell alone says nothing about the text: wait to learn what the note says.
    if (!draft.textTouched) await draft.loading;
    const text = draft.textTouched ? typed.trim() : draft.saved.text;
    // Blank deletes, and only a note they have had in front of them can be deleted.
    if (!text && !(draft.textTouched && draft.shown)) return;
    // Left out, the server keeps the swell the note already has.
    const swell = draft.askSwell && (draft.swellTouched || draft.loaded);
    const value = draft.askSwell && draft.swellTouched ? picked : draft.saved.swell;
    if (text === draft.saved.text && value === draft.saved.swell) return;
    await firstValueFrom(
      this.notes.saveForSession(draft.sid, {
        text: text || null,
        ...(swell && { swell_id: value }),
      }),
    );
    draft.saved = { text, swell: value };
    draft.shown = true;
  }

  /** The route's `canDeactivate`. A failed save holds them once; the next try lets them go. */
  leave(): Promise<boolean> {
    this.saving ??= this.save().finally(() => (this.saving = null));
    return this.saving;
  }

  private async save(): Promise<boolean> {
    if (!this.draft) return true;
    try {
      await this.write(this.draft, this.text(), this.swell());
      return true;
    } catch (e) {
      // Signed out: the sign-in page must not be held back.
      if (this.failed() || (e instanceof ApiError && e.status === 401)) return true;
      this.failed.set(true);
      return false;
    }
  }
}
