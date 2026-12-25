import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ContactIn, Support, SupportUpdate } from '../../core/api/models';
import { ApiError } from '../../core/http/api-error';
import { SupportApi } from './support-api';

const WORDS: Record<string, string> = {
  contact_limit: 'Three is the most. Remove one first.',
  invalid: "That didn't look right. Check the name and number.",
  not_found: 'That contact is already gone.',
};

/** The Trusted Contacts page's state. Every write is followed by what the server now says. */
@Injectable()
export class TrustedContactsStore {
  private readonly api = inject(SupportApi);
  readonly support = signal<Support | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);

  async load(): Promise<void> {
    try {
      this.support.set(await firstValueFrom(this.api.get()));
    } catch {
      this.error.set("Couldn't load your contacts. Try again in a moment.");
    }
  }

  update(body: SupportUpdate): Promise<boolean> {
    return this.write(() => firstValueFrom(this.api.update(body)));
  }

  add(body: ContactIn): Promise<boolean> {
    return this.write(() => firstValueFrom(this.api.add(body)));
  }

  change(id: string, body: ContactIn): Promise<boolean> {
    return this.write(() => firstValueFrom(this.api.change(id, body)));
  }

  remove(id: string): Promise<boolean> {
    return this.write(() => firstValueFrom(this.api.remove(id)));
  }

  private async write(run: () => Promise<unknown>): Promise<boolean> {
    this.busy.set(true);
    this.error.set('');
    try {
      await run();
      await this.load();
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      await this.load(); // the page may be out of date (another tab)
      this.error.set(WORDS[code] ?? "Couldn't save that. Try again in a moment.");
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
