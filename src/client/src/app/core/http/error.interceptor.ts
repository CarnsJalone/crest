import type { HttpInterceptorFn } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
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
];

function toApiError(e: HttpErrorResponse): ApiError {
  if (e.status === 0) return new ApiError(0, 'network');
  const body = (e.error ?? {}) as Record<string, unknown>;
  const code = KNOWN.find((k) => k === body['code']) ?? 'error';
  return new ApiError(e.status, code, typeof body === 'object' ? body : {});
}

/** Turns every failed API call into an ApiError, so raw `detail` text never reaches a screen. */
export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    catchError((e: unknown) =>
      throwError(() => (e instanceof HttpErrorResponse ? toApiError(e) : e)),
    ),
  );
