import { Injectable, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiError } from '../../core/http/api-error';
import { resumePath } from '../wave/wave-path';

const UUID = /^[0-9a-f-]{36}$/;

/** "I slipped": always reachable, optionally attached to the wave being ridden (`?sid=`). */
@Injectable()
export class SlipStore {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  /** The wave this slip belongs to, if the link carried one. */
  readonly sid = (() => {
    const v = inject(ActivatedRoute).snapshot.queryParamMap.get('sid');
    return v && UUID.test(v) ? v : null;
  })();

  readonly error = signal<ApiError | null>(null);
  readonly busy = signal(false);
  readonly swells = rxResource({ stream: () => this.api.swells() });

  /** Only an open craving can take the slip; anything else is a brand new slip (null). */
  readonly current = rxResource({
    params: () => this.sid ?? undefined,
    stream: ({ params }) =>
      this.api.session(params).pipe(
        map((s) => (s.outcome === null && s.entry === 'craving' ? s : null)),
        catchError(() => of(null)),
      ),
  });

  /** Where the back link goes: the open wave if there is one, else home. */
  get back(): string[] {
    const c = this.current.value();
    if (!this.sid || !c) return ['/'];
    return resumePath(c);
  }

  async submit(swellId: string | null, note: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const target = await this.target();
      if (target === 'logged') return void (await this.router.navigateByUrl('/slip/logged'));
      await firstValueFrom(
        this.api.slip(
          { swell_id: swellId, next_time_note: note.trim() || null },
          target ?? undefined,
        ),
      );
      await this.router.navigateByUrl('/slip/logged');
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      this.error.set(e);
    } finally {
      this.busy.set(false);
    }
  }

  /** The session to attach to, `null` for a new slip, or 'logged' if it was already logged. */
  private async target(): Promise<string | null | 'logged'> {
    if (!this.sid) return null;
    try {
      const s = await firstValueFrom(this.api.session(this.sid));
      if (s.outcome === 'slipped') return 'logged'; // resubmitted: it is already in
      return s.outcome === null && s.entry === 'craving' ? this.sid : null;
    } catch (e) {
      if (e instanceof ApiError && e.is('not_found', 'invalid')) return null;
      throw e;
    }
  }
}
