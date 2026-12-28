import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom, type Observable } from 'rxjs';
import { ApiClient } from '../core/api/api-client';
import type { CheckBack, Plan } from '../core/api/models';
import { ApiError } from '../core/http/api-error';
import { resumePath } from '../features/wave/wave-path';
import { CheckBackApi } from './check-back-api';
import { PlansApi } from './plans-api';

/** setTimeout cannot wait longer than this (about 24.8 days). */
const MAX_DELAY = 2 ** 31 - 1;

/**
 * Asks "how did it go?" when the server says it is time, wherever the person is in the app.
 *
 * The server owns the clock (`due_at`); this only reads it. A prompt stays quiet inside the
 * craving flow, the slip screens and home, which already ask the question themselves, and shows
 * up the moment they leave.
 *
 * Planned check-ins ("ask me at 9 PM") use the same card. They do show on home; a check-back wins
 * when both are due, and a plan waits while a wave is open.
 */
@Injectable()
export class CheckBackStore {
  private readonly api = inject(CheckBackApi);
  private readonly main = inject(ApiClient);
  private readonly plans = inject(PlansApi);
  private readonly router = inject(Router);

  private pending: readonly CheckBack[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private planned: Plan | null = null;
  private readonly told = new Set<string>();

  /** The prompt being shown, if any. */
  readonly active = signal<CheckBack | null>(null);
  /** The planned check-in being shown, if any; never together with `active`. */
  readonly plan = signal<Plan | null>(null);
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
    // A plan set or cancelled on another page re-arms the timer here, with no page load.
    let version = this.plans.changed();
    effect(() => {
      const now = this.plans.changed();
      if (now === version) return;
      version = now;
      untracked(() => void this.refresh());
    });
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const [pending, planned] = await Promise.allSettled([
      firstValueFrom(this.api.pending()),
      firstValueFrom(this.plans.next()),
    ]);
    // Offline or the server is busy: keep what is known, try again on the next visit or page.
    if (pending.status === 'fulfilled') this.pending = pending.value;
    if (planned.status === 'fulfilled') this.planned = planned.value;
    await this.evaluate();
  }

  private path(): string {
    return this.router.url.split(/[?#]/)[0] ?? '';
  }

  /** Inside the craving flow, the slip screens and after a check-in: no pop-up. */
  private busyElsewhere(): boolean {
    return ['/s/', '/slip', '/checked-in'].some((p) => this.path().startsWith(p));
  }

  private async evaluate(): Promise<void> {
    clearTimeout(this.timer);
    if (this.busyElsewhere()) {
      this.active.set(null);
      this.plan.set(null);
      return;
    }
    const now = Date.now();
    // Home already asks about an open wave, so check-backs stay quiet there.
    const due =
      this.path() === '/' ? undefined : this.pending.find((c) => Date.parse(c.due_at) <= now);
    if (due) {
      this.plan.set(null);
      if (this.active()?.id !== due.id) {
        this.active.set(due);
        // Tell the server it was shown, so nothing else needs to send it.
        this.tell(due.id, this.api.seen(due.id));
      }
      return;
    }
    this.active.set(null);
    await this.showPlan(now);
    this.arm(now);
  }

  private async showPlan(now: number): Promise<void> {
    const planned = this.planned;
    if (!planned || Date.parse(planned.due_at) > now || (await this.riding())) {
      this.plan.set(null);
      return;
    }
    if (this.planned !== planned || this.busyElsewhere()) return; // changed while asking
    if (this.plan()?.id !== planned.id) {
      this.plan.set(planned);
      this.tell(planned.id, this.plans.seen(planned.id));
    }
  }

  private async riding(): Promise<boolean> {
    try {
      const open = await firstValueFrom(this.main.openSession());
      return open.session?.entry === 'craving';
    } catch {
      return true; // unknown: better to say nothing than to talk over a wave
    }
  }

  private tell(id: string, seen: Observable<unknown>): void {
    if (this.told.has(id)) return;
    this.told.add(id);
    void firstValueFrom(seen).catch(() => undefined);
  }

  /** Wake up when the next check-back or plan comes due. */
  private arm(now: number): void {
    clearTimeout(this.timer);
    const times = [this.pending[0]?.due_at, this.planned?.due_at]
      .filter((t): t is string => !!t)
      .map((t) => Date.parse(t))
      .filter((t) => t > now);
    if (!times.length) return;
    const wait = Math.min(Math.min(...times) - now + 250, MAX_DELAY);
    this.timer = setTimeout(() => void this.evaluate(), wait);
  }

  /** "Start it now", or "There's a wave swelling": answer the plan by riding. */
  async startPlan(): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    await this.run(async () => {
      const s = await firstValueFrom(this.plans.start(plan.id));
      this.forget();
      const run = s.active_break;
      await this.router.navigate(run ? ['/s', s.id, 'b', run.break_id] : resumePath(s));
    });
  }

  /** "Waters are calm", and the X. */
  async calm(): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    await this.run(async () => {
      await firstValueFrom(this.plans.calm(plan.id));
      this.forget();
    });
  }

  private forget(): void {
    this.planned = null;
    this.plan.set(null);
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
