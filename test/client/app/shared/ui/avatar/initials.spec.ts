import { initials } from '../../../../../../src/client/src/app/shared/ui/avatar/initials';

describe('initials', () => {
  it.each([
    ['robin shore', 'RS'],
    ['Robin', 'R'],
    ['Robin van Shore', 'RS'],
    ['  Robin   Shore  ', 'RS'],
    ['élodie über', 'ÉÜ'],
    ['🌊 wave', '🌊W'],
    ['', ''],
    ['   ', ''],
  ])('turns "%s" into "%s"', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
