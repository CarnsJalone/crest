/** One list of destinations, used by the desktop sidebar, the phone bottom nav and the Settings hub (DRY). */
export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly exact: boolean;
  /** Sub-pages. The sidebar lists them under the item; the phone nav and the hub use the item itself. */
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

export const SETTINGS_ITEMS: readonly NavItem[] = [
  { path: '/settings/account', label: 'Account', icon: 'user-round', exact: false },
  {
    path: '/settings/general',
    label: 'General',
    icon: 'sliders-horizontal',
    exact: false,
    adminOnly: true,
  },
  { path: '/settings/integrations', label: 'Integrations', icon: 'plug', exact: false },
  { path: '/settings/users', label: 'Users', icon: 'users', exact: false, adminOnly: true },
  { path: '/settings/shape', label: 'Shape', icon: 'shell', exact: false, adminOnly: true },
];

export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/', label: 'Home', icon: 'house', exact: true },
  { path: '/reports', label: 'Reports', icon: 'chart-column', exact: false },
  {
    path: '/settings',
    label: 'Settings',
    icon: 'settings',
    exact: false,
    children: SETTINGS_ITEMS,
  },
];
