import { isReadOnly, lockText } from '../../../../../src/client/src/app/features/shape/origin';

describe('where an item came from', () => {
  it('lets you change only what you made in the app', () => {
    expect(isReadOnly({ origin: 'app' })).toBe(false);
    expect(isReadOnly({ origin: 'file' })).toBe(true);
    expect(isReadOnly({ origin: 'builtin' })).toBe(true);
  });

  it('says why an item is locked', () => {
    expect(lockText({ origin: 'builtin' })).toBe('Built into crest');
    expect(lockText({ origin: 'file' })).toBe('From your config files');
  });
});
