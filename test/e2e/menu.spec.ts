/** The side menu and the phone menu, against the design (numbers in support/menu-design.ts). */
import type { Locator, Page } from '@playwright/test';
import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { PHONE, RAIL } from './support/menu-design';
import { expect, test } from './fixtures';

const NAME = 'Robin Shore';

test.beforeEach(async ({ api }) => {
  const res = await api.patch('/api/v1/auth/me', { data: { display_name: NAME } });
  expect(res.ok(), await res.text()).toBe(true);
});

const rail = (page: Page) => page.locator('crest-sidebar nav');
const profile = (page: Page) => rail(page).locator(':scope > a');
const row = (page: Page, href: string) => rail(page).locator(`a.menu-row[href="${href}"]`);
const toggle = (page: Page) => rail(page).locator('crest-theme-toggle button');

const box = async (l: Locator) => (await l.boundingBox())!;
const width = async (page: Page) => (await box(rail(page))).width;

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await expect(profile(page)).toContainText(NAME);
}

/** Hover the menu and wait until it has finished opening: full width, sub-pages in place. */
async function openRail(page: Page) {
  await page.mouse.move(36, 700);
  await expect.poll(() => width(page)).toBe(RAIL.open);
  await expect
    .poll(async () => (await box(row(page, '/settings'))).y)
    .toBe(RAIL.openY.rows['/settings']);
}

async function closeRail(page: Page) {
  await page.mouse.move(900, 300);
  await expect.poll(() => width(page)).toBe(RAIL.collapsed);
}

function near(actual: number, expected: number, tolerance: number, what: string) {
  expect(
    Math.abs(actual - expected),
    `${what}: ${actual}, designed ${expected}`,
  ).toBeLessThanOrEqual(tolerance);
}

async function expectBox(
  l: Locator,
  want: { x?: number; y?: number; width?: number; height?: number },
  what: string,
  tolerance = 0.5,
) {
  const got = await box(l);
  for (const [k, v] of Object.entries(want))
    near(got[k as keyof typeof got], v, tolerance, `${what} ${k}`);
}

async function expectRail(page: Page, state: 'collapsed' | 'open') {
  const open = state === 'open';
  const wide = open ? RAIL.row.open : RAIL.row.collapsed;
  const at = open ? RAIL.openY : RAIL.collapsedY;
  await expectBox(rail(page), { x: 0, y: 0, width: open ? RAIL.open : RAIL.collapsed }, 'rail');
  await expectBox(
    profile(page),
    { x: RAIL.padding, y: RAIL.profile.y, width: wide, height: RAIL.profile.height },
    `${state} profile`,
  );
  await expectBox(
    profile(page).locator('crest-avatar'),
    { x: RAIL.avatar.x, y: RAIL.avatar.y, width: RAIL.avatar.size, height: RAIL.avatar.size },
    `${state} avatar`,
  );
  const dividers = rail(page).locator('[data-divider]');
  for (const [i, y] of [RAIL.profileDivider, ...at.dividers].entries())
    await expectBox(
      dividers.nth(i),
      { x: RAIL.padding, y, width: wide, height: 1 },
      `${state} divider ${i}`,
    );
  for (const [href, y] of Object.entries(at.rows)) {
    await expectBox(
      row(page, href),
      { x: RAIL.padding, y, width: wide, height: RAIL.row.height },
      `${state} ${href}`,
    );
    const icon = row(page, href).locator('crest-icon');
    if (await icon.count())
      await expectBox(
        icon,
        { x: RAIL.icon.x, y: y + RAIL.icon.top, width: RAIL.icon.size, height: RAIL.icon.size },
        `${state} ${href} icon`,
      );
  }
  await expectBox(
    toggle(page),
    { x: RAIL.padding, y: RAIL.toggleY, width: wide, height: RAIL.row.height },
    `${state} theme toggle`,
  );
}

