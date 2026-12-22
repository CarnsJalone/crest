/** One list of destinations, used by the desktop sidebar, the phone bottom nav and the Settings hub (DRY). */
export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly exact: boolean;
  /** Sub-pages. The sidebar lists them under the item; the phone nav and the hub use the item itself. */
  readonly children?: readonly NavItem[];
}

export const SETTINGS_ITEMS: readonly NavItem[] = [
  { path: '/settings/general', label: 'General', icon: 'sliders-horizontal', exact: false },
  { path: '/settings/integrations', label: 'Integrations', icon: 'plug', exact: false },
  {
    path: '/settings/shape',
    label: 'Shape',
    icon: 'shell',
    exact: false,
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
