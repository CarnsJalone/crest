import { InjectionToken } from '@angular/core';

/** Injectable clock and randomness so stores and components are deterministic in tests. */
export const CLOCK = new InjectionToken<() => Date>('CLOCK', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

export const RANDOM = new InjectionToken<() => number>('RANDOM', {
  providedIn: 'root',
  factory: () => Math.random,
});

/** True when the user asked the OS for less motion. Injectable for tests. */
export const PREFERS_REDUCED_MOTION = new InjectionToken<() => boolean>('PREFERS_REDUCED_MOTION', {
  providedIn: 'root',
  factory: () => () => matchMedia('(prefers-reduced-motion: reduce)').matches,
});
