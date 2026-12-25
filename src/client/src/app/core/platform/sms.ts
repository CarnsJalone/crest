/** `sms:` links. They open the texting app from a tap; only the person can press Send. */
import type { Os } from './device';

export type SmsSupport = 'yes' | 'maybe' | 'unlikely';

export function smsSupport(os: Os): SmsSupport {
  if (os === 'ios' || os === 'android') return 'yes';
  return os === 'macos' ? 'maybe' : 'unlikely';
}

/** The body parameter is convention, not a standard: iOS wants `&`, everyone else `?`. */
export function smsHref(os: Os, phone: string, body: string | null): string {
  const number = (phone.trim().startsWith('+') ? '+' : '') + phone.replace(/\D/g, '');
  const text = body ? `${os === 'ios' ? '&' : '?'}body=${encodeURIComponent(body)}` : '';
  return `sms:${number}${text}`;
}
