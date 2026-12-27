/** One list of destinations, behind the side menu, the phone's bar and sheet, and the hubs (DRY). */
export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly exact: boolean;
  /** Sub-pages. The menus list them under the item; a hub page shows them as cards. */
  readonly children?: readonly NavItem[];
  /** Only admins see it (the shared library, accounts and sign-in settings). */
  readonly adminOnly?: boolean;
}

/** What this person may open: admin-only items (and their children) are dropped for members. */
export function visibleNav(items: readonly NavItem[], isAdmin: boolean): readonly NavItem[] {
  return items
    .filter((i) => isAdmin || !i.adminOnly)
    .map((i) => (i.children ? { ...i, children: visibleNav(i.children, isAdmin) } : i));
}

/** `visibleNav` per group, dropping a group left empty. */
export function visibleGroups(
  groups: readonly (readonly NavItem[])[],
  isAdmin: boolean,
): readonly (readonly NavItem[])[] {
  return groups.map((g) => visibleNav(g, isAdmin)).filter((g) => g.length > 0);
}

export const SUPPORT_ITEMS: readonly NavItem[] = [
  // Its icon is the menu's; the hub row reuses it.
  {
    path: '/support/trusted-contacts',
    label: 'Trusted Contacts',
    icon: 'nav-support',
    exact: false,
  },
  { path: '/support/notes', label: 'Returning Notes', icon: 'nav-support', exact: false },
];

export const INTEGRATION_ITEMS: readonly NavItem[] = [
  {
    path: '/integrations/notifications',
    label: 'Notifications',
    icon: 'nav-notifications',
    exact: false,
  },
  {
    path: '/integrations/authentication',
    label: 'Sign-in',
    icon: 'nav-oidc',
    exact: false,
    adminOnly: true,
  },
];

export const SETTINGS_ITEMS: readonly NavItem[] = [
  { path: '/settings/account', label: 'Account', icon: 'nav-account', exact: false },
  {
    path: '/settings/general',
    label: 'General',
    icon: 'nav-general',
    exact: false,
    adminOnly: true,
  },
  { path: '/settings/users', label: 'Users', icon: 'nav-users', exact: false, adminOnly: true },
  { path: '/settings/shape', label: 'Shape', icon: 'nav-shape', exact: false, adminOnly: true },
];

/**
 * Each group is set apart by a line. The first is also the phone's bottom bar (two items at most, no
 * children); the rest go in its More sheet. Add a module here and every menu shows it.
 */
export const NAV_GROUPS: readonly (readonly NavItem[])[] = [
  [
    { path: '/', label: 'Home', icon: 'nav-home', exact: true },
    { path: '/reports', label: 'Reports', icon: 'nav-reports', exact: false },
  ],
  [
    {
      path: '/support',
      label: 'Support',
      icon: 'nav-support',
      exact: false,
      children: SUPPORT_ITEMS,
    },
  ],
  [
    {
      path: '/integrations',
      label: 'Integrations',
      icon: 'nav-integrations',
      exact: false,
      children: INTEGRATION_ITEMS,
    },
  ],
  [
    {
      path: '/settings',
      label: 'Settings',
      icon: 'nav-settings',
      exact: false,
      children: SETTINGS_ITEMS,
    },
  ],
];
