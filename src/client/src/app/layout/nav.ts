/** One list of destinations, used by the desktop sidebar, the phone bottom nav and the Settings hub (DRY). */
export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly exact: boolean;
  /** One line shown on the Settings hub. */
  readonly description?: string;
  /** Sub-pages. The sidebar lists them under the item; the phone nav and the hub use the item itself. */
  readonly children?: readonly NavItem[];
}

export const SETTINGS_ITEMS: readonly NavItem[] = [
  {
    path: '/settings/shape',
    label: 'Shape',
    icon: 'shell',
    exact: false,
    description: 'Swells, breaks and principles: what makes a wave rise, and what helps.',
  },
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
