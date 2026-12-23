import { expect, type Locator, type Page, test } from '@playwright/test';

export const MATRIX = process.env['CREST_E2E_MATRIX'] === '1';
const NOSNAP = process.env['CREST_E2E_NOSNAP'] === '1';

/**
 * A screenshot diff, in the matrix run only (the everyday run takes none). Baselines are per
 * platform and device; refresh with `npm run e2e:matrix -- --update-snapshots`.
 */
export async function snap(page: Page, name: string, mask: Locator[] = []): Promise<void> {
  if (!MATRIX || NOSNAP) return;
  await expect(page, `screenshot ${name}`).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    mask,
    maxDiffPixelRatio: 0.01,
  });
}

export { test };

/** The greeting is picked at random (and wraps to one line or two), so a screenshot pins it. */
export async function pinGreeting(page: Page): Promise<void> {
  await page.route('**/api/v1/greeting', (route) =>
    route.fulfill({ json: { text: 'Welcome back. No rush.' } }),
  );
}
