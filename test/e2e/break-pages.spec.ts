import { PINNED } from './support/devices';
import { expectFits, expectNoScroll } from './support/fits';
import { finishBreak, mainButton, newWave } from './support/wave';
import { expect, test } from './fixtures';

const SWELLS = ['bored', 'late-night', 'stressed', 'caught-off-guard'];

interface SwellDetail {
  swell: { intensity: boolean };
  breaks: { id: string; type: string }[];
}

test.describe('every break page, on the smallest phone', () => {
  test.use({ ...PINNED['small-320'], colorScheme: 'dark' });

  for (const swell of SWELLS) {
    test(`${swell}: every break page fits`, { tag: '@pinned' }, async ({ page, api }) => {
      const sid = await newWave(api, swell);
      const { breaks } = (await (await api.get(`/api/v1/swells/${swell}`)).json()) as SwellDetail;
      expect(breaks.length, swell).toBeGreaterThan(0);
      for (const b of breaks) {
        await page.goto(`/s/${sid}/b/${b.id}`);
        await expect(mainButton(page)).toBeVisible();
        await expectFits(page, `${swell} / ${b.id}`);
      }
    });
  }
});

// Regression: the second rating was missing after some breaks. Each break is finished through the
// real buttons, and the next one is reached through "I'm still riding", as a person would.
for (const swell of SWELLS) {
  test(`${swell}: every break ends on a visible re-rating`, async ({ page, api }) => {
    const detail = (await (await api.get(`/api/v1/swells/${swell}`)).json()) as SwellDetail;
    const sid = await newWave(api, swell);
    for (const b of detail.breaks) {
      await page.goto(`/s/${sid}/b/${b.id}`);
      await finishBreak(page);
      const chips = page.getByRole('radio', { name: '7', exact: true });
      if (detail.swell.intensity) {
        await expect(
          page.getByText('Rate it again (optional)'),
          `${swell} / ${b.id}`,
        ).toBeVisible();
        await expect(chips).toHaveCount(1);
        await expect(page.locator('label.tap', { hasText: '7' }).first()).toBeVisible();
      } else {
        await expect(chips).toHaveCount(0);
      }
      await page.getByRole('button', { name: "I'm still riding" }).click();
      await page.waitForURL(`**/s/${sid}/w`);
    }
  });
}

for (const name of ['desktop-1366', 'desktop-1920'] as const) {
  test.describe(`the break page on a laptop (${name})`, () => {
    test.use(PINNED[name]);

    test('fits before it starts', { tag: '@pinned' }, async ({ page, api }) => {
      const sid = await newWave(api, 'bored');
      await page.goto(`/s/${sid}/b/short-walk`);
      await expect(page.getByRole('button', { name: 'Head out' })).toBeVisible();
      await expect(page.getByText('Keep in mind')).toBeVisible();
      await expectNoScroll(page, `${name}: the break page, before it starts,`);
      // From sm up the start button and Remember why share one row.
      const start = await page
        .locator("crest-bottom-bar button:has-text('Head out')")
        .first()
        .boundingBox();
      const why = await page
        .locator("crest-bottom-bar button:has-text('Remember why')")
        .first()
        .boundingBox();
      expect(Math.abs(start!.y - why!.y)).toBeLessThanOrEqual(2);
    });
  });
}
