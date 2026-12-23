import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { snap } from './support/snap';
import { expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';

const fill = (where: Page | Locator, label: string, value: string) =>
  where.getByLabel(label, { exact: true }).fill(value);

/** The "Add a break" sheet: make a new one, with the once-per-visit question when files are in use. */
async function addBreakInSheet(page: Page, name: string, confirm = false) {
  await page.getByRole('button', { name: 'Add a break' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Make a new one' }).click();
  await fill(sheet, 'Name', name);
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  if (confirm) await sheet.getByRole('button', { name: 'Save it' }).click();
  await expect(sheet).toBeHidden();
}

/** On a swell's form, "Add a break" opens the sheet: pick one that exists. */
async function pickBreak(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add a break' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(sheet).toBeHidden();
}

test(
  'the Shape pages fit, and a file item opens read-only',
  { tag: '@matrix' },
  async ({ page }) => {
    await page.goto('/settings/shape');
    await expect(page.getByRole('heading', { name: 'Shape', exact: true })).toBeVisible();
    await expect(page.getByText('set up from config files')).toBeVisible();
    await expect(page.getByText('From your config files').first()).toBeVisible();
    await expectFits(page, '1-overview');
    await snap(page, '1-overview');

    await page.getByRole('link', { name: 'Add a swell' }).click();
    await expect(page.getByRole('heading', { name: 'New swell' })).toBeVisible();
    await expectFits(page, '2-new-swell');

    // A file item opens read-only: locked, no Save, fields disabled.
    await page.goto('/settings/shape/swell/bored');
    await expect(page.getByText('comes from your config files').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByLabel('Name', { exact: true })).toBeDisabled();
    await expectFits(page, '3-locked');
  },
);

test.describe('making things in the app, on a server of its own', () => {
  // The 409 when deleting a break that is still in use is the point, so a console error is expected.
  test.use({ own: {}, ...PINNED['desktop-1366'], strictErrors: false });

  test(
    'make a break and a swell, ride it, and delete in the right order',
    { tag: '@pinned' },
    async ({ page, api }) => {
      await page.goto('/settings/shape');

      // The first save of a visit asks once; the id follows the name.
      await page.getByRole('button', { name: 'Add a break' }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Make a new one' }).click();
      await fill(sheet, 'Name', 'Roll your shoulders');
      await expect(sheet.getByLabel('Id', { exact: true })).toHaveValue('roll-your-shoulders');
      await sheet.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(sheet.getByText('Save to this app?')).toBeVisible();
      await expectFits(page, 'shape-flow 1-confirm');
      await sheet.getByRole('button', { name: 'Save it' }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByRole('link', { name: 'Roll your shoulders' }).first()).toBeVisible();

      // The full form shows the YAML that will be saved.
      await page.goto('/settings/shape/break/new');
      await fill(page, 'Name', 'Hum a tune');
      await page.getByText('Show the YAML').click();
      await expect(page.locator('pre')).toContainText('id: hum-a-tune');

      // No second question. Build a swell from the new break and one from the files.
      await page.goto('/settings/shape');
      await page.getByRole('link', { name: 'Add a swell' }).click();
      await fill(page, 'Name', 'Restless legs');
      await pickBreak(page, 'Roll your shoulders');
      await pickBreak(page, 'Take a short walk');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toContainText('Saved Restless legs');
      await expect(page.getByRole('link', { name: 'Restless legs' })).toBeVisible();
      await expectFits(page, 'shape-flow 2-overview');

      // It is live: the normal flow offers it.
      await page.goto('/');
      await page.getByRole('button', { name: 'Riding a wave' }).click();
      await page.getByRole('button', { name: 'Restless legs' }).click();
      await expect(
        page.getByRole('heading', { name: 'How strong is it right now?' }),
      ).toBeVisible();
      await api.post('/api/v1/sessions', { data: { entry: 'ok_checkin' } }); // abandons the open wave

      // It can't be deleted while a swell uses it; deleting the swell frees it.
      await page.goto('/settings/shape/break/roll-your-shoulders');
      await page.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('heading', { name: 'Still in use' })).toBeVisible();
      await expect(page.getByRole('dialog')).toContainText('swell:restless-legs');
      await page.getByRole('button', { name: 'OK' }).click();
      await page.goto('/settings/shape/swell/restless-legs');
      await page.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('link', { name: 'Restless legs' })).toHaveCount(0);
      await page.goto('/settings/shape/break/roll-your-shoulders');
      await page.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('link', { name: 'Roll your shoulders' })).toHaveCount(0);
    },
  );
});

test('"Bring it ashore" offers the zip, with a command to check it', async ({ page, api }) => {
  await page.goto('/settings/shape');
  await page.getByRole('button', { name: 'Bring it ashore' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Unzip crest-config.zip')).toBeVisible();
  await expect(dialog.getByText('crest validate').first()).toBeVisible(); // a command to copy
  const link = dialog.getByRole('link', { name: 'Download crest-config.zip' });
  await expect(link).toBeVisible();
  await expectFits(page, 'shape-download sheet');

  const href = (await link.getAttribute('href'))!;
  const res = await api.get(href);
  expect(res.headers()['content-type']).toBe('application/zip');
});

test.describe('app mode: no config files at all', () => {
  test.use({ own: { kind: 'app' }, ...PINNED['desktop-1366'], colorScheme: 'dark' });

  test(
    'everything is built in the app, and the built-ins are locked',
    { tag: '@pinned' },
    async ({ page }) => {
      await page.goto('/shape');
      await expect(page.getByText('There are no config files')).toBeVisible();
      await expect(page.getByText('From your config files')).toHaveCount(0);
      // What ships with crest is there from the start, marked and locked.
      await expect(page.getByText('Built into crest').first()).toBeVisible();
      await expectFits(page, 'shape-app 1-empty');

      await addBreakInSheet(page, 'Hum a tune'); // no confirmation question in app mode
      await page.getByRole('link', { name: 'Add a swell' }).click();
      await fill(page, 'Name', 'Winding down');
      await pickBreak(page, 'Hum a tune');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toContainText('Saved Winding down');

      // A built-in opens read-only, with a way to change it.
      await page.goto('/settings/shape/swell/lonely');
      await expect(page.getByText('Built into crest. To change it')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);

      await page.goto('/shape');
      // The settings are editable here, and the greeting uses them.
      await page.getByRole('link', { name: 'Name, greetings and check-ins' }).click();
      await fill(page, 'Greetings (one per line)', 'Hello from the app.');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toContainText('Saved settings');

      await page.goto('/');
      await page.getByRole('button', { name: 'Riding a wave' }).click();
      await expect(page.getByRole('button', { name: 'Winding down' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Riding a high' })).toBeVisible(); // built in
      await expectFits(page, 'shape-app 2-flow');
    },
  );
});

for (const name of ['desktop-1366', 'small-320', 'iPad Mini'] as const) {
  test.describe(`the map (${name})`, () => {
    test.use(PINNED[name]);

    test('draws every link, or stacks them on a phone', { tag: '@pinned' }, async ({ page }) => {
      await page.goto('/settings/shape');
      await page.getByRole('link', { name: 'See the map' }).click();
      await expect(page.getByRole('heading', { name: 'Map' })).toBeVisible();
      if (name === 'small-320') {
        // phones: the same links as stacked groups, no drawing
        await expect(page.locator('svg path[stroke]')).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Bored and restless' }).first()).toBeVisible();
        await expectFits(page, 'map stacked');
      } else {
        await expect.poll(() => page.locator('svg path[stroke]').count()).toBeGreaterThanOrEqual(8); // every swell -> break and break -> principle link
        await page.getByRole('link', { name: 'Bored and restless' }).first().hover();
        // a hovered link is drawn in the primary colour (a flat line has no height, so count, don't look)
        await expect
          .poll(() => page.locator("svg path[stroke='var(--primary)']").count())
          .toBeGreaterThanOrEqual(1);
        await expectFits(page, 'map drawn');
        await page.getByRole('link', { name: 'Bored and restless' }).first().click();
        await expect(page.getByText('comes from your config files').first()).toBeVisible();
      }
    });
  });
}
