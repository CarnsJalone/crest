import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { PREFERS_REDUCED_MOTION } from '../../../core/tokens';

const SAFETY_MS = 2000;
const FADE_MS = 250;

/**
 * A wave that sweeps up over whatever is behind it and leaves the box covered, then says `done`.
 * Decorative (`aria-hidden`): CSS and SVG only. Covers its parent, which must be `relative`.
 * Reduced motion: a quick fade instead of a sweep.
 */
@Component({
  selector: 'crest-wave-wash',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute inset-0 overflow-hidden', 'aria-hidden': 'true' },
  styles: `
    .sweep {
      animation: crest-sweep 1.4s ease-in-out forwards;
    }
    .fade {
      animation: crest-fade 250ms ease-out forwards;
    }
    @keyframes crest-sweep {
      to {
        transform: translateY(-100%);
      }
    }
    @keyframes crest-fade {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  `,
  template: `@if (play()) {
    @if (reduced()) {
      <div class="fade absolute inset-0 bg-primary-soft" (animationend)="finish()"></div>
    } @else {
      <div
        class="sweep absolute inset-x-0 top-full"
        style="height: calc(100% + 4rem)"
        (animationend)="finish()"
      >
        <svg viewBox="0 0 400 64" preserveAspectRatio="none" class="block h-16 w-full">
          <path class="fill-primary-soft" d="M0 40 Q50 8 100 32 T200 28 T300 36 T400 24 V64 H0Z" />
          <path class="fill-primary" d="M0 54 Q60 24 120 46 T240 42 T360 48 T400 40 V64 H0Z" />
          <path
            class="stroke-surface"
            fill="none"
            stroke-width="3"
            stroke-linecap="round"
            d="M0 54 Q60 24 120 46 T240 42 T360 48 T400 40"
          />
        </svg>
        <div class="h-[calc(100%-4rem)] bg-primary"></div>
      </div>
    }
  }`,
})
export class WaveWashComponent {
  readonly play = input(false);
  readonly done = output<void>();
  protected readonly reduced = inject(PREFERS_REDUCED_MOTION);
  private finished = false;

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      if (!this.play()) return;
      this.finished = false;
      // `animationend` is the normal signal; this is the net under it (a hidden tab does not animate).
      timer = setTimeout(() => this.finish(), this.reduced() ? FADE_MS + 100 : SAFETY_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.done.emit();
  }
}
