import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { BreakApi } from './breaks/break-api';
import type { BreakRun, NewEvent, Session, SwellDetail } from '../../core/api/models';
import type { ExtendMinutes } from '../../shared/ui/extend-chips/extend-chips.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ApiError } from '../../core/http/api-error';

/** Where a failed write on a finished wave should land. */
type Intent = 'close' | 'other';

/**
 * One craving session in progress (`/s/:sid`). Provided on that route, so it lives exactly as
 * long as the flow. Holds the session and its swell; pages render signals and call methods.
 */
@Injectable()
export class WaveStore {
  private readonly api = inject(ApiClient);
  private readonly breakApi = inject(BreakApi);
  private readonly router = inject(Router);

  constructor() {
    registerIcons(CHOICE_ICONS); // swells and breaks may show any of these
  }

  /** The session this store is on; set by the route guard (route params are not known earlier). */
  sid = '';
  readonly session = signal<Session | null>(null);
  readonly swell = signal<SwellDetail | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly busy = signal(false);

  /** The break running on this wave, if any. While it runs it locks the wave to its page. */
  readonly activeBreak = computed(() => this.session()?.active_break ?? null);

  readonly swells = rxResource({ stream: () => this.api.swells() });
  /** Principles shown behind "Remember why". */
  readonly principles = rxResource({ stream: () => this.api.principles('global') });

  /** Point the store at a session; a different one starts from a clean slate. */
  open(sid: string): void {
    if (sid === this.sid) return;
    this.sid = sid;
    this.session.set(null);
    this.swell.set(null);
    this.error.set(null);
  }

  /** Fetch the session (and its swell, once chosen). `null` if it does not exist. */
  async refresh(): Promise<Session | null> {
    try {
      const session = await firstValueFrom(this.api.session(this.sid));
      this.session.set(session);
      if (session.swell_id && this.swell()?.swell.id !== session.swell_id) {
        this.swell.set(await firstValueFrom(this.api.swell(session.swell_id)));
      }
      return session;
    } catch (e) {
      if (e instanceof ApiError && e.is('not_found', 'invalid')) return null;
      throw e;
    }
  }

  /** Whether this session takes a rating, i.e. its swell has intensity on (default: yes). */
  get rates(): boolean {
    return this.swell()?.swell.intensity ?? true;
  }

  async chooseSwell(swellId: string): Promise<void> {
    const done = await this.act('other', async () => {
      const session = await firstValueFrom(this.api.updateSession(this.sid, { swell_id: swellId }));
      return { session, swell: await firstValueFrom(this.api.swell(swellId)) };
    });
    if (!done) return;
    this.session.set(done.session);
    this.swell.set(done.swell);
    await this.router.navigate(['/s', this.sid, this.rates ? 'rate' : 'w']);
  }

  /** Save the opening rating (optional), then show the swell's breaks. */
  async rate(value: number | null): Promise<void> {
    if (value !== null) {
      const session = await this.act('other', () =>
        firstValueFrom(this.api.updateSession(this.sid, { intensity_start: value })),
      );
      if (!session) return;
      this.session.set(session);
    }
    await this.router.navigate(['/s', this.sid, 'w']);
  }

  /** "I can't decide" landed on a break: log it, then open it. */
  async picked(breakId: string, candidates: number): Promise<void> {
    await this.log({ type: 'random_pick', break_id: breakId, payload: { candidates } });
    await this.router.navigate(['/s', this.sid, 'b', breakId]);
  }

  private setRun(run: BreakRun | null): void {
    this.session.update((s) => (s ? { ...s, active_break: run } : s));
  }

  /** Start a break (it locks the wave and starts its timer); `null` if it could not start. */
  async startBreak(breakId: string): Promise<BreakRun | null> {
    const run = await this.act('other', () =>
      firstValueFrom(this.breakApi.start(this.sid, breakId)),
    );
    if (!run) return null;
    this.setRun(run);
    return run;
  }

  /** Add minutes to the running break. */
  async extendBreak(minutes: ExtendMinutes): Promise<void> {
    const run = await this.act('other', () =>
      firstValueFrom(this.breakApi.extend(this.sid, minutes)),
    );
    if (run) this.setRun(run);
  }

  /** The Done button: free the wave, then ask how it is now. */
  async finishBreak(): Promise<void> {
    const done = await this.act('other', async () => {
      await firstValueFrom(this.breakApi.finish(this.sid));
      return true;
    });
    // "No break is running" means it was already finished elsewhere: carry on all the same.
    if (!done && !this.error()?.is('no_active_break')) return;
    this.setRun(null);
    await this.router.navigate(['/s', this.sid, 'close']);
  }

  /** "I'm still riding": the wave stays open; go pick another break for the same swell. */
  async stillRiding(intensity: number | null): Promise<void> {
    const session = await this.act('close', () =>
      firstValueFrom(this.breakApi.stillRiding(this.sid, intensity)),
    );
    if (!session) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'w']);
  }

  /** "I slipped" from the close page: keep the rating they gave, then go to the slip screens. */
  async slipFromClose(intensityEnd: number | null): Promise<void> {
    if (intensityEnd !== null) {
      const session = await this.act('close', () =>
        firstValueFrom(this.api.updateSession(this.sid, { intensity_end: intensityEnd })),
      );
      if (!session) return;
      this.session.set(session);
    }
    await this.router.navigate(['/slip'], { queryParams: { sid: this.sid } });
  }

  /** Close with "I rode it out" and an optional ending rating. */
  async rodeItOut(intensityEnd: number | null): Promise<void> {
    const session = await this.act('close', () =>
      firstValueFrom(
        this.api.updateSession(this.sid, {
          outcome: 'rode_it_out',
          ...(intensityEnd !== null && { intensity_end: intensityEnd }),
        }),
      ),
    );
    if (!session) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'ridden']);
  }

  /** Record what the person looked at. Never blocks or fails the page. */
  async log(event: Omit<NewEvent, 'once'> & { once?: boolean }): Promise<void> {
    try {
      await firstValueFrom(this.api.addEvent(this.sid, event as NewEvent));
    } catch {
      // Analytics must never get in the way of someone riding a wave.
    }
  }

  /** A write hit a wave that already ended (double tap, back button): go somewhere sensible. */
  private async recover(intent: Intent): Promise<void> {
    const session = await this.refresh().catch(() => null);
    const ridden = session?.outcome === 'rode_it_out';
    await this.router.navigateByUrl(ridden && intent === 'close' ? `/s/${this.sid}/ridden` : '/');
  }

  /** Run a write: busy flag, warm errors, and a graceful exit if the wave is already over. */
  private async act<T>(intent: Intent, run: () => Promise<T>): Promise<T | undefined> {
    this.busy.set(true);
    this.error.set(null);
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.is('session_closed')) await this.recover(intent);
      else {
        this.error.set(e);
        // The page showed an out-of-date state (another tab): re-read the wave.
        if (e.is('break_active', 'no_active_break')) await this.refresh().catch(() => null);
      }
      return undefined;
    } finally {
      this.busy.set(false);
    }
  }
}
