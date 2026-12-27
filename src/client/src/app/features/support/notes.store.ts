import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Note, NoteUpdate } from '../../core/api/models';
import { ApiError } from '../../core/http/api-error';
import { NotesApi } from './notes-api';

const WORDS: Record<string, string> = {
  invalid: "That didn't look right. A note needs some words, up to 2000 characters.",
  not_found: 'That note is already gone.',
};

/** The Returning Notes page's state. Every write is followed by what the server now says. */
@Injectable()
export class NotesStore {
  private readonly api = inject(NotesApi);
  /** Newest first; null until the first load. */
  readonly notes = signal<readonly Note[] | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);

  async load(): Promise<void> {
    try {
      this.notes.set((await firstValueFrom(this.api.all())).notes);
    } catch {
      this.error.set("Couldn't load your notes. Try again in a moment.");
    }
  }

  update(id: string, body: NoteUpdate): Promise<string> {
    return this.write(() => firstValueFrom(this.api.update(id, body)));
  }

  remove(id: string): Promise<string> {
    return this.write(() => firstValueFrom(this.api.remove(id)));
  }

  /** Empty when it worked, else the words for it. Whoever asked decides where they show. */
  private async write(run: () => Promise<unknown>): Promise<string> {
    this.busy.set(true);
    this.error.set('');
    try {
      await run();
      await this.load();
      return '';
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      await this.load(); // the page may be out of date (another tab)
      return WORDS[code] ?? "Couldn't save that. Try again in a moment.";
    } finally {
      this.busy.set(false);
    }
  }
}
