/** Every page outside the craving flow and Reports, built from one kit: it fits, and it works. */
import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';

const PAGES = [
  '/settings',
  '/settings/general',
  '/settings/account',
  '/settings/users',
  '/integrations',
  '/integrations/notifications',
  '/integrations/notifications/help',
  '/integrations/notifications/new/apprise',
  '/integrations/authentication',
  '/integrations/authentication/new',
  '/integrations/authentication/new?view=groups',
  '/settings/shape',
  '/settings/shape/map',
  '/settings/shape/swell/new',
  '/settings/shape/break/new',
  '/settings/shape/principle/new',
  '/settings/shape/swell/bored',
  '/settings/shape/crest/crest',
  '/no-such-page',
];

/** Panels whose controls don't all end on one right edge, and by how much. */
const ragged = (): string[] =>
  [...document.querySelectorAll('.kit-panel')].flatMap((panel) => {
    const edges = [...panel.querySelectorAll('crest-row > div > div:last-child')]
      .filter((c) => c.getBoundingClientRect().width > 0)
      .map((c) => Math.round(c.getBoundingClientRect().right));
    return new Set(edges).size > 1 ? [edges.join(', ')] : [];
  });

/** Panels narrower than a phone allows: a collapsed one still "fits" and has no ragged edge. */
const squashed = (): number[] =>
  [...document.querySelectorAll('.kit-panel')]
    .filter((p) => p.getClientRects().length && !p.closest('dialog'))
    .map((p) => p.getBoundingClientRect().width)
    .filter((w) => w < 250);

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.locator('main crest-section, main crest-auth-horizon').first()).toBeAttached();
}

for (const device of ['phone-393', 'desktop-1024', 'desktop-1440'] as const) {
  test.describe(device, () => {
    test.use(PINNED[device]);

    test('every page fits, and wide ones use their width', { tag: '@pinned' }, async ({ page }) => {
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.locator('main h1')).toBeVisible();
        await expectFits(page, `${device} ${path}`);
        expect(await page.evaluate(squashed), `${path}: squashed panels`).toEqual([]);
        expect(await page.evaluate(ragged), `${path}: control edges`).toEqual([]);
        const wide = page.locator('main.page-settings, main .page-settings');
        if (device === 'desktop-1440' && (await wide.count())) {
          expect((await wide.first().boundingBox())!.width, path).toBeGreaterThan(1000);
        }
      }
    });
  });
}

test.describe('signed out', () => {
  for (const device of ['phone-393', 'desktop-1440'] as const) {
    test.describe(device, () => {
      // the signed-out visit's 401 is logged by the browser
      test.use({ ...PINNED[device], own: { fresh: true }, strictErrors: false });

      test('the first-account page fits', { tag: '@pinned' }, async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
        await expectFits(page, `${device} setup`);
      });
    });
  }
});

test.describe('on a wide window', () => {
  test.use({ ...PINNED['desktop-1440'], own: {} });

  test(
    'the tabs move between pages and mark where you are',
    { tag: '@pinned' },
    async ({ page }) => {
      await open(page, '/settings/general');
      const tabs = page.getByRole('navigation', { name: 'Settings' }).last();
      await expect(tabs.getByRole('link', { name: 'General' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await tabs.getByRole('link', { name: 'Users' }).click();
      await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible();
      await expect(tabs.getByRole('link', { name: 'Users' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  test('a password is changed', { tag: '@pinned' }, async ({ page, account }) => {
    await open(page, '/settings/account');
    await page.getByRole('button', { name: 'Change password' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Current password', { exact: true }).fill(account.password);
    await sheet.getByLabel('New password', { exact: true }).fill('tide pools at dawn');
    await sheet.getByRole('button', { name: 'Save password' }).click();
    await expect(sheet).toBeHidden();
  });

  test('a user is added', { tag: '@pinned' }, async ({ page }) => {
    await open(page, '/settings/users');
    await page.getByRole('button', { name: 'Add a user' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Username', { exact: true }).fill('jo');
    await sheet.getByLabel('Name', { exact: true }).fill('Jo');
    await sheet.getByLabel('Password', { exact: true }).fill('tide pools at dawn');
    await sheet.getByRole('button', { name: 'Add user' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'Edit Jo' })).toBeVisible();
  });

  test('a swell is made and deleted', { tag: '@pinned' }, async ({ page }) => {
    await open(page, '/settings/shape/swell/new');
    await page.getByLabel('Name', { exact: true }).fill('Low tide');
    await page.getByRole('button', { name: 'Add a break' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Take a short walk/ })
      .click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Save it' }).click();
    await expect(page.getByRole('status')).toContainText('Saved Low tide');
    await page.getByRole('link', { name: 'Low tide' }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('heading', { name: 'Shape', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Low tide' })).toHaveCount(0);
  });

  test(
    "a new provider's groups are a view of the same draft",
    { tag: '@pinned' },
    async ({ page }) => {
      await open(page, '/integrations/authentication/new');
      await page.getByLabel('Client ID', { exact: true }).fill('crest');
      await page.getByRole('link', { name: 'Groups and claims' }).click();
      await expect(page).toHaveURL(/view=groups$/);
      await page.getByLabel('Admin groups', { exact: true }).fill('crew');
      await page.goBack();
      await expect(page.getByLabel('Client ID', { exact: true })).toHaveValue('crest');
      await page.getByRole('link', { name: 'Groups and claims' }).click();
      await expect(page.getByLabel('Admin groups', { exact: true })).toHaveValue('crew');
    },
  );
});
