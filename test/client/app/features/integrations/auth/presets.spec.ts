import {
  PRESETS,
  preset,
  slug,
} from '../../../../../../src/client/src/app/features/integrations/auth/presets';

describe('provider presets', () => {
  it('makes a valid provider id from a name', () => {
    expect(slug('Authelia')).toBe('authelia');
    expect(slug('  My Home SSO!  ')).toBe('my-home-sso');
    expect(slug('Ünïcode Café')).toBe('unicode-cafe');
    expect(slug('!!!')).toBe('');
    expect(slug('a'.repeat(50))).toHaveLength(32);
    expect(slug('x'.repeat(31) + ' y')).toBe('x'.repeat(31));
  });

  it('every id fits the API rule, and every preset asks for the openid scope', () => {
    for (const p of PRESETS) {
      expect(slug(p.id)).toBe(p.id);
      expect(p.scopes).toContain('openid');
    }
  });

  it('Keycloak reads roles from where Keycloak puts them', () => {
    expect(preset('keycloak').groupsClaim).toBe('realm_access.roles');
    expect(preset('nope').id).toBe('other');
  });
});
