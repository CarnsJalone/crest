/**
 * The menu as designed (.design/crest.figcraft, layout/sidebar), in px. The one source of numbers for
 * menu.spec.ts.
 */
export const RAIL = {
  collapsed: 72,
  open: 240,
  padding: 12,
  row: { height: 44, collapsed: 48, open: 216 },
  profile: { y: 12, height: 56 },
  avatar: { x: 16, y: 20, size: 40 },
  name: { x: 68, y: 23 },
  account: { y: 42 },
  icon: { x: 24, size: 24, top: 10 },
  /** Under the profile. */
  profileDivider: 76,
  /** y of each row, by href, and of the group dividers. */
  collapsedY: {
    rows: { '/': 85, '/reports': 133, '/support': 186, '/integrations': 239, '/settings': 292 },
    dividers: [181, 234, 287],
  },
  openY: {
    rows: {
      '/': 85,
      '/reports': 133,
      '/support': 186,
      '/support/trusted-contacts': 234,
      '/support/notes': 282,
      '/integrations': 335,
      '/integrations/notifications': 383,
      '/integrations/authentication': 431,
      '/settings': 484,
      '/settings/account': 532,
      '/settings/general': 580,
      '/settings/users': 628,
      '/settings/shape': 676,
    },
    dividers: [181, 330, 479],
  },
  toggleY: 944,
} as const;

export const PHONE = {
  width: 393,
  height: 852,
  header: 56,
  avatar: { x: 16, size: 40, y: 7.5 },
  brandX: 68,
  themeIcon: { x: 353, size: 24 },
  bar: { height: 64, columns: 3 },
  /** An admin's More sheet: its height, the padding inside its 1 px line, the handle and the rows. */
  sheet: {
    height: 572,
    rowX: 17,
    rowHeight: 44,
    rows: 11,
    handle: { width: 40, height: 4, top: 13 },
  },
} as const;
