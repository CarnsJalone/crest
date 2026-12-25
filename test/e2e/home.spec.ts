import { expectFits } from './support/fits';
import { expect, test } from './fixtures';

test('a check-in, and the theme toggle remembers its pick', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); // remembered
  await page.getByRole('button', { name: /Waters are calm right now/ }).click();
  await expect(page.getByRole('heading', { name: 'Nice. Logged.' })).toBeVisible();
  await expectFits(page, 'checked-in');
});

test.describe('a page that is not there', () => {
  test.use({ strictErrors: false }); // the 404s are the point

  test('deep links and unknown pages', async ({ page }) => {
    await page.goto('/s/00000000-0000-0000-0000-000000000000/w'); // no such wave: home
    await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
    await page.goto('/no/such/page');
    await expect(page.getByRole('heading', { name: "We couldn't find that page." })).toBeVisible();
    await page.goto('/slip/logged'); // reachable directly, and reloadable
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Logged.' })).toBeVisible();
  });
});

test('a wave left open: one slip link and a sane heading order', async ({ page, api }) => {
  await api.post('/api/v1/sessions', { data: { entry: 'craving' } });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'How did it go?' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'I slipped' })).toHaveCount(1);
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('main h1, main h2')].map((e) => e.tagName),
  );
  expect(order.slice(0, 2)).toEqual(['H1', 'H2']);
});
