/** Starting points for the provider form. Each only fills in what that provider usually needs. */
export interface Preset {
  readonly id: string;
  readonly label: string;
  readonly issuerHint: string;
  readonly groupsClaim: string;
  readonly scopes: readonly string[];
  readonly note: string;
}

const BASE = ['openid', 'profile', 'email'];

export const PRESETS: readonly Preset[] = [
  {
    id: 'authelia',
    label: 'Authelia',
    issuerHint: 'https://auth.example.org',
    groupsClaim: 'groups',
    scopes: [...BASE, 'groups'],
    note: 'In Authelia, add crest as an OpenID Connect client and paste the redirect address above.',
  },
  {
    id: 'authentik',
    label: 'Authentik',
    issuerHint: 'https://authentik.example.org/application/o/crest/',
    groupsClaim: 'groups',
    scopes: [...BASE, 'groups'],
    note: 'The issuer is the full address shown on the provider page, including the slug and the trailing slash.',
  },
  {
    id: 'keycloak',
    label: 'Keycloak',
    issuerHint: 'https://keycloak.example.org/realms/home',
    groupsClaim: 'realm_access.roles',
    scopes: [...BASE],
    note: 'Use the realm address as the issuer. Roles come from realm_access.roles; for groups, add a group membership mapper.',
  },
  {
    id: 'pocket-id',
    label: 'Pocket ID',
    issuerHint: 'https://id.example.org',
    groupsClaim: 'groups',
    scopes: [...BASE, 'groups'],
    note: 'Create an OIDC client in Pocket ID and paste the redirect address above.',
  },
  {
    id: 'other',
    label: 'Other',
    issuerHint: 'https://auth.example.org',
    groupsClaim: 'groups',
    scopes: [...BASE],
    note: 'Any provider that publishes an OpenID Connect discovery document will work.',
  },
];

export const preset = (id: string): Preset =>
  PRESETS.find((p) => p.id === id) ?? PRESETS[PRESETS.length - 1]!;

/** A provider id (`[a-z0-9-]`, up to 32) from what someone typed as its name. */
export function slug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '');
}
