import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import { askedAfter } from './wave-path';
import { WaveStore } from './wave.store';

/** What a page needs before it can show. A failed need redirects to the step that fixes it. */
export type Need = 'live' | 'close' | 'after' | 'swell' | 'rating' | 'break' | 'ridden';

/**
 * Mirrors "what step am I on?" for every page of `/s/:sid`, including reloads and the back
 * button: not an open craving goes home; a running break keeps you on its page; no swell goes back
 * to choosing one; and so on. A capsize wave asks its questions at `after`, not `close`.
 */
export const wave =
  (need: Need): CanActivateFn =>
  async (route) => {
    const store = inject(WaveStore);
    const router = inject(Router);
    store.open(route.paramMap.get('sid') ?? '');
    const base = `/s/${store.sid}`;
    const to = (path: string) => router.parseUrl(path);

    // A failed lookup (server down) must not leave a blank page: go home, where errors are shown.
    const session = await store.refresh().catch(() => null);
    if (!session) return to('/');
    if (need === 'ridden') return session.outcome === 'rode_it_out' || to('/');
    if (session.outcome !== null || session.entry !== 'craving') return to('/');
    // A running break locks the wave: every page but that break's own sends you back to it. Its
    // own page shows even with no swell yet (a capsize break).
    const running = session.active_break;
    if (running) {
      const own = need === 'break' && route.paramMap.get('breakId') === running.break_id;
      return own || to(`${base}/b/${running.break_id}`);
    }
    if (need === 'live') return true;
    // Notifications and old links say `close`; a capsize or planned wave has its own questions.
    if (need === 'close') return !askedAfter(session) || to(`${base}/after`);
    if (need === 'after') return askedAfter(session) || to(`${base}/close`);
    if (!session.swell_id) {
      // Back from "How's the wave now?" after such a break: there is nothing to start.
      return to(need === 'break' && askedAfter(session) ? `${base}/after` : base);
    }
    if (need === 'swell') return true;
    if (need === 'rating') return store.rates || to(`${base}/w`);
    const offered = store.swell()?.breaks.some((b) => b.id === route.paramMap.get('breakId'));
    return offered || to(`${base}/w`);
  };
