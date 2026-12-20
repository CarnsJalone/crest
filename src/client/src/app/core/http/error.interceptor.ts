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
  'method_not_allowed',
];

function toApiError(e: HttpErrorResponse): ApiError {
  if (e.status === 0) return new ApiError(0, 'network');
  const raw = (e.error as { code?: unknown } | null)?.code;
  const code = KNOWN.find((k) => k === raw) ?? 'error';
  return new ApiError(e.status, code);
}

/** Turns every failed API call into an ApiError, so raw `detail` text never reaches a screen. */
export const errorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    catchError((e: unknown) =>
      throwError(() => (e instanceof HttpErrorResponse ? toApiError(e) : e)),
    ),
  );
