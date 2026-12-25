import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiError } from '../../core/http/api-error';

/** Home: the greeting, the three ways in, and the "how did it go?" card for an unfinished wave. */
@Injectable()
export class HomeStore {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  readonly greeting = rxResource({ stream: () => this.api.greeting() });
  readonly open = rxResource({ stream: () => this.api.openSession() });
  readonly error = signal<ApiError | null>(null);
  readonly busy = signal(false);

  /** The unfinished craving, if any. While there is one the other actions stay out of the way. */
  readonly wave = computed(() => {
    const s = this.open.value()?.session;
    return s?.entry === 'craving' ? s : null;
  });
  readonly checkBackDue = computed(() => this.open.value()?.check_back_due ?? false);

  async checkIn(): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.startSession({ entry: 'ok_checkin' }));
      await this.router.navigateByUrl('/checked-in');
    });
  }

  async startWave(): Promise<void> {
    await this.run(async () => {
      const s = await firstValueFrom(this.api.startSession({ entry: 'craving' }));
      await this.router.navigate(['/s', s.id]);
    });
  }

  /** "I'm about to capsize": one tap to a running break, nothing asked first. */
  async capsize(): Promise<void> {
    await this.run(async () => {
      const s = await firstValueFrom(this.api.capsize());
      const run = s.active_break;
      await this.router.navigate(run ? ['/s', s.id, 'b', run.break_id] : ['/s', s.id]);
    });
  }

  /** "I rode it out" straight from the card. */
  async rodeIt(): Promise<void> {
    const wave = this.wave();
    if (!wave) return;
    await this.run(async () => {
      await firstValueFrom(this.api.updateSession(wave.id, { outcome: 'rode_it_out' }));
      await this.router.navigate(['/s', wave.id, 'ridden']);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      this.error.set(e);
      this.open.reload();
    } finally {
      this.busy.set(false);
    }
  }
}
