import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import { AuthStore } from './auth.store';

/** Keep a relative in-app path only; anything else (another site, `//host`) is dropped. */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  return value;
}

/** Pages for signed-in people. Signed out goes to /login (or /setup on a brand-new install). */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.signedIn()) return true;
  if (auth.status()?.setup_required) return router.createUrlTree(['/setup']);
  const next = safeNext(state.url);
  return router.createUrlTree(['/login'], {
    queryParams: next && next !== '/' ? { next } : {},
  });
};

/** Admin-only pages. A member is sent home rather than shown an error page. */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  return auth.isAdmin() ? true : inject(Router).createUrlTree(['/']);
};

/** /login and /setup: for people who are not signed in. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  return auth.signedIn() ? inject(Router).createUrlTree(['/']) : true;
};
