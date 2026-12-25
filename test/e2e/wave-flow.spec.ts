import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { finishBreak } from './support/wave';
import { newWave } from './support/wave';
import { expect, test } from './fixtures';

test('a swell that does not rate skips the rating', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /There's a wave swelling/ }).click();
  await page.getByRole('button', { name: 'Something caught you off guard' }).click();
  await expect(page.getByRole('heading', { name: 'Something caught you off guard' })).toBeVisible();
  await page.getByRole('link', { name: 'Splash cold water' }).click();
  await finishBreak(page);
  await expect(page.getByText('Rate it again')).toHaveCount(0);
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
});

test('principles are logged only when the sheet opens', async ({ page }) => {
  const posted: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/events')) posted.push(r.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: /There's a wave swelling/ }).click();
  await page.getByRole('button', { name: 'Stressed or on edge' }).click();
  await page.getByRole('button', { name: 'Skip rating' }).click();
  await expect(page.getByRole('button', { name: 'Remember why' })).toBeVisible();
  expect(posted, 'nothing is logged before the person acts').toEqual([]);

  const first = page.waitForResponse((r) => r.url().endsWith('/events'));
  await page.getByRole('button', { name: 'Remember why' }).click();
  expect((await first).ok()).toBe(true); // principle_viewed reached the API
  const dialog = page.locator('dialog[open]');
  const seen = await dialog.locator('p.font-serif').first().innerText();
  const second = page.waitForResponse((r) => r.url().endsWith('/events'));
  await dialog.getByRole('button', { name: 'Next' }).click();
  await second;
  await expect(dialog.locator('p.font-serif').first()).not.toHaveText(seen);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Remember why' }).click(); // reopening must not log again
  await expect(dialog).toBeVisible();
  expect(posted).toHaveLength(2);
});

