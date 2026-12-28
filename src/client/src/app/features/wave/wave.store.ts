import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { NotesApi } from '../support/notes-api';
import { BreakApi } from './breaks/break-api';
import type { BreakRun, NewEvent, Note, Session, SwellDetail } from '../../core/api/models';
import type { ExtendMinutes } from '../../shared/ui/extend-chips/extend-chips.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ApiError } from '../../core/http/api-error';
import { askedAfter, asksAfter, lastRun } from './wave-path';

/** What the capsize close page asks; all of it optional. */
export interface Answers {
  before: number | null;
  now: number | null;
  swell: string | null;
}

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
  private readonly notesApi = inject(NotesApi);
  private readonly router = inject(Router);

  constructor() {
    registerIcons(CHOICE_ICONS); // swells and breaks may show any of these
  }

  /** The session this store is on; set by the route guard (route params are not known earlier). */
  sid = '';
  readonly session = signal<Session | null>(null);
  readonly swell = signal<SwellDetail | null>(null);
  /** What they told themselves last time about this swell (the newest few). */
  readonly notes = signal<readonly Note[]>([]);
  readonly error = signal<ApiError | null>(null);
  readonly busy = signal(false);

  /** The break running on this wave, if any. While it runs it locks the wave to its page. */
  readonly activeBreak = computed(() => this.session()?.active_break ?? null);

  readonly swells = rxResource({ stream: () => this.api.swells() });
  /** Principles shown behind "Remember why". */
  readonly principles = rxResource({ stream: () => this.api.principles('global') });

  /** Moves on when the wave or its swell is changed, so a late answer for the old one is dropped. */
  private generation = 0;
  /** Ids hidden so far; an answer asked for before a hide may still carry one. */
  private readonly hidden: string[] = [];

  /** Point the store at a session; a different one starts from a clean slate. */
  open(sid: string): void {
    if (sid === this.sid) return;
    this.sid = sid;
    this.generation++;
    this.session.set(null);
    this.swell.set(null);
    this.notes.set([]);
    this.error.set(null);
  }

  /** Fetch the session (and its swell, once chosen). `null` if it does not exist. */
  async refresh(): Promise<Session | null> {
    const generation = this.generation;
    try {
      const session = await firstValueFrom(this.api.session(this.sid));
      if (generation !== this.generation) return session;
      this.session.set(session);
      // Every time: what a swell offers can change mid-wave (Support turned on or off).
      // The notes come with the swell, so they never arrive late and push the breaks down.
      if (session.swell_id) {
        const [swell, notes] = await Promise.all([
          firstValueFrom(this.api.swell(session.swell_id)),
          this.fetchNotes(session.swell_id),
        ]);
        if (generation !== this.generation) return session;
        this.notes.set(notes ?? []);
        this.swell.set(swell);
      }
      return session;
    } catch (e) {
      if (e instanceof ApiError && e.is('not_found', 'invalid')) return null;
      throw e;
    }
  }

  /** Notes are a kindness, never a blocker: `null` if they could not be loaded. */
  private async fetchNotes(swellId: string): Promise<readonly Note[] | null> {
    const before = this.hidden.length;
    try {
      const { notes } = await firstValueFrom(this.notesApi.forSwell(swellId));
      const since = this.hidden.slice(before);
      return notes.filter((n) => !since.includes(n.id));
    } catch {
      return null;
    }
  }

  /** Take a note out of waves; an older one may move up. `false` if it did not save. */
  async hideNote(id: string): Promise<boolean> {
    const generation = this.generation;
    const swellId = this.swell()?.swell.id;
    try {
      await firstValueFrom(this.notesApi.update(id, { hidden: true }));
    } catch {
      return false;
    }
    this.hidden.push(id);
    this.notes.update((notes) => notes.filter((n) => n.id !== id));
    if (!swellId) return true;
    const fresh = await this.fetchNotes(swellId);
    // If that failed, or they are on another swell by now, what is shown stays.
    if (fresh && generation === this.generation && this.swell()?.swell.id === swellId) {
      this.notes.set(fresh);
    }
    return true;
  }

  /**
   * Whether this session takes a rating: its swell has intensity on (default: yes), or it is a
   * capsize or planned wave, which already asked.
   */
  get rates(): boolean {
    const session = this.session();
    if (session && askedAfter(session)) return true;
    return this.swell()?.swell.intensity ?? true;
  }

  async chooseSwell(swellId: string): Promise<void> {
    const generation = ++this.generation;
    const done = await this.act('other', async () => {
      const session = await firstValueFrom(this.api.updateSession(this.sid, { swell_id: swellId }));
      const [swell, notes] = await Promise.all([
        firstValueFrom(this.api.swell(swellId)),
        this.fetchNotes(swellId),
      ]);
      return { session, swell, notes };
    });
    if (!done || generation !== this.generation) return;
    this.session.set(done.session);
    this.notes.set(done.notes ?? []);
    this.swell.set(done.swell);
    // Changing the swell mid-wave does not ask for the opening rating again.
    const fresh = !done.session.break_runs?.length;
    await this.router.navigate(['/s', this.sid, fresh && this.rates ? 'rate' : 'w']);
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
    const pick = this.activeBreak()?.pick;
    const done = await this.act('other', async () => {
      await firstValueFrom(this.breakApi.finish(this.sid));
      return true;
    });
    // "No break is running" means it was already finished elsewhere: carry on all the same.
    if (!done && !this.error()?.is('no_active_break')) return;
    this.setRun(null);
    // The next page reads the finished run (`act` has already re-read a wave finished elsewhere).
    const session = done ? await this.refresh().catch(() => null) : this.session();
    const finished = pick ?? (session ? lastRun(session)?.pick : undefined);
    await this.router.navigate(['/s', this.sid, asksAfter(finished) ? 'after' : 'close']);
  }

  /** "Try a different one": swap the running capsize break for another. */
  async swap(): Promise<void> {
    const run = await this.act('other', () => firstValueFrom(this.breakApi.swap(this.sid)));
    if (!run) {
      // It was finished elsewhere: ask the questions.
      if (this.error()?.is('no_active_break')) {
        await this.router.navigate(['/s', this.sid, 'after']);
      }
      return;
    }
    // The guard re-reads the wave. Back must not walk through discarded breaks.
    await this.router.navigate(['/s', this.sid, 'b', run.break_id], { replaceUrl: true });
  }

  /** "Another random break" on this wave. */
  async anotherRandom(): Promise<void> {
    const session = await this.act('other', () => firstValueFrom(this.breakApi.capsize(this.sid)));
    if (!session?.active_break) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'b', session.active_break.break_id]);
  }

  /** "I'm still riding": the wave stays open; go pick another break for the same swell. */
  async stillRiding(intensity: number | null): Promise<void> {
    const session = await this.act('close', () =>
      firstValueFrom(
        this.breakApi.stillRiding(this.sid, { ...(intensity !== null && { intensity }) }),
      ),
    );
    if (!session) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'w']);
  }

  /** The answers that change something: nothing empty, and the swell only when it is new. */
  private saved(a: Answers) {
    return {
      ...(a.before !== null && { intensity_before: a.before }),
      ...(a.swell !== null && a.swell !== this.session()?.swell_id && { swell_id: a.swell }),
    };
  }

  async rodeItOutAfter(a: Answers): Promise<void> {
    const session = await this.act('close', () =>
      firstValueFrom(
        this.api.updateSession(this.sid, {
          outcome: 'rode_it_out',
          ...this.saved(a),
          ...(a.now !== null && { intensity_end: a.now }),
        }),
      ),
    );
    if (!session) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'ridden']);
  }

  async stillRidingAfter(a: Answers): Promise<void> {
    const session = await this.act('close', () =>
      firstValueFrom(
        this.breakApi.stillRiding(this.sid, {
          ...this.saved(a),
          ...(a.now !== null && { intensity: a.now }),
        }),
      ),
    );
    if (!session) return;
    this.session.set(session);
    await this.router.navigate(['/s', this.sid, 'still']);
  }

  async slipAfter(a: Answers): Promise<void> {
    const body = { ...this.saved(a), ...(a.now !== null && { intensity_end: a.now }) };
    if (Object.keys(body).length) {
      const session = await this.act('close', () =>
        firstValueFrom(this.api.updateSession(this.sid, body)),
      );
      if (!session) return;
      this.session.set(session);
    }
    await this.router.navigate(['/slip'], { queryParams: { sid: this.sid } });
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
