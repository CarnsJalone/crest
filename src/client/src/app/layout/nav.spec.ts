import { NAV_ITEMS, SETTINGS_ITEMS } from './nav';

describe('nav', () => {
  it('keeps the phone nav to three thumb-reachable items', () => {
    expect(NAV_ITEMS.length).toBeLessThanOrEqual(3);
  });

  it('puts the settings pages under Settings, all inside /settings', () => {
    const settings = NAV_ITEMS.find((i) => i.label === 'Settings');
    expect(settings?.children).toBe(SETTINGS_ITEMS);
    expect(SETTINGS_ITEMS.map((i) => i.label)).toContain('Shape');
    for (const child of SETTINGS_ITEMS) expect(child.path.startsWith('/settings/')).toBe(true);
  });

  it('describes every settings page for the hub', () => {
    for (const child of SETTINGS_ITEMS) expect(child.description).toBeTruthy();
  });
});
