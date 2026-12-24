import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Four swells, small and faint at the back to tall and solid at the front. */
const LINES = [
  { y: 8, rise: 6, width: 1.5, opacity: 0.25 },
  { y: 25, rise: 10, width: 2.5, opacity: 0.45 },
  { y: 46, rise: 15, width: 3.5, opacity: 0.7 },
  { y: 72, rise: 18, width: 5, opacity: 1 },
].map((l) => {
  // four crests across 360, starting and ending in a trough
  const trough = l.y + l.rise / 2;
  const half = `c22.5 0 22.5-${l.rise} 45-${l.rise}s22.5 ${l.rise} 45 ${l.rise}`;
  return { ...l, d: `M0 ${trough}${half.repeat(4)}` };
});

/**
 * The water on the signed-out pages: swell lines that roll in once. Decorative (hidden from
 * assistive tech); still when motion is reduced.
 */
@Component({
  selector: 'crest-auth-horizon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-21 text-primary', 'aria-hidden': 'true' },
  styles: `
    @media (prefers-reduced-motion: no-preference) {
      svg {
        animation: roll-in 1.6s ease-out both;
      }
    }
    @keyframes roll-in {
      from {
        clip-path: inset(0 100% 0 0);
      }
      to {
        clip-path: inset(0);
      }
    }
  `,
  template: `<svg
    viewBox="0 0 360 84"
    preserveAspectRatio="none"
    class="size-full"
    fill="none"
    stroke="currentColor"
  >
    @for (l of lines; track l.y) {
      <path
        vector-effect="non-scaling-stroke"
        [attr.stroke-width]="l.width"
        [attr.opacity]="l.opacity"
        [attr.d]="l.d"
      />
    }
  </svg>`,
})
export class AuthHorizonComponent {
  protected readonly lines = LINES;
}
