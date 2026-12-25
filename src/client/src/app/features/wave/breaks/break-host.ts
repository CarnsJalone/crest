import { InjectionToken, type Signal, type WritableSignal } from '@angular/core';
import type { BreakRun } from '../../../core/api/models';

/** The one big button at the bottom of a break page. */
export interface PrimaryAction {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly run: () => void;
}

export type BreakPhase = 'before' | 'running' | 'over';

/**
 * What the break page offers the view it hosts. The page owns Start, the timer, Extend and Done;
 * a view may take over the main button while a break runs (a guided break's "Next"), and a view
 * that fills the page (a game) sets `immersive` and ends the break itself through `finish`.
 */
export interface BreakHost {
  readonly primary: WritableSignal<PrimaryAction | null>;
  /** The view fills the page while the break runs: the page hides its timer, Extend and the rest. */
  readonly immersive: WritableSignal<boolean>;
  /** A line a view writes in place of the description (only for a self-starting break). */
  readonly intro: WritableSignal<string>;
  /** Start the break. A self-starting view calls this from its own tap (no Start button). */
  start(): Promise<void>;
  /** This break's run on the wave, if it is the one running (the server's record). */
  readonly run: Signal<BreakRun | null>;
  readonly phase: Signal<BreakPhase>;
  /** The page's Done: finish the break and move on to "How's the wave now?". */
  finish(): Promise<void>;
}

export const BREAK_HOST = new InjectionToken<BreakHost>('BREAK_HOST');
