/** Turn a kind's JSON Schema into form fields, and a filled form back into the settings to save. */

export const REDACTED = '********';

export type FieldType = 'text' | 'number' | 'switch' | 'lines';

export interface Field {
  readonly key: string;
  readonly label: string;
  readonly hint: string;
  readonly type: FieldType;
  readonly secret: boolean;
  readonly required: boolean;
}

export type Value = string | boolean;
export type Values = Record<string, Value>;

interface Prop {
  type?: string;
  anyOf?: Prop[];
  title?: string;
  description?: string;
}
interface Schema {
  properties?: Record<string, Prop>;
  required?: string[];
}

function typeOf(p: Prop): FieldType {
  const t = p.type ?? p.anyOf?.find((o) => o.type !== 'null')?.type;
  if (t === 'boolean') return 'switch';
  if (t === 'integer' || t === 'number') return 'number';
  if (t === 'array') return 'lines';
  return 'text';
}

const label = (key: string): string =>
  key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');

export function fieldsOf(schema: Record<string, unknown>, secrets: readonly string[]): Field[] {
  const s = schema as Schema;
  return Object.entries(s.properties ?? {}).map(([key, p]) => ({
    key,
    label: p.title ?? label(key),
    hint: p.description ?? '',
    type: typeOf(p),
    secret: secrets.includes(key),
    required: s.required?.includes(key) ?? false,
  }));
}

/** What the form shows. A saved secret shows empty (with a "Saved" hint), never the stars. */
export function toValues(fields: readonly Field[], config: Record<string, unknown>): Values {
  const out: Values = {};
  for (const f of fields) {
    const v = config[f.key];
    if (f.type === 'switch') out[f.key] = v === undefined ? true : v === true;
    else if (f.secret) out[f.key] = '';
    else if (Array.isArray(v)) out[f.key] = v.join('\n');
    else out[f.key] = v === undefined || v === null ? '' : String(v);
  }
  return out;
}

/** True when this secret already has a saved value on the server. */
export const isSaved = (config: Record<string, unknown>, key: string): boolean => {
  const v = config[key];
  return v === REDACTED || (Array.isArray(v) && v[0] === REDACTED);
};

/**
 * The settings to send. Blank optional fields are left out. A secret you did not touch is sent
 * as stars so the server keeps what it has; clearing a saved secret needs a typed replacement.
 */
export function toConfig(
  fields: readonly Field[],
  values: Values,
  saved: Record<string, unknown> = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.key];
    if (f.type === 'switch') {
      out[f.key] = v === true;
      continue;
    }
    const text = typeof v === 'string' ? v.trim() : '';
    if (!text) {
      if (f.secret && isSaved(saved, f.key))
        out[f.key] = f.type === 'lines' ? [REDACTED] : REDACTED;
      continue;
    }
    if (f.type === 'number') out[f.key] = Number(text);
    else if (f.type === 'lines')
      out[f.key] = text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    else out[f.key] = text;
  }
  return out;
}
