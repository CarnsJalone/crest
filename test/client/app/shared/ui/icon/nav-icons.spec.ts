import { CHOICE_ICONS } from '../../../../../../src/client/src/app/shared/ui/icon/choice-icons';
import { ICON_SET } from '../../../../../../src/client/src/app/shared/ui/icon/icon-set';
import { NAV_ICONS } from '../../../../../../src/client/src/app/shared/ui/icon/nav-icons';

describe('menu icons', () => {
  const names = Object.keys(NAV_ICONS);

  it('draws all thirteen', () => {
    expect(names.sort()).toEqual(
      [
        'account',
        'general',
        'home',
        'integrations',
        'more',
        'notifications',
        'oidc',
        'reports',
        'settings',
        'shape',
        'support',
        'theme',
        'users',
      ].map((n) => `nav-${n}`),
    );
    for (const name of names) expect(NAV_ICONS[name]).toContain('<path d="');
  });

  it('never clashes with an icon that someone can pick (the last one registered wins)', () => {
    for (const name of names) {
      expect(ICON_SET[name], name).toBeUndefined();
      expect(CHOICE_ICONS[name], name).toBeUndefined();
    }
  });
});
