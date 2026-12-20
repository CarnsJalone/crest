import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, skip } from 'rxjs';

/** After each in-app navigation, move focus to the page heading so screen readers announce the change. */
@Injectable({ providedIn: 'root' })
export class FocusService {
  private readonly doc = inject(DOCUMENT);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        skip(1), // the first load keeps focus where the browser put it (skip link, address bar)
        takeUntilDestroyed(),
      )
      .subscribe(() => queueMicrotask(() => this.focusHeading()));
  }

  focusHeading(): void {
    this.doc.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }
}
