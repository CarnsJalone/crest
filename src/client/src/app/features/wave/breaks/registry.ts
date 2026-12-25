import type { Type } from '@angular/core';
import type { BreakType } from '../../../core/api/models';

/**
 * One view per break type, loaded on demand so a type's code only ships when it is used.
 * Adding a type: a view component here, plus its strategy on the API (`crest/breaks/`).
 */
export const BREAK_VIEWS: Record<BreakType, () => Promise<Type<unknown>>> = {
  'guided-instructions': () => import('./guided-break.view').then((m) => m.GuidedBreakView),
  'background-task': () => import('./background-break.view').then((m) => m.BackgroundBreakView),
  game: () => import('./game-break.view').then((m) => m.GameBreakView),
  'trusted-contact': () =>
    import('./trusted-contact-break.view').then((m) => m.TrustedContactBreakView),
};
