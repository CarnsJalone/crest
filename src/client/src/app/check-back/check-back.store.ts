import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { ApiClient } from '../core/api/api-client';
import type { CheckBack } from '../core/api/models';
import { ApiError } from '../core/http/api-error';
import { CheckBackApi } from './check-back-api';

/** setTimeout cannot wait longer than this (about 24.8 days). */
const MAX_DELAY = 2 ** 31 - 1;

/**
 * Asks "how did it go?" when the server says it is time, wherever the person is in the app.
 *
 * The server owns the clock (`due_at`); this only reads it. A prompt stays quiet inside the
 * craving flow, the slip screens and home, which already ask the question themselves, and shows
 * up the moment they leave.
 */
@Injectable()
export class CheckBackStore {
  private readonly api = inject(CheckBackApi);
  private readonly main = inject(ApiClient);
  private readonly router = inject(Router);

  private pending: readonly CheckBack[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly told = new Set<string>();

  /** The prompt being shown, if any. */
  readonly active = signal<CheckBack | null>(null);
  readonly busy = signal(false);

  constructor() {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void this.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const nav = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => void this.refresh());
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisible);
      nav.unsubscribe();
      clearTimeout(this.timer);
    });
    void this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      this.pending = await firstValueFrom(this.api.pending());
    } catch {
      return; // offline or the server is busy: try again on the next visit or page
    }
    this.evaluate();
  }

  /** Pages that already ask how the wave is going (or are no place for a pop-up). */
  private quiet(): boolean {
    const url = this.router.url.split(/[?#]/)[0] ?? '';
    return url === '/' || ['/s/', '/slip', '/checked-in'].some((p) => url.startsWith(p));
  }

  private evaluate(): void {
    clearTimeout(this.timer);
    if (this.quiet()) {
      this.active.set(null);
      return;
    }
    const now = Date.now();
    const due = this.pending.find((c) => Date.parse(c.due_at) <= now);
    if (due) {
      if (this.active()?.id !== due.id) {
        this.active.set(due);
        if (!this.told.has(due.id)) {
          this.told.add(due.id);
          // Tell the server it was shown, so nothing else needs to send it.
          void firstValueFrom(this.api.seen(due.id)).catch(() => undefined);
        }
      }
      return;
    }
    this.active.set(null);
    const next = this.pending[0];
    if (next) {
      const wait = Math.min(Math.max(Date.parse(next.due_at) - now, 0) + 250, MAX_DELAY);
      this.timer = setTimeout(() => this.evaluate(), wait);
    }
  }

  /** A break timer's card: go back to the break, where Done and more time live. */
  async toBreak(): Promise<void> {
    const cb = this.active();
    if (!cb) return;
    this.active.set(null);
    await this.router.navigateByUrl(cb.url);
  }

  async rodeItOut(): Promise<void> {
    const cb = this.active();
    if (!cb) return;
    await this.run(async () => {
      await firstValueFrom(this.main.updateSession(cb.session_id, { outcome: 'rode_it_out' }));
      await this.router.navigate(['/s', cb.session_id, 'ridden']);
    });
  }

  async slipped(): Promise<void> {
    const cb = this.active();
    if (!cb) return;
    this.active.set(null);
    await this.router.navigate(['/slip'], { queryParams: { sid: cb.session_id } });
  }

  /** "Still riding": ask again in a few minutes. The last snooze just closes the card. */
  async snooze(minutes: 3 | 5 | 10 = 5): Promise<void> {
    const cb = this.active();
    if (!cb) return;
    if (!cb.can_snooze) {
      this.pending = this.pending.filter((c) => c.id !== cb.id);
      this.active.set(null);
      return;
    }
    await this.run(() => firstValueFrom(this.api.snooze(cb.id, minutes)).then(() => undefined));
  }

  /** A write: busy flag; a wave that already ended just clears the prompt. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    } finally {
      this.busy.set(false);
      await this.refresh();
    }
  }
}
