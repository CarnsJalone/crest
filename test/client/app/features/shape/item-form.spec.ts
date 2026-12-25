import {
  crestFromData,
  crestToData,
  emptyDraft,
  fromData,
  isKind,
  prefilled,
  slugify,
  toData,
} from '../../../../../src/client/src/app/features/shape/item-form';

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

  it('writes the swells a break joins, and the breaks a principle shows with', () => {
    const base = { ...emptyDraft(), id: 'a', name: 'A' };
    expect(toData('break', { ...base, joins: ['bored', 'tired'] })['swells']).toEqual([
      { id: 'bored' },
      { id: 'tired' },
    ]);
    expect(toData('break', base)).not.toHaveProperty('swells');
    expect(toData('principle', { ...base, joins: ['b'] })['breaks']).toEqual([{ id: 'b' }]);
    // a global principle shows everywhere, so it names no breaks
    expect(toData('principle', { ...base, scope: 'global', joins: ['b'] })).not.toHaveProperty(
      'breaks',
    );
    expect(toData('swell', { ...base, joins: ['x'] })).not.toHaveProperty('swells');
  });

  it('reads the joined ends back, and a new form can start already joined', () => {
    expect(fromData('break', { id: 'a', name: 'A', swells: [{ id: 's' }] }).joins).toEqual(['s']);
    expect(fromData('principle', { id: 'p', name: 'P', breaks: [{ id: 'b' }] }).joins).toEqual([
      'b',
    ]);
    expect(prefilled('break', 'bored').joins).toEqual(['bored']);
    expect(prefilled('principle', 'short-walk').joins).toEqual(['short-walk']);
    expect(prefilled('break', undefined).joins).toEqual([]);
    expect(prefilled('swell', 'bored').joins).toEqual([]); // swells list their breaks instead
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
      break_minutes: 4,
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

describe('item form: break types', () => {
  const base = { ...emptyDraft(), id: 'a', name: 'A' };

  it('writes nothing extra for a plain guided break', () => {
    expect(toData('break', base)).toEqual({ id: 'a', name: 'A', principles: [] });
  });

  it('writes steps, with optional timers, for a guided break', () => {
    const d = { ...base, steps: 'Breathe in | 4\n\n  Hold  \nRest | x' };
    expect(toData('break', d)['steps']).toEqual([
      { text: 'Breathe in', seconds: 4 },
      { text: 'Hold' },
      { text: 'Rest' },
    ]);
  });

  it('writes the type and minutes (and no steps) for a background task', () => {
    const d = { ...base, type: 'background-task' as const, minutes: '5', steps: 'ignored' };
    expect(toData('break', d)).toMatchObject({ type: 'background-task', minutes: 5 });
    expect(toData('break', d)).not.toHaveProperty('steps');
  });

  it('writes the timer and button texts for any type, only when set', () => {
    const d = { ...base, minutes: '10', startLabel: ' Begin ', doneLabel: 'I sent the text' };
    expect(toData('break', d)).toMatchObject({
      minutes: 10,
      start_label: 'Begin',
      done_label: 'I sent the text',
    });
    const blank = toData('break', { ...base, minutes: '  ', startLabel: ' ' });
    for (const key of ['minutes', 'start_label', 'done_label'])
      expect(blank).not.toHaveProperty(key);
  });

  it('round-trips the timer and labels', () => {
    const data = {
      id: 'a',
      name: 'A',
      minutes: 4,
      start_label: 'Go',
      done_label: 'Done!',
      principles: [],
    };
    expect(toData('break', fromData('break', data))).toEqual(data);
  });

  it('does not add a profile block (name and time zone live on the account now)', () => {
    const d = crestFromData({ greetings: ['x'], break_minutes: 9 });
    expect(crestToData(d)).not.toHaveProperty('profile');
    expect(crestToData(crestFromData({ profile: { name: 'A' }, greetings: [] }))).toHaveProperty(
      'profile',
    );
  });

  it('keeps the general settings when the rest of crest.yaml is saved', () => {
    const d = crestFromData({ profile: { name: 'A' }, greetings: ['x'], break_minutes: 9 });
    expect(crestToData(d)).toMatchObject({ break_minutes: 9, check_back_minutes: 15 });
  });

  it('only breaks get type fields', () => {
    const d = { ...base, type: 'background-task' as const };
    expect(toData('swell', d)).not.toHaveProperty('type');
  });

  it('reads them back', () => {
    const d = fromData('break', {
      id: 'a',
      name: 'A',
      type: 'background-task',
      minutes: 7,
    });
    expect(d).toMatchObject({ type: 'background-task', minutes: '7' });
    const g = fromData('break', { id: 'a', name: 'A', steps: [{ text: 'Go', seconds: 5 }] });
    expect(g).toMatchObject({ type: 'guided-instructions', steps: 'Go | 5' });
  });

  it('a game break keeps its games, and drops them when it is not a game', () => {
    const base = { ...emptyDraft(), id: 'g', name: 'G', type: 'game' as const };
    expect(toData('break', base)).toMatchObject({ type: 'game' });
    expect(toData('break', base)).not.toHaveProperty('games');
    const pinned = { ...base, games: ['tidepool' as const] };
    expect(toData('break', pinned)).toMatchObject({ type: 'game', games: ['tidepool'] });
    expect(fromData('break', toData('break', pinned))).toMatchObject({
      type: 'game',
      games: ['tidepool'],
    });
    expect(toData('break', { ...pinned, type: 'background-task' })).not.toHaveProperty('games');
    expect(fromData('break', { id: 'a', name: 'A', type: 'teleport' }).type).toBe(
      'guided-instructions',
    );
  });

  it('keeps the contact break type, which no form offers', () => {
    const d = fromData('break', { id: 'a', name: 'A', type: 'trusted-contact' });
    expect(d.type).toBe('trusted-contact');
    expect(toData('break', d)['type']).toBe('trusted-contact');
  });
});
