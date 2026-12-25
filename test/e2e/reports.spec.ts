import { expectFits } from './support/fits';
import { snap } from './support/snap';
import { seedJournal } from './support/wave';
import { expect, test } from './fixtures';

test(
  'reports: every tab, the table twin, and the range in the URL',
  { tag: '@matrix' },
  async ({ page, api }) => {
    await seedJournal(api);

    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Your waves' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Over time' })).toBeVisible();
    expect(page.url()).toMatch(/\/reports\/overview$/);
    await expectFits(page, '1-overview');

    // The chart has a table twin.
    await page.getByRole('button', { name: 'View as table' }).first().click();
    await expect(page.getByRole('table').first()).toBeVisible();
    await expectFits(page, '1b-table');

    // The range sticks to the URL and survives a tab change.
    await page.getByRole('button', { name: '30 days' }).click();
    await page.waitForURL('**range=30d');
    await page.getByRole('link', { name: 'Patterns' }).click();
    await expect(page.getByRole('heading', { name: 'Day by day' })).toBeVisible();
    expect(page.url()).toContain('range=30d');
    await expectFits(page, '2-patterns');
    await page.locator('crest-heat-grid button').filter({ hasText: /\d/ }).first().click();
    await expect(page.locator('crest-heat-grid p[aria-live]').first()).not.toContainText(
      'Tap a square',
    );

    await page.getByRole('link', { name: 'The crest' }).click();
    await expect(page.getByText('average drop')).toBeVisible();
    await expectFits(page, '3-crest');

    await page.getByRole('link', { name: 'What helps' }).click();
    await expect(page.getByRole('heading', { name: 'What stirs it up' })).toBeVisible();
    await expectFits(page, '4-helps');

    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByRole('list').last().getByRole('listitem').first()).toBeVisible();
    await page.getByRole('button', { name: 'Check-ins' }).click();
    await expect(page.getByText('Check-in').first()).toBeVisible();
    await expectFits(page, '5-history');
    await snap(page, '5-history', [page.getByRole('list').last()]); // dates move every day
  },
);

test('an unknown range falls back to the default, and the nav goes home', async ({ page }) => {
  await page.goto('/reports/helps?range=garbage'); // unknown range: the default, no error
  await expect(page.getByRole('button', { name: '90 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('link', { name: 'Home' }).last().click();
  await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
});
