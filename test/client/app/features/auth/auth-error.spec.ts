import { ApiError } from '../../../../../src/client/src/app/core/http/api-error';
import {
  authFailure,
  signInReason,
} from '../../../../../src/client/src/app/features/auth/auth-error';

describe('sign-in messages', () => {
  it('turns every reason the server redirects with into a sentence', () => {
    for (const r of [
      'no_account',
      'username_taken',
      'not_allowed',
      'provider',
      'invalid',
      'not_found',
    ]) {
      expect(signInReason(r), r).toMatch(/\w/);
    }
    expect(signInReason(null)).toBeNull();
    expect(signInReason('something_new')).toBe(signInReason('provider'));
  });

  it('says how long to wait when throttled', () => {
    const e = new ApiError(429, 'too_many_attempts', { retry_after: 600 });
    expect(authFailure(e)).toContain('10 minutes');
    expect(authFailure(new ApiError(429, 'too_many_attempts', { retry_after: 30 }))).toContain(
      '1 minute,',
    );
  });

  it('never shows raw server text', () => {
    expect(
      authFailure(new ApiError(401, 'bad_credentials', { detail: 'user not found' })),
    ).not.toContain('user not found');
    expect(authFailure(new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});
