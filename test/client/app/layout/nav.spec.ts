import {
  INTEGRATION_ITEMS,
  NAV_GROUPS,
  SETTINGS_ITEMS,
  SUPPORT_ITEMS,
} from '../../../../src/client/src/app/layout/nav';
import { NAV_ICONS } from '../../../../src/client/src/app/shared/ui/icon/nav-icons';

const labels = (items: readonly { label: string }[]): string[] => items.map((i) => i.label);

describe('nav', () => {
  it('groups the modules in order', () => {
    expect(NAV_GROUPS.map(labels)).toEqual([
      ['Home', 'Reports'],
      ['Support'],
      ['Integrations'],
      ['Settings'],
    ]);
  });

  it('keeps the phone bar (the first group) to two items with no sub-pages', () => {
    expect(NAV_GROUPS[0]!.length).toBeLessThanOrEqual(2);
    for (const item of NAV_GROUPS[0]!) expect(item.children).toBeUndefined();
  });

  it('lists the sub-pages, each under its parent path', () => {
    expect(labels(SUPPORT_ITEMS)).toEqual(['Trusted Contacts', 'Returning Notes']);
    expect(labels(INTEGRATION_ITEMS)).toEqual(['Notifications', 'Sign-in']);
    expect(labels(SETTINGS_ITEMS)).toEqual(['Account', 'General', 'Users', 'Shape']);
    for (const item of NAV_GROUPS.flat())
      for (const child of item.children ?? [])
        expect(child.path.startsWith(item.path + '/'), child.path).toBe(true);
  });

  it('has a drawn icon for every destination', () => {
    const all = NAV_GROUPS.flat().flatMap((i) => [i, ...(i.children ?? [])]);
    for (const item of all) expect(NAV_ICONS[item.icon], item.icon).toBeDefined();
  });
});
