/** The API's single error body: a message for logs, a stable `code` for branching. */
export type ApiErrorCode =
  | 'not_found'
  | 'session_closed'
  | 'invalid'
  | 'conflict'
  | 'break_active'
  | 'no_active_break'
  | 'method_not_allowed'
  | 'read_only'
  | 'in_use'
  | 'error'
  | 'network';

const WARM: Record<ApiErrorCode, string> = {
  not_found: "We couldn't find that.",
  method_not_allowed: "That isn't something this page can do.",
  session_closed: "That step already happened. Let's pick up from here.",
  conflict: "That step already happened or didn't fit. Let's start fresh.",
  break_active: "A break is already running. Let's go back to it.",
  no_active_break: "That break already ended. Let's pick up from here.",
  invalid: "That step already happened or didn't fit. Let's start fresh.",
  read_only: "That comes from your config files, so it can't be changed here.",
  in_use: 'Something still uses that. Remove it from there first.',
  error: 'Something went wrong on our side. Please try again.',
  network: "We couldn't reach the app. Check your connection and try again.",
};

/** What the UI sees instead of an HttpErrorResponse. `message` is always safe to display. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    /** The rest of the error body (e.g. `issues`, `referrers`), for screens that need it. */
    readonly body: Record<string, unknown> = {},
  ) {
    super(WARM[code]);
    this.name = 'ApiError';
  }

  is(...codes: ApiErrorCode[]): boolean {
    return codes.includes(this.code);
  }
}
