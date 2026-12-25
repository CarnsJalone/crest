import type { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import type { ApiErrorCode } from './api-error';
import { ApiError } from './api-error';

const KNOWN: readonly ApiErrorCode[] = [
  'not_found',
  'session_closed',
  'invalid',
  'conflict',
  'break_active',
  'no_active_break',
  'method_not_allowed',
  'read_only',
  'in_use',
  'unauthenticated',
  'bad_credentials',
  'forbidden',
  'account_disabled',
  'local_login_off',
  'sign_in_refused',
  'too_many_attempts',
  'setup_done',
  'last_admin',
  'username_taken',
  'cross_site',
  'contact_limit',
];

function toApiError(e: HttpErrorResponse): ApiError {
  if (e.status === 0) return new ApiError(0, 'network');
  const body = (e.error ?? {}) as Record<string, unknown>;
  const code = KNOWN.find((k) => k === body['code']) ?? 'error';
  return new ApiError(e.status, code, typeof body === 'object' ? body : {});
}

/**
 * Turns every failed API call into an ApiError, so raw `detail` text never reaches a screen.
 * A 401 anywhere but the sign-in calls means the session ended: the store forgets the account and
 * sends the person to sign in, coming back to this page afterwards.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  return next(req).pipe(
    catchError((e: unknown) => {
      if (!(e instanceof HttpErrorResponse)) return throwError(() => e);
      const err = toApiError(e);
      if (e.status === 401 && err.code === 'unauthenticated' && !req.url.includes('/auth/')) {
        auth.expire();
      }
      return throwError(() => err);
    }),
  );
};
