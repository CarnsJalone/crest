import { NAV_ITEMS, SETTINGS_ITEMS, visibleNav } from '../../../../src/client/src/app/layout/nav';

const labels = (items: readonly { label: string }[]): string[] => items.map((i) => i.label);

describe('visibleNav', () => {
  const settingsOf = (admin: boolean) =>
    visibleNav(NAV_ITEMS, admin).find((i) => i.label === 'Settings')!.children!;

  it('shows a member only their own pages and the notification services', () => {
    expect(labels(settingsOf(false))).toEqual(['Account', 'Integrations']);
  });

  it('shows an admin everything, including Users', () => {
    expect(labels(settingsOf(true))).toEqual(labels(SETTINGS_ITEMS));
    expect(labels(settingsOf(true))).toContain('Users');
  });

  it('never changes the source list', () => {
    visibleNav(NAV_ITEMS, false);
    expect(labels(SETTINGS_ITEMS)).toContain('Shape');
  });
});
