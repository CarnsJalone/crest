import { InjectionToken, type WritableSignal } from '@angular/core';

/** The one big button at the bottom of a break page. The view for the break's type decides it. */
export interface PrimaryAction {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly run: () => void;
}

/** What the break page offers the view it hosts. */
export interface BreakHost {
  readonly primary: WritableSignal<PrimaryAction | null>;
}

export const BREAK_HOST = new InjectionToken<BreakHost>('BREAK_HOST');
