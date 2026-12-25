/** The highlight on a list row: water from the wave above it to the wave below it, not a box. */
import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { PINNED } from './support/devices';
import { newWave } from './support/wave';

/** The 6px strip each wave rule is drawn in; its line runs through the middle. */
const WAVE = 6;

async function expectFilled(row: Locator) {
  const fill = row.locator('.tide-fill');
  await expect
    .poll(() =>
      fill.evaluate((el) => {
        const f = el.getBoundingClientRect();
        const r = el.parentElement!.getBoundingClientRect();
        return [r.top - f.top, r.bottom - f.bottom, r.left - f.left, r.right - f.right].map(
          (n) => Math.round(n) + 0,
        );
      }),
    )
    .toEqual([WAVE, 0, 0, 0]);
  const style = await fill.evaluate((el) => {
    const s = getComputedStyle(el);
    return { radius: s.borderRadius, waves: s.maskImage.split('data:image/svg+xml').length - 1 };
  });
  expect(style, 'cut along both waves, no rounded box').toEqual({ radius: '0px', waves: 2 });
}

test.describe('with a mouse', () => {
  test.use(PINNED['desktop-1366']);

  test('hovering fills a row from wave to wave', { tag: '@pinned' }, async ({ page, api }) => {
    const sid = await newWave(api, 'stressed');
    await page.goto(`/s/${sid}/w`);
    const rows = page.locator('.tide-row');
    await rows.nth(1).hover();
    await expectFilled(rows.nth(1));

    // The water reaches over the row above; the pointer there must still get that row.
    const above = (await rows.nth(0).boundingBox())!;
    await page.mouse.move(above.x + 100, above.y + above.height - 2);
    await expectFilled(rows.nth(0));
    await expect
      .poll(() =>
        rows
          .nth(1)
          .locator('.tide-fill')
          .evaluate((el) => el.getBoundingClientRect().height),
      )
      .toBe(0);
  });
});

// Regression: `.tap` shrinks what is pressed, which pulled the water away from the wave above.
test('a pressed row keeps its size, so the water still meets both waves', async ({ page, api }) => {
  const sid = await newWave(api, 'stressed');
  await page.goto(`/s/${sid}/w`);
  const row = page.locator('.tide-row').nth(1);
  await row.hover();
  const before = await row.boundingBox();
  await page.mouse.down();
  expect(await row.evaluate((el) => el.matches(':active'))).toBe(true);
  await expectFilled(row);
  expect(await row.boundingBox()).toEqual(before);
});

test('focusing a swell fills it the same way', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /There's a wave swelling/ }).click();
  const swell = page.getByRole('button', { name: 'Stressed or on edge' });
  await expect(swell).toBeVisible();
  await page.keyboard.press('Tab');
  await swell.focus();
  await expectFilled(swell);
});
