import {
  NAV_GROUPS,
  SETTINGS_ITEMS,
  visibleGroups,
} from '../../../../src/client/src/app/layout/nav';

const all = (admin: boolean): string[] =>
  visibleGroups(NAV_GROUPS, admin)
    .flat()
    .flatMap((i) => [i, ...(i.children ?? [])])
    .map((i) => i.label);

describe('visibleGroups', () => {
  it('shows a member only their own pages and the notification services', () => {
    expect(all(false)).toEqual([
      'Home',
      'Reports',
      'Support',
      'Trusted Contacts',
      'Returning Notes',
      'Integrations',
      'Notifications',
      'Settings',
      'Account',
    ]);
  });

  it('shows an admin everything', () => {
    expect(all(true)).toEqual([
      'Home',
      'Reports',
      'Support',
      'Trusted Contacts',
      'Returning Notes',
      'Integrations',
      'Notifications',
      'Sign-in',
      'Settings',
      'Account',
      'General',
      'Users',
      'Shape',
    ]);
  });

  it('drops a group left empty', () => {
    const groups = [[{ path: '/a', label: 'A', icon: 'x', exact: false, adminOnly: true }]];
    expect(visibleGroups(groups, false)).toEqual([]);
  });

  it('never changes the source lists', () => {
    visibleGroups(NAV_GROUPS, false);
    expect(SETTINGS_ITEMS.map((i) => i.label)).toContain('Shape');
    expect(NAV_GROUPS[2]![0]!.children!.map((i) => i.label)).toContain('Sign-in');
  });
});
