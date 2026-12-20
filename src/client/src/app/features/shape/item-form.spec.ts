import {
  crestFromData,
  crestToData,
  emptyDraft,
  fromData,
  isKind,
  slugify,
  toData,
} from './item-form';

describe('item form', () => {
  it('turns a name into the id rule the config files use', () => {
    expect(slugify('Restless legs!')).toBe('restless-legs');
    expect(slugify('  Café — au lait  ')).toBe('cafe-au-lait');
    expect(slugify('---')).toBe('');
    expect(slugify('x'.repeat(80))).toHaveLength(64);
  });

  it('writes only the fields a swell has', () => {
    const d = { ...emptyDraft(), id: 'a', name: 'A', intensity: false, refs: ['b1', 'b2'] };
    expect(toData('swell', d)).toEqual({
      id: 'a',
      name: 'A',
      intensity: false,
      breaks: [{ id: 'b1' }, { id: 'b2' }],
    });
  });

  it('writes a break with its principles, a principle with its scope', () => {
    const base = { ...emptyDraft(), id: 'a', name: 'A', description: ' soft ', icon: 'cloud' };
    expect(toData('break', { ...base, refs: ['p'] })).toEqual({
      id: 'a',
      name: 'A',
      description: 'soft',
      icon: 'cloud',
      principles: [{ id: 'p' }],
    });
    expect(toData('principle', { ...base, scope: 'global' })['scope']).toBe('global');
    expect(toData('principle', base)).not.toHaveProperty('breaks');
  });

  it('round-trips through the saved shape', () => {
    const data = {
      id: 'a',
      name: 'A',
      description: 'd',
      icon: 'cloud',
      intensity: false,
      breaks: [{ id: 'x' }],
    };
    const draft = fromData('swell', data);
    expect(draft).toMatchObject({ id: 'a', intensity: false, refs: ['x'] });
    expect(toData('swell', draft)).toEqual(data);
  });

  it('defaults a missing intensity to on and scope to break', () => {
    const d = fromData('principle', { id: 'p', name: 'P' });
    expect(d.intensity).toBe(true);
    expect(d.scope).toBe('break');
  });

  it('maps the settings both ways, one greeting per line', () => {
    const data = {
      profile: { name: 'Sam', timezone: 'UTC' },
      greetings: ['Hi {name}.', 'Welcome back.'],
      check_back_minutes: 20,
    };
    const d = crestFromData(data);
    expect(d.greetings).toBe('Hi {name}.\nWelcome back.');
    expect(crestToData({ ...d, greetings: 'a\n\n b \n' })).toMatchObject({ greetings: ['a', 'b'] });
    expect(crestToData(d)).toEqual(data);
  });

  it('knows the three kinds', () => {
    expect(isKind('swell') && isKind('break') && isKind('principle')).toBe(true);
    expect(isKind('crest')).toBe(false);
  });
});