test.describe('the side menu', () => {
  test.use(PINNED['desktop-1440']);

  test('is laid out as designed, collapsed and open', { tag: '@pinned' }, async ({ page }) => {
    await ready(page);
    await expectRail(page, 'collapsed');
    await expect(row(page, '/settings/users')).toBeHidden();
    await openRail(page);
    await expectRail(page, 'open');
    const [name, label] = await profile(page).locator('.rail-label > span').all();
    await expectBox(name!, { x: RAIL.name.x, y: RAIL.name.y }, 'name');
    await expectBox(label!, { x: RAIL.name.x, y: RAIL.account.y }, '"Account"');
  });

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(scheme, () => {
      test.use({ colorScheme: scheme });

      test('is coloured and set in type from the tokens', { tag: '@pinned' }, async ({ page }) => {
        await ready(page);
        await openRail(page);
        const token = (name: string) =>
          page.evaluate((n) => {
            const probe = document.body.appendChild(document.createElement('i'));
            probe.style.color = `var(${n})`;
            const c = getComputedStyle(probe).color;
            probe.remove();
            return c;
          }, name);
        const css = (l: Locator, property: string, pseudo?: string) =>
          l.evaluate((e, [p, ps]) => getComputedStyle(e, ps || null).getPropertyValue(p!), [
            property,
            pseudo ?? '',
          ] as const);
        expect(await css(rail(page), 'background-color')).toBe(await token('--surface'));
        expect(await css(rail(page), 'background-color', '::after')).toBe(await token('--line'));
        const home = row(page, '/');
        expect(await css(home, 'background-color')).toBe(await token('--primary-soft'));
        expect(await css(home, 'color')).toBe(await token('--on-primary-soft'));
        const reports = row(page, '/reports');
        expect(await css(reports, 'color')).toBe(await token('--ink'));
        const name = profile(page).getByText(NAME);
        const sub = profile(page).getByText('Account');
        expect(await css(name, 'color')).toBe(await token('--ink'));
        expect(await css(sub, 'color')).toBe(await token('--muted'));
        const avatar = profile(page).locator('crest-avatar');
        expect(await css(avatar, 'background-color')).toBe(await token('--primary'));
        expect(await css(avatar, 'color')).toBe(await token('--on-primary'));
        for (const divider of await rail(page).locator('[data-divider]').all())
          expect(await css(divider, 'background-color')).toBe(await token('--line'));

        const type = async (l: Locator) =>
          [
            (await css(l, 'font-family')).split(',')[0]!.replace(/["']/g, ''),
            await css(l, 'font-size'),
            await css(l, 'font-weight'),
          ].join(' ');
        expect(await type(name)).toBe('Inter 14px 600');
        expect(await type(sub)).toBe('Inter 12px 400');
        expect(await type(reports)).toBe('Inter 16px 500');
        expect(await type(toggle(page))).toBe('Inter 16px 500');
        expect(await type(row(page, '/settings/users'))).toBe('Inter 14px 500');
        expect(await type(avatar)).toBe('Inter 14px 600');
      });
    });
  }

  test('keeps its icons still as it opens', { tag: '@pinned' }, async ({ page }) => {
    await ready(page);
    const icons = () =>
      Promise.all(
        ['/', '/reports', '/support', '/integrations', '/settings'].map(
          async (href) => (await box(row(page, href).locator('crest-icon'))).x,
        ),
      );
    const before = await icons();
    await openRail(page);
    expect(await icons()).toEqual(before);
  });

  test(
    'lights one row: the page when open, its parent when collapsed',
    { tag: '@pinned' },
    async ({ page }) => {
      await ready(page, '/settings/users');
      const filled = () =>
        rail(page)
          .locator('a.menu-row')
          .evaluateAll((all) =>
            all
              .filter((a) => a.checkVisibility({ visibilityProperty: true }))
              .filter((a) => getComputedStyle(a).backgroundColor !== 'rgba(0, 0, 0, 0)')
              .map((a) => a.textContent!.trim()),
          );
      await expect.poll(filled).toEqual(['Settings']);
      await openRail(page);
      await expect.poll(filled).toEqual(['Users']);
      await closeRail(page);
      await expect.poll(filled).toEqual(['Settings']);
    },
  );

  test.describe('in motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test(
      'a quick click lands on the icon that was aimed at',
      { tag: '@pinned' },
      async ({ page }) => {
        await ready(page);
        await row(page, '/settings').click();
        await expect(page).toHaveURL(/\/settings$/);
      },
    );

    test(
      'pressing a row does not move it from under the pointer',
      { tag: '@pinned' },
      async ({ page }) => {
        await ready(page);
        await row(page, '/settings').hover();
        await page.mouse.down();
        // Focus from a press waits like hover does, so the sub-pages are not sliding in yet.
        const delay = await rail(page)
          .locator('.rail-children')
          .first()
          .evaluate((e) => getComputedStyle(e).transitionDelay);
        expect(delay).toBe('0.3s, 0.3s, 0.5s');
        await page.mouse.up();
        await expect(page).toHaveURL(/\/settings$/);
      },
    );

    test('a click on the open menu lands too', { tag: '@pinned' }, async ({ page }) => {
      await ready(page);
      await openRail(page);
      await row(page, '/settings').click();
      await expect(page).toHaveURL(/\/settings$/);
    });
  });

  test(
    'is walked in order by the keyboard, with the focus ring inside',
    { tag: '@pinned' },
    async ({ page }) => {
      await ready(page);
      await page.keyboard.press('Tab'); // skip link
      const order = [
        '/settings/account',
        '/',
        '/reports',
        '/support',
        '/support/trusted-contacts',
        '/support/notes',
        '/integrations',
        '/integrations/notifications',
        '/integrations/authentication',
        '/settings',
        '/settings/account',
        '/settings/general',
        '/settings/users',
        '/settings/shape',
      ];
      for (const href of order) {
        await page.keyboard.press('Tab');
        const focused = rail(page).locator('a:focus');
        await expect(focused).toHaveAttribute('href', href);
        await expect(focused).toHaveCSS('outline-offset', '-3px');
      }
      await expect.poll(() => width(page)).toBe(RAIL.open);
      await page.keyboard.press('Tab');
      await expect(toggle(page)).toBeFocused();
    },
  );
});

