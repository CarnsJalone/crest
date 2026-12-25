import type { Page } from '@playwright/test';
import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { expect, test } from './fixtures';

const RAIL = 72; // px, the collapsed rail

const width = async (page: Page) =>
  (await page.locator('crest-sidebar nav').first().boundingBox())!.width;

// The rail opens by a CSS transition: these tests are about motion, so it is on.
for (const name of ['desktop-1366', 'desktop-1920'] as const) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the desktop rail (${name}, ${scheme})`, () => {
      test.use({ ...PINNED[name], colorScheme: scheme, reducedMotion: 'no-preference' });

      test(
        'is collapsed, widens over the page on hover and focus, and keeps one centre axis',
        { tag: '@pinned' },
        async ({ page }) => {
          await page.goto('/');
          await expect(
            page.getByRole('button', { name: /Waters are calm right now/ }),
          ).toBeVisible();
          await expect(page.locator('crest-header')).toBeHidden(); // the rail carries profile and theme
          await expectFits(page, 'rail collapsed');

          const rail = (await page.locator('crest-sidebar nav').first().boundingBox())!;
          expect(rail.x).toBe(0);
          expect(Math.abs(rail.width - RAIL)).toBeLessThanOrEqual(1);
          const h1 = (await page.locator('main h1').first().boundingBox())!;

          // Hovering widens the rail over the page; nothing moves.
          await page.mouse.move(20, 300);
          await expect.poll(() => width(page)).toBeGreaterThanOrEqual(200);
          expect(
            (await page.locator('main h1').first().boundingBox())!.x,
            'the page must not shift when the rail opens',
          ).toBe(h1.x);
          await page.mouse.move(900, 300);
          await expect
            .poll(async () => Math.abs((await width(page)) - RAIL))
            .toBeLessThanOrEqual(1);

          // Keyboard focus opens it too.
          await page.keyboard.press('Tab'); // skip link
          await page.keyboard.press('Tab'); // first rail link: the profile
          await expect.poll(() => width(page)).toBeGreaterThanOrEqual(200);
          await page.evaluate(() => (document.activeElement as HTMLElement).blur()); // leave the rail
          await page.mouse.move(900, 300);
          await expect
            .poll(async () => Math.abs((await width(page)) - RAIL))
            .toBeLessThanOrEqual(1);

          // One centre axis: content and footer share the middle of the area right of the rail.
          const vw = await page.evaluate(() => window.innerWidth);
          const axis = RAIL + (vw - RAIL) / 2;
          for (const selector of ['main h1', 'crest-safety-footer']) {
            const b = (await page.locator(selector).first().boundingBox())!;
            expect(Math.abs(b.x + b.width / 2 - axis), selector).toBeLessThanOrEqual(2);
          }
        },
      );
    });
  }
}

test.describe('an iPad on its side', () => {
  test.use(PINNED['ipad-landscape']);

  test(
    'keeps the icon rail, and icon taps still navigate',
    { tag: '@pinned' },
    async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
      await expectFits(page, 'ipad landscape home');
      expect(Math.abs((await width(page)) - RAIL)).toBeLessThanOrEqual(1);
      await page.getByRole('link', { name: 'Reports' }).click();
      await expect(page.getByRole('heading', { name: 'Your waves' })).toBeVisible();
    },
  );
});
