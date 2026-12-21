import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { BreakDetail } from '../../../core/api/models';
import { registerIcons } from '../../../shared/ui/icon/icon-registry';
import { WaveStore } from '../wave.store';
import { BREAK_HOST } from './break-host';

const DEFAULT_MINUTES = 3;
const key = (sid: string, breakId: string) => `crest.break.${sid}.${breakId}`;

/** `3:00`, `0:07`. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * "Go do it": a timed break away from the screen. Starting it begins the timer; when it ends (or
 * the person taps "I'm back") they are asked how the wave is now. The end time is remembered for
 * this visit, so a reload picks the countdown up where it was.
 */
@Component({
  selector: 'crest-background-break',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (endsAt() !== null) {
      <section
        class="flex flex-col items-center gap-2 rounded-2xl bg-sand p-6 text-on-sand"
        aria-live="off"
      >
        <p class="text-sm font-medium">Back in</p>
        <p class="font-serif text-5xl font-semibold tabular-nums">{{ remaining() }}</p>
        <p class="text-center">Put the phone down. We'll be here.</p>
      </section>
    } @else {
      <p class="text-muted">About {{ minutes() }} minutes. Tap start, then go.</p>
    }`,
})
export class BackgroundBreakView {
  readonly detail = input.required<BreakDetail>();
  private readonly store = inject(WaveStore);
  private readonly host = inject(BREAK_HOST);

  protected readonly minutes = computed(() => this.detail().chosen.minutes ?? DEFAULT_MINUTES);
  /** When the timer ends (ms since the epoch), once started. */
  protected readonly endsAt = signal<number | null>(null);
  private readonly now = signal(Date.now());
  protected readonly remaining = computed(() => clock((this.endsAt() ?? 0) - this.now()));
  private finished = false;

  constructor() {
    registerIcons({
      play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />',
    });
    const timer = setInterval(() => this.now.set(Date.now()), 500);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    // Pick the countdown up again after a reload.
    effect(() => {
      const saved = sessionStorage.getItem(key(this.store.sid, this.detail().chosen.id));
      if (saved) untracked(() => this.endsAt.set(Number(saved)));
    });

    effect(() => {
      const id = this.detail().chosen.id;
      const running = this.endsAt() !== null;
      this.host.primary.set(
        running
          ? { label: "I'm back", icon: 'check', run: () => void this.finish(id, 'done') }
          : { label: 'Start', icon: 'play', run: () => void this.start(id) },
      );
    });

    // The timer ran out: no tap needed.
    effect(() => {
      const end = this.endsAt();
      if (end !== null && this.now() >= end) {
        const id = untracked(() => this.detail().chosen.id);
        void this.finish(id, 'done');
      }
    });
  }

  private async start(breakId: string): Promise<void> {
    const started = await this.store.startBreak(breakId);
    if (!started) return;
    const end = started.ends_at
      ? Date.parse(started.ends_at)
      : Date.now() + this.minutes() * 60_000;
    sessionStorage.setItem(key(this.store.sid, breakId), String(end));
    this.now.set(Date.now());
    this.endsAt.set(end);
  }

  private async finish(breakId: string, result: 'done' | 'stopped'): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    sessionStorage.removeItem(key(this.store.sid, breakId));
    await this.store.leaveBreak(breakId, result);
  }
}