test.describe('a short window', () => {
  test.use(PINNED['desktop-short']);

  test(
    'scrolls the modules; profile and theme toggle stay',
    { tag: '@pinned' },
    async ({ page }) => {
      await ready(page);
      await page.mouse.move(36, 200);
      await expect.poll(() => width(page)).toBe(RAIL.open);
      await row(page, '/settings/shape').click();
      await expect(page).toHaveURL(/\/settings\/shape$/);
      await expect(profile(page)).toBeInViewport({ ratio: 1 });
      await expect(toggle(page)).toBeInViewport({ ratio: 1 });
    },
  );
});

test.describe('an iPad on its side', () => {
  test.use(PINNED['ipad-landscape']);

  test(
    'reaches Notifications through the Integrations hub',
    { tag: '@pinned' },
    async ({ page }) => {
      await ready(page);
      await row(page, '/integrations').tap();
      await expect(page.getByRole('heading', { name: 'Integrations', level: 1 })).toBeVisible();
      await page.locator('main a[href="/integrations/notifications"]').tap();
      await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    },
  );
});

test.describe('the phone menu', () => {
  test.use(PINNED['phone-393']);

  const header = (page: Page) => page.locator('crest-header');
  const bar = (page: Page) => page.locator('crest-bottom-nav nav[aria-label="Main"]');
  const more = (page: Page) => bar(page).getByRole('button', { name: 'More' });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'More' });

  async function home(page: Page) {
    await page.goto('/');
    await expect(header(page).getByRole('link', { name: `Account, ${NAME}` })).toBeVisible();
  }

  test('is laid out as designed', { tag: '@pinned' }, async ({ page }) => {
    await home(page);
    await expectBox(header(page), { x: 0, y: 0, height: PHONE.header }, 'header', 1);
    const { avatar, themeIcon } = PHONE;
    await expectBox(
      header(page).locator('crest-avatar'),
      { x: avatar.x, y: avatar.y, width: avatar.size, height: avatar.size },
      'avatar',
      1,
    );
    await expectBox(header(page).locator('a[href="/"]'), { x: PHONE.brandX }, 'brand', 1);
    await expectBox(
      header(page).locator('crest-icon'),
      { x: themeIcon.x, width: themeIcon.size },
      'theme icon',
      1,
    );
    const line = bar(page).locator('..');
    await expectBox(
      line,
      { x: 0, y: PHONE.height - PHONE.bar.height, height: PHONE.bar.height },
      'bar',
      1,
    );
    const columns = await bar(page).locator(':scope > *').all();
    expect(columns).toHaveLength(PHONE.bar.columns);
    for (const [i, column] of columns.entries())
      await expectBox(
        column,
        { x: (i * PHONE.width) / 3, width: PHONE.width / 3 },
        `column ${i}`,
        1,
      );

    await more(page).click();
    const top = PHONE.height - PHONE.sheet.height;
    await expectBox(
      sheet(page),
      { x: 0, y: top, width: PHONE.width, height: PHONE.sheet.height },
      'sheet',
      1,
    );
    const { handle, rowX, rowHeight, rows } = PHONE.sheet;
    await expectBox(
      sheet(page).locator('span[aria-hidden="true"]').first(),
      {
        x: (PHONE.width - handle.width) / 2,
        y: top + handle.top,
        width: handle.width,
        height: handle.height,
      },
      'handle',
      1,
    );
    const links = await sheet(page).getByRole('link').all();
    expect(links).toHaveLength(rows);
    for (const link of links)
      await expectBox(
        link,
        { x: rowX, width: PHONE.width - 2 * rowX, height: rowHeight },
        'sheet row',
        1,
      );
  });

  test(
    'More leads to a page and closes; Esc closes it too',
    { tag: '@pinned' },
    async ({ page }) => {
      await home(page);
      await more(page).click();
      await expect(sheet(page)).toBeVisible();
      await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
      await expectFits(page, 'More sheet');
      await sheet(page).getByRole('link', { name: 'Sign-in' }).click();
      await expect(page).toHaveURL(/\/integrations\/authentication$/);
      await expect(sheet(page)).toBeHidden();
      await expect(more(page)).toHaveClass(/text-primary/);
      await more(page).click();
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toBeHidden();
      await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    },
  );

  test.describe('on the smallest phone', () => {
    test.use(PINNED['small-320']);

    test('fits with the sheet open', { tag: '@pinned' }, async ({ page }) => {
      await home(page);
      await more(page).click();
      await expect(sheet(page)).toBeVisible();
      await expectFits(page, 'More sheet at 320');
    });
  });
});

test('old Integrations links still arrive', async ({ page }) => {
  for (const [from, to] of [
    ['/settings/integrations', '/integrations/notifications'],
    ['/settings/integrations/help', '/integrations/notifications/help'],
    ['/settings/integrations/authentication', '/integrations/authentication'],
  ] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(new RegExp(`${to}$`));
    await expect(page.locator('main h1')).toBeVisible();
  }
});

test.describe('a member', () => {
  test.use({ role: 'member' });

  for (const device of ['phone-393', 'desktop-1440'] as const) {
    test.describe(device, () => {
      test.use(PINNED[device]);

      test('sees no admin pages in the menu', { tag: '@pinned' }, async ({ page }) => {
        await page.goto('/');
        const menu =
          device === 'phone-393'
            ? page.locator('crest-more-sheet')
            : page.locator('crest-sidebar nav');
        await expect(menu.locator('a[href="/integrations/notifications"]')).toBeAttached();
        for (const gone of ['Sign-in', 'General', 'Users', 'Shape'])
          await expect(menu.getByText(gone)).toHaveCount(0);
      });
    });
  }
});
