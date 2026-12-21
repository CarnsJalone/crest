import { describe, expect, it } from 'vitest';
import { keyBytes, pushState, type Environment } from './browser-push';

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