test('back, then resubmit, is not a dead end', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /There's a wave swelling/ }).click();
  await page.getByRole('button', { name: 'Stressed or on edge' }).click();
  await page.getByRole('button', { name: 'Skip rating' }).click();
  await page.getByRole('link', { name: 'Take a short walk' }).click();
  await finishBreak(page);
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
  await page.goBack(); // the close page: its wave is over, so the app sends you home
  await expect(page.getByRole('button', { name: /There's a wave swelling/ })).toBeVisible();
  await expect(page.getByText('That step already happened')).toHaveCount(0);
});

test.describe('a step that already happened', () => {
  test.use({ strictErrors: false }); // the 409 is the point

  test('a double tap on close lands on ridden', async ({ page, api }) => {
    const sid = await newWave(api, 'bored');
    await page.goto(`/s/${sid}/close`);
    const button = page.getByRole('button', { name: 'I rode it out' });
    await expect(button).toBeVisible();
    // The wave is closed behind the page's back (another tab, a double tap): no dead end.
    await api.patch(`/api/v1/sessions/${sid}`, { data: { outcome: 'rode_it_out' } });
    await button.click();
    await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
  });
});

test('the flow header is a way home from every step', { tag: '@layout' }, async ({ page, api }) => {
  const home = page.getByRole('link', { name: 'crest, home' });
  const sid = await newWave(api);
  await page.goto(`/s/${sid}`);
  await page.getByRole('button', { name: 'Bored and restless' }).click();
  await page.getByRole('button', { name: 'Skip rating' }).click();

  // On the swell page: the brand is there, nothing overflows, and it goes home to the open wave.
  await expect(page.getByText('Pick one thing to try:')).toBeVisible();
  await expect(home).toBeVisible();
  await expectFits(page, 'header 1-swell');
  await home.click();
  await expect(page.getByText("You're riding a wave.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Still riding it' })).toBeVisible();

  // On a running break: still there, and the wave is still open when you come back.
  await page.goto(`/s/${sid}/w`);
  await page.getByRole('link', { name: 'Take a short walk' }).click();
  await page.getByRole('button', { name: 'Head out' }).click();
  await expect(page.getByText('Time left')).toBeVisible();
  await expect(home).toBeVisible();
  await expectFits(page, 'header 2-running');
  await home.click();
  await expect(page.getByText("You're riding a wave.")).toBeVisible();
  await page.getByRole('link', { name: 'Still riding it' }).click();
  await page.waitForURL('**/b/short-walk'); // the guards send it back to the running break
});

test.describe('"I can\'t decide" is a spin', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('it lights the rows on screen, then lands on one', async ({ page, api }) => {
    const sid = await newWave(api);
    await page.goto(`/s/${sid}`);
    await page.getByRole('button', { name: 'Bored and restless' }).click();
    await page.getByRole('button', { name: 'Skip rating' }).click();
    await expect(page.getByText('Pick one thing to try:')).toBeVisible();
    const titles = page.locator('a[crest-option-card] .tide-heading');
    await expect(titles.first()).toBeVisible();
    const names = await titles.allInnerTexts();
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(1);
    await page.getByRole('button', { name: "I can't decide" }).click();
    await expect(page.locator('a[crest-option-card][data-lit]')).toHaveCount(1);
    await page.waitForURL('**/b/**');
  });
});

test.describe('the rating', () => {
  for (const name of ['desktop-1366', 'small-320'] as const) {
    test.describe(name, () => {
      test.use(PINNED[name]);

      test(
        `Clear sits right and evenly between the chips and the buttons (${name})`,
        { tag: '@pinned' },
        async ({ page, api }) => {
          const sid = await newWave(api);
          await page.goto(`/s/${sid}`);
          await page.getByRole('button', { name: 'Bored and restless' }).click();
          await expect(
            page.getByRole('heading', { name: 'How strong is it right now?' }),
          ).toBeVisible();
          const clear = page.getByRole('button', { name: 'Clear rating' });
          await expect(clear).toBeHidden(); // no value yet: it holds its space but is not visible
          const place = () =>
            page.evaluate(() => {
              const r = document
                .querySelector('crest-clear-button button')!
                .getBoundingClientRect();
              return [r.x, r.y + scrollY, r.width, r.height];
            });
          // Where Clear sits once the web fonts are in and the layout has stopped moving. (Measured
          // before they load, its box is a pixel off from the one after: not what is under test.)
          const settled = async () => {
            let last = '';
            await expect
              .poll(async () => {
                const loaded = await page.evaluate(() => document.fonts.status === 'loaded');
                const now = JSON.stringify(await place());
                const same = now === last;
                last = now;
                return loaded && same;
              })
              .toBe(true);
            return JSON.parse(last) as number[];
          };
          await page.locator('label.tap', { hasText: '8' }).first().click();
          await expect(clear).toBeVisible();
          const shown = await settled();
          // Picking a number must not move Clear: hidden, it holds the same place it has shown.
          await clear.click();
          await expect(clear).toBeHidden();
          expect(await settled(), 'Clear moves when a number is picked').toEqual(shown);
          await page.locator('label.tap', { hasText: '8' }).first().click();
          await expect(clear).toBeVisible();
          // Measure with the page scrolled to its end, where the sticky bar sits at its own place.
          // The layout may take a frame or two to settle after the scroll, so ask until it holds.
          await expect
            .poll(
              async () => {
                await page.evaluate(() =>
                  window.scrollTo(0, document.documentElement.scrollHeight),
                );
                const r = await page.evaluate(() => {
                  const q = (s: string) => document.querySelector(s)!.getBoundingClientRect();
                  const grid = q('crest-intensity-chips .grid');
                  const scale = q("crest-intensity-chips [id$='-scale']");
                  const c = q('crest-clear-button button');
                  const bar = q('crest-bottom-bar');
                  return {
                    gridRight: grid.right,
                    clearRight: c.right,
                    above: c.top - scale.bottom,
                    below: bar.top - c.bottom,
                  };
                });
                return {
                  ...r, // so a failure shows the numbers
                  rightEdge: Math.abs(r.clearRight - r.gridRight) <= 2,
                  // Evenly spaced: the same air above and below.
                  evenAir: Math.abs(r.above - r.below) <= 4,
                };
              },
              { message: "Clear's place" },
            )
            .toMatchObject({ rightEdge: true, evenAir: true });
          await clear.click();
          await expect(clear).toBeHidden();
        },
      );
    });
  }
});
