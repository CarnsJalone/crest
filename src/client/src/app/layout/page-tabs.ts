import { computed, inject, type Signal } from '@angular/core';
import { AuthStore } from '../core/auth/auth.store';
import { visibleNav, type NavItem } from './nav';

/** The sibling pages this person may open, for `crest-page-tabs`. Call in an injection context. */
export function useTabs(items: readonly NavItem[]): Signal<readonly NavItem[]> {
  const auth = inject(AuthStore);
  return computed(() => visibleNav(items, auth.isAdmin()));
}
