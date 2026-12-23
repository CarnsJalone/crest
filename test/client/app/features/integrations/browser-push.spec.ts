import { describe, expect, it } from 'vitest';
import {
  isAppleMobile,
  keyBytes,
  pushState,
  type Environment,
} from '../../../../../src/client/src/app/features/integrations/browser-push';

const base: Environment = {
  ios: false,
  standalone: false,
  supported: true,
  permission: 'default',
  serverAvailable: true,
  subscribed: false,
};
const state = (over: Partial<Environment>) => pushState({ ...base, ...over });

describe('pushState', () => {
  it('is off until someone turns it on', () => expect(state({})).toBe('off'));
  it('is on when granted and subscribed', () =>
    expect(state({ permission: 'granted', subscribed: true })).toBe('on'));
  it('is off if the permission was withdrawn after subscribing', () =>
    expect(state({ permission: 'default', subscribed: true })).toBe('off'));
  it('asks iPhone visitors to install first, before anything else', () => {
    expect(state({ ios: true, supported: false })).toBe('needs-install');
    expect(state({ ios: true, standalone: true })).toBe('off');
  });
  it('says so when the browser cannot do it', () =>
    expect(state({ supported: false })).toBe('unsupported'));
  it('says so when the server is not set up', () =>
    expect(state({ serverAvailable: false })).toBe('unavailable'));
  it('explains a refusal', () => expect(state({ permission: 'denied' })).toBe('blocked'));
});

describe('keyBytes', () => {
  it('turns a base64url key into bytes', () => {
    expect(Array.from(keyBytes('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(keyBytes('-_8'))).toEqual([251, 255]);
  });
});

describe('isAppleMobile', () => {
  it('spots iPhones and iPads, including iPads that say they are Macs', () => {
    expect(isAppleMobile('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', 5)).toBe(true);
    expect(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isAppleMobile('Mozilla/5.0 (Windows NT 10.0)', 10)).toBe(false);
  });
});
