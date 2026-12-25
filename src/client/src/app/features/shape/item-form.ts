import type { BreakType, GameId, ShapeKind } from '../../core/api/models';

/** The break types the form offers. */
export const BREAK_TYPES: readonly { id: BreakType; label: string }[] = [
  { id: 'guided-instructions', label: 'Read it, or follow steps' },
  { id: 'background-task', label: 'Go do it, with a timer' },
  { id: 'game', label: 'Play a game' },
];

/** What the form edits. One shape for all three kinds; `toData` keeps only what the kind uses. */
export interface Draft {
  id: string;
  name: string;
  description: string;
  icon: string;
  intensity: boolean;
  scope: 'break' | 'global';
  refs: readonly string[];
  /** Breaks: the swells it joins (`swells`). Principles: the breaks it shows with (`breaks`). */
  joins: readonly string[];
  /** Breaks only. */
  type: BreakType;
  /** Breaks: one step per line, `text` or `text | seconds`. */
  steps: string;
  /** Game breaks: the games to pick from; none ticked = a different game each time. */
  games: readonly GameId[];
  /** Breaks: the timer in minutes; blank = the global default. */
  minutes: string;
  /** Breaks: button texts; blank = the break type's default. */
  startLabel: string;
  doneLabel: string;
}

export const emptyDraft = (): Draft => ({
  id: '',
  name: '',
  description: '',
  icon: '',
  intensity: true,
  scope: 'break',
  refs: [],
  joins: [],
  type: 'guided-instructions',
  steps: '',
  games: [],
  minutes: '',
  startLabel: '',
  doneLabel: '',
});

export const KINDS: readonly ShapeKind[] = ['swell', 'break', 'principle'];
export const isKind = (v: string): v is ShapeKind => (KINDS as readonly string[]).includes(v);

/** Same rule as the config files: lowercase letters, digits and dashes, starting with one. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
}

/** The key under which a kind lists the things it refers to. */
export const REF_KEY: Partial<Record<ShapeKind, 'breaks' | 'principles'>> = {
  swell: 'breaks',
  break: 'principles',
};

/** The key under which a break or principle names the things it joins from its own side. */
export const JOIN_KEY: Partial<Record<ShapeKind, 'swells' | 'breaks'>> = {
  break: 'swells',
  principle: 'breaks',
};

/** The query param a "new" form is opened with to join an existing item (`?swell=` / `?break=`). */
export const JOIN_PARAM: Partial<Record<ShapeKind, 'swell' | 'break'>> = {
  break: 'swell',
  principle: 'break',
};

/** `break:short-walk` -> its kind and id (links come from the API as `kind:id`). */
export function linkParts(link: string): { kind: ShapeKind; id: string } {
  const [kind = '', ...rest] = link.split(':');
  return { kind: kind as ShapeKind, id: rest.join(':') };
}

/** A new draft that already joins the item named in the query (blank = none). */
export function prefilled(kind: ShapeKind, joinId: string | undefined): Draft {
  return { ...emptyDraft(), joins: joinId && JOIN_KEY[kind] ? [joinId] : [] };
}

/** `Breathe in | 4` -> `{text, seconds}`; blank lines are skipped. */
export function parseSteps(text: string): { text: string; seconds?: number }[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [body = '', secs] = line.split(/\s*\|\s*/, 2);
      const seconds = secs === undefined ? NaN : parseInt(secs, 10);
      return Number.isFinite(seconds)
        ? { text: body, seconds }
        : { text: line.split('|')[0]!.trim() };
    });
}

/** A saved type back into the form; anything unknown reads as the default. */
function breakTypeOf(v: unknown): BreakType {
  // Not a choice in the forms (the Support page offers it), but a saved one keeps its type.
  if (v === 'trusted-contact') return v;
  return BREAK_TYPES.find((t) => t.id === v)?.id ?? 'guided-instructions';
}

