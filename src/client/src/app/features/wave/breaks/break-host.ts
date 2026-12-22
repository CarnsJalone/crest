import { InjectionToken, type WritableSignal } from '@angular/core';

/** The one big button at the bottom of a break page. */
export interface PrimaryAction {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly run: () => void;
}

/**
 * What the break page offers the view it hosts. The page owns Start, the timer, Extend and Done;
 * a view may take over the main button while a break runs (a guided break's "Next").
 */
export interface BreakHost {
  readonly primary: WritableSignal<PrimaryAction | null>;
}

export const BREAK_HOST = new InjectionToken<BreakHost>('BREAK_HOST');
