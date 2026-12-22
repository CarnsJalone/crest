import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The one quiet flourish on the sign-in pages: a swell line that draws itself once under the
 * wordmark. Decorative (hidden from assistive tech); still when motion is reduced.
 */
@Component({
  selector: 'crest-auth-horizon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block text-primary', 'aria-hidden': 'true' },
  styles: `
    .swell {
      stroke-dasharray: 640;
      stroke-dashoffset: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .swell {
        animation: draw 1.6s ease-out both;
      }
      .back {
        animation: draw 2.2s 0.2s ease-out both;
      }
    }
    @keyframes draw {
      from {
        stroke-dashoffset: 640;
      }
      to {
        stroke-dashoffset: 0;
      }
    }
  `,
  template: `<svg
    viewBox="0 0 320 36"
    class="h-9 w-full"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
  >
    <path
      class="back"
      stroke-width="1.5"
      opacity="0.35"
      d="M2 24c26 0 26-14 52-14s26 14 52 14 26-14 52-14 26 14 52 14 26-14 52-14 26 14 56 14"
    />
    <path
      class="swell"
      stroke-width="2.5"
      d="M2 28c26 0 26-18 52-18s26 18 52 18 26-18 52-18 26 18 52 18 26-18 52-18 26 18 56 18"
    />
  </svg>`,
})
export class AuthHorizonComponent {}
