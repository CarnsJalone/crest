import type { ShapeKind } from '../../core/api/models';

/** What the form edits. One shape for all three kinds; `toData` keeps only what the kind uses. */
export interface Draft {
  id: string;
  name: string;
  description: string;
  icon: string;
  intensity: boolean;
  scope: 'break' | 'global';
  refs: readonly string[];
}

export const emptyDraft = (): Draft => ({
  id: '',
  name: '',
  description: '',
  icon: '',
  intensity: true,
  scope: 'break',
  refs: [],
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

export function toData(kind: ShapeKind, d: Draft): Record<string, unknown> {
  const data: Record<string, unknown> = { id: d.id, name: d.name };
  if (d.description.trim()) data['description'] = d.description.trim();
  if (d.icon) data['icon'] = d.icon;
  if (kind === 'swell') data['intensity'] = d.intensity;
  if (kind === 'principle') data['scope'] = d.scope;
  const key = REF_KEY[kind];
  if (key) data[key] = d.refs.map((id) => ({ id }));
  return data;
}

export function fromData(kind: ShapeKind, data: Record<string, unknown>): Draft {
  const key = REF_KEY[kind];
  const refs = key ? ((data[key] as { id: string }[] | undefined) ?? []).map((r) => r.id) : [];
  return {
    id: String(data['id'] ?? ''),
    name: String(data['name'] ?? ''),
    description: String(data['description'] ?? ''),
    icon: String(data['icon'] ?? ''),
    intensity: data['intensity'] !== false,
    scope: data['scope'] === 'global' ? 'global' : 'break',
    refs,
  };
}

/** `crest.yaml`: who this is for and the small global settings. */
export interface CrestDraft {
  name: string;
  timezone: string;
  greetings: string; // one per line
  checkBack: number;
}

export function crestToData(d: CrestDraft): Record<string, unknown> {
  return {
    profile: { name: d.name, timezone: d.timezone },
    greetings: d.greetings
      .split('\n')
      .map((g) => g.trim())
      .filter(Boolean),
    check_back_minutes: d.checkBack,
  };
}

export function crestFromData(data: Record<string, unknown>): CrestDraft {
  const profile = (data['profile'] ?? {}) as { name?: string; timezone?: string };
  return {
    name: profile.name ?? '',
    timezone: profile.timezone ?? 'UTC',
    greetings: ((data['greetings'] as string[] | undefined) ?? []).join('\n'),
    checkBack: Number(data['check_back_minutes'] ?? 15),
  };
}
