import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  fieldsOf,
  isSaved,
  toConfig,
  toValues,
} from '../../../../../src/client/src/app/features/integrations/form-fields';

const SCHEMA = {
  required: ['base_url'],
  properties: {
    base_url: { type: 'string', title: 'Apprise address', description: 'Where it runs' },
    key: { anyOf: [{ type: 'string' }, { type: 'null' }], title: 'Config key' },
    urls: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
    verify_tls: { type: 'boolean', default: true },
    timeout_seconds: { type: 'integer' },
  },
};
const fields = fieldsOf(SCHEMA, ['key', 'urls']);

describe('integration form fields', () => {
  it('reads the type, label, required and secret flags from the schema', () => {
    expect(fields.map((f) => [f.key, f.type, f.secret, f.required])).toEqual([
      ['base_url', 'text', false, true],
      ['key', 'text', true, false],
      ['urls', 'lines', true, false],
      ['verify_tls', 'switch', false, false],
      ['timeout_seconds', 'number', false, false],
    ]);
    expect(fields[0]?.label).toBe('Apprise address');
    expect(fields[2]?.label).toBe('Urls');
  });

  it('shows saved secrets empty, never as stars', () => {
    const saved = { base_url: 'http://a', key: REDACTED, urls: [REDACTED], verify_tls: false };
    const v = toValues(fields, saved);
    expect(v['key']).toBe('');
    expect(v['urls']).toBe('');
    expect(v['verify_tls']).toBe(false);
    expect(isSaved(saved, 'key')).toBe(true);
    expect(isSaved(saved, 'urls')).toBe(true);
    expect(isSaved(saved, 'base_url')).toBe(false);
  });

  it('keeps an untouched saved secret by sending stars, and drops blank optional fields', () => {
    const saved = { key: REDACTED };
    const cfg = toConfig(
      fields,
      { base_url: ' http://a ', key: '', urls: '', verify_tls: true, timeout_seconds: '' },
      saved,
    );
    expect(cfg).toEqual({ base_url: 'http://a', key: REDACTED, verify_tls: true });
  });

  it('sends a typed secret, splits lines and converts numbers', () => {
    const cfg = toConfig(fields, {
      base_url: 'http://a',
      key: '',
      urls: 'json://x\n\n  json://y ',
      verify_tls: false,
      timeout_seconds: '15',
    });
    expect(cfg).toEqual({
      base_url: 'http://a',
      urls: ['json://x', 'json://y'],
      verify_tls: false,
      timeout_seconds: 15,
    });
  });
});
