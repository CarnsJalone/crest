import { Injectable, signal } from '@angular/core';

/** Page-to-chrome signals. A page that already offers "I slipped" hides the footer's copy. */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  readonly footerSlip = signal(true);
}
