/** One list of destinations, used by both the desktop sidebar and the phone bottom nav (DRY). */
export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly exact: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/', label: 'Home', icon: 'house', exact: true },
  { path: '/reports', label: 'Reports', icon: 'chart-column', exact: false },
  { path: '/shape', label: 'Shape', icon: 'shell', exact: false },
];
