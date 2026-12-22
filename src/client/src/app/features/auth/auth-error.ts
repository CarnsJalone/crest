import { ApiError } from '../../core/http/api-error';

/** What each reason the server redirects back with means for a person, and what to try. */
const REASONS: Record<string, string> = {
  no_account:
    "There's no crest account for that sign-in yet. Ask whoever runs crest to add you, or to turn on sign-up for this provider.",
  username_taken:
    'An account with your username already exists here. Ask whoever runs crest to connect them.',
  not_allowed: "That sign-in works, but it isn't allowed in here. Ask whoever runs crest.",
  provider: "The sign-in service wouldn't take that. Try again, or use another way in.",
  invalid: 'That sign-in ran out of time or was used already. Start again.',
  not_found: "That sign-in option isn't set up any more.",
  disabled: 'This account is switched off. Ask whoever runs crest to turn it back on.',
  connected_elsewhere: 'That sign-in is already connected to another account.',
};

export const signInReason = (reason: string | null | undefined): string | null =>
  reason ? (REASONS[reason] ?? REASONS['provider'] ?? null) : null;

/** The message for a failed sign-in or setup call, including how long to wait when throttled. */
export function authFailure(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  const wait = Number(e.body['retry_after']);
  if (e.code === 'too_many_attempts' && wait > 0) {
    const minutes = Math.max(1, Math.ceil(wait / 60));
    return `Too many tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`;
  }
  if (e.code === 'invalid') return "That didn't fit. Check what you entered, then try again.";
  if (e.code === 'sign_in_refused')
    return signInReason(String(e.body['reason'] ?? '')) ?? e.message;
  return e.message;
}