export function stepsToText(steps: readonly { text: string; seconds?: number | null }[]): string {
  return steps.map((s) => (s.seconds ? `${s.text} | ${s.seconds}` : s.text)).join('\n');
}

export function toData(kind: ShapeKind, d: Draft): Record<string, unknown> {
  const data: Record<string, unknown> = { id: d.id, name: d.name };
  if (d.description.trim()) data['description'] = d.description.trim();
  if (d.icon) data['icon'] = d.icon;
  if (kind === 'swell') data['intensity'] = d.intensity;
  if (kind === 'principle') data['scope'] = d.scope;
  if (kind === 'break' && d.type !== 'guided-instructions') data['type'] = d.type;
  if (kind === 'break' && d.type === 'guided-instructions') {
    const steps = parseSteps(d.steps);
    if (steps.length) data['steps'] = steps;
  }
  if (kind === 'break' && d.type === 'game' && d.games.length) data['games'] = [...d.games];
  if (kind === 'break') {
    const minutes = parseInt(d.minutes, 10);
    if (Number.isFinite(minutes)) data['minutes'] = minutes;
    if (d.startLabel.trim()) data['start_label'] = d.startLabel.trim();
    if (d.doneLabel.trim()) data['done_label'] = d.doneLabel.trim();
  }
  const key = REF_KEY[kind];
  if (key) data[key] = d.refs.map((id) => ({ id }));
  const join = JOIN_KEY[kind];
  const wanted = kind !== 'principle' || d.scope === 'break'; // a global principle shows everywhere
  if (join && wanted && d.joins.length) data[join] = d.joins.map((id) => ({ id }));
  return data;
}

export function fromData(kind: ShapeKind, data: Record<string, unknown>): Draft {
  const key = REF_KEY[kind];
  const refs = key ? ((data[key] as { id: string }[] | undefined) ?? []).map((r) => r.id) : [];
  const join = JOIN_KEY[kind];
  const joins = join ? ((data[join] as { id: string }[] | undefined) ?? []).map((r) => r.id) : [];
  return {
    id: String(data['id'] ?? ''),
    name: String(data['name'] ?? ''),
    description: String(data['description'] ?? ''),
    icon: String(data['icon'] ?? ''),
    intensity: data['intensity'] !== false,
    scope: data['scope'] === 'global' ? 'global' : 'break',
    refs,
    joins,
    type: breakTypeOf(data['type']),
    games: (data['games'] as GameId[] | undefined) ?? [],
    steps: stepsToText((data['steps'] as { text: string; seconds?: number }[] | undefined) ?? []),
    minutes: data['minutes'] === undefined ? '' : String(data['minutes']),
    startLabel: String(data['start_label'] ?? ''),
    doneLabel: String(data['done_label'] ?? ''),
  };
}

/** `crest.yaml`: the greetings and the small global settings. A name and time zone now belong to each account. */
export interface CrestDraft {
  /** An old `profile:` block, carried through untouched (deprecated; the server only warns about it). */
  profile?: unknown;
  greetings: string; // one per line
  /** Edited in Settings › General; carried through here so saving the rest never resets them. */
  checkBack: number;
  breakMinutes: number;
}

export function crestToData(d: CrestDraft): Record<string, unknown> {
  return {
    ...(d.profile === undefined ? {} : { profile: d.profile }),
    greetings: d.greetings
      .split('\n')
      .map((g) => g.trim())
      .filter(Boolean),
    check_back_minutes: d.checkBack,
    break_minutes: d.breakMinutes,
  };
}

export function crestFromData(data: Record<string, unknown>): CrestDraft {
  return {
    ...(data['profile'] === undefined ? {} : { profile: data['profile'] }),
    greetings: ((data['greetings'] as string[] | undefined) ?? []).join('\n'),
    checkBack: Number(data['check_back_minutes'] ?? 15),
    breakMinutes: Number(data['break_minutes'] ?? 3),
  };
}
