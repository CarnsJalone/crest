import { DestroyRef, inject } from '@angular/core';
import { LayoutService } from './layout.service';

/** Call in a settings page's constructor: the footer is as wide as the page until it is left. */
export function useWideFooter(): void {
  const layout = inject(LayoutService);
  layout.footerWide.set(true);
  inject(DestroyRef).onDestroy(() => layout.footerWide.set(false));
}
