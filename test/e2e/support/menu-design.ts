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
  /** y of each row, by href, and of the two group dividers. */
  collapsedY: {
    rows: { '/': 85, '/reports': 133, '/integrations': 186, '/settings': 239 },
    dividers: [181, 234],
  },
  openY: {
    rows: {
      '/': 85,
      '/reports': 133,
      '/integrations': 186,
      '/integrations/notifications': 234,
      '/integrations/authentication': 282,
      '/settings': 335,
      '/settings/account': 383,
      '/settings/general': 431,
      '/settings/users': 479,
      '/settings/shape': 527,
    },
    dividers: [181, 330],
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
    height: 423,
    rowX: 17,
    rowHeight: 44,
    rows: 8,
    handle: { width: 40, height: 4, top: 13 },
  },
} as const;
