import { InjectionToken } from '@angular/core';

/** `navigator`, injected so tests can choose the device. */
export const NAVIGATOR = new InjectionToken<Navigator>('NAVIGATOR', {
  providedIn: 'root',
  factory: () => navigator,
});
