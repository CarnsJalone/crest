/** "I'm about to capsize": one tap to a running break, the questions afterwards. */
import type { APIRequestContext, Page } from '@playwright/test';
import { expectFits } from './support/fits';
import { capsizeOn, finishBreak, newWave } from './support/wave';
import { expect, test } from './fixtures';

interface Wave {
  intensity_start: number | null;
  intensity_end: number | null;
  swell_id: string | null;
  outcome: string | null;
  break_runs: { result: string | null; pick: string }[];
}

const PICKED = 'We picked this one for you.';
const QUESTIONS = "How's the wave now?";
const capsize = (page: Page) => page.getByRole('button', { name: /I'm about to capsize/ });
const sidOf = (page: Page) => new URL(page.url()).pathname.split('/')[2]!;
const wave = async (api: APIRequestContext, id: string) =>
  (await (await api.get(`/api/v1/sessions/${id}`)).json()) as Wave;
const ratings = (page: Page, legend: string) => page.getByRole('group', { name: legend });

async function tapCapsize(page: Page): Promise<string> {
  await page.goto('/');
  await capsize(page).click();
  await page.waitForURL('**/s/*/b/*');
  await expect(page.getByText(PICKED)).toBeVisible();
  return sidOf(page);
}

test('one tap starts a break; before and after are asked afterwards', async ({ page, api }) => {
  const sid = await tapCapsize(page); // no question between the tap and the running break
  const url = page.url();
  await page.reload();
  await expect(page.getByText(PICKED)).toBeVisible();
  expect(page.url()).toBe(url);

  await finishBreak(page);
  await page.waitForURL('**/after');
  await ratings(page, 'How strong was it when you tapped?').getByText('9', { exact: true }).click();
  await ratings(page, 'How strong is it now?').getByText('5', { exact: true }).click();
  await page
    .getByLabel('What stirred it up? (optional)')
    .selectOption({ label: 'Stressed or on edge' });
  await page.getByRole('button', { name: 'I rode it out' }).click();

  await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
  await expect(page.getByText('from 9 to 5')).toBeVisible();
  const done = await wave(api, sid);
  expect([done.intensity_start, done.intensity_end, done.swell_id]).toEqual([9, 5, 'stressed']);
});

test('every question can be cleared or skipped', async ({ page, api }) => {
  const sid = await tapCapsize(page);
  await finishBreak(page);
  await ratings(page, 'How strong is it now?').getByText('4', { exact: true }).click();
  await page.getByRole('button', { name: 'Clear: How strong is it now?' }).click();
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await page.waitForURL('**/ridden');
  const done = await wave(api, sid);
  expect([done.intensity_start, done.intensity_end, done.swell_id]).toEqual([null, null, null]);
});

test('"Try a different one" swaps the break, and Back does not walk through it', async ({
  page,
}) => {
  await tapCapsize(page);
  const first = page.url();
  await page.getByRole('button', { name: 'Try a different one' }).click();
  await expect(page).not.toHaveURL(first);
  await expect(page.getByText(PICKED)).toBeVisible();
  await expect(page.locator('main h1')).toBeFocused();
  await page.goBack();
  // The step before the capsize: Home, which now shows the open wave.
  await expect(page.getByRole('link', { name: 'Still riding it' })).toBeVisible();
});

test('still riding: another random break, or choose with no swell yet', async ({ page, api }) => {
  const sid = await tapCapsize(page);
  await finishBreak(page);
  await page.getByRole('button', { name: "I'm still riding" }).click();
  await expect(page.getByRole('heading', { name: "Still riding. That's okay." })).toBeVisible();
  await page.getByRole('button', { name: 'Another random break' }).click();
  await page.waitForURL('**/b/*');
  expect(sidOf(page)).toBe(sid);

  await finishBreak(page);
  await page.getByRole('button', { name: "I'm still riding" }).click();
  await page.getByRole('link', { name: 'Let me choose' }).click();
  await page.getByRole('button', { name: 'Bored and restless' }).click();
  await page.waitForURL(`**/s/${sid}/w`); // the wave has breaks already: no opening rating
  expect((await wave(api, sid)).break_runs).toHaveLength(2);
});

test('with a wave open, capsize adds a break to that wave', async ({ page, api }) => {
  const sid = await newWave(api, 'bored');
  expect(await tapCapsize(page)).toBe(sid);
});

test('"I slipped" from the running break', async ({ page, api }) => {
  const sid = await tapCapsize(page);
  await page.getByRole('link', { name: 'I slipped' }).click();
  await page.getByRole('button', { name: 'Log it and move on' }).click();
  await expect(page.getByRole('heading', { name: 'Logged.' })).toBeVisible();
  expect((await wave(api, sid)).outcome).toBe('slipped');
});

test('"I slipped" from the questions keeps the answers', async ({ page, api }) => {
  const sid = await tapCapsize(page);
  await finishBreak(page);
  await ratings(page, 'How strong is it now?').getByText('7', { exact: true }).click();
  await page.getByRole('button', { name: 'I slipped' }).click();
  await page.getByRole('button', { name: 'Log it and move on' }).click();
  await expect(page.getByRole('heading', { name: 'Logged.' })).toBeVisible();
  const done = await wave(api, sid);
  expect([done.outcome, done.intensity_end]).toEqual(['slipped', 7]);
});

test("a notification's close link lands on the capsize questions", async ({ page, api }) => {
  const sid = await capsizeOn(api, 'cold-water');
  await api.post(`/api/v1/sessions/${sid}/breaks/active/finish`, { data: { result: 'done' } });
  await page.goto(`/s/${sid}/close`);
  await page.waitForURL('**/after');
  await expect(page.getByRole('heading', { name: QUESTIONS })).toBeVisible();
});

test('the capsize pages fit', { tag: '@layout' }, async ({ page, api }) => {
  await page.goto('/');
  await expectFits(page, 'home');
  const sid = await capsizeOn(api, 'cold-water');
  await page.goto(`/s/${sid}/b/cold-water`);
  await expect(page.getByText(PICKED)).toBeVisible();
  await expectFits(page, 'capsize break');
  await finishBreak(page);
  await ratings(page, 'How strong is it now?').getByText('4', { exact: true }).click();
  await expectFits(page, 'capsize questions');
  await page.getByRole('button', { name: "I'm still riding" }).click();
  await expect(page.getByRole('heading', { name: "Still riding. That's okay." })).toBeVisible();
  await expectFits(page, 'still riding');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Still riding it' })).toBeVisible();
  await expectFits(page, 'home with an open wave');
});

test.describe('a capsize game', () => {
  test.use({ own: { kind: 'games' } });

  test(
    'keeps its stage with the extra label and button',
    { tag: '@layout' },
    async ({ page, api }) => {
      const sid = await capsizeOn(api, 'play-current');
      await page.goto(`/s/${sid}/b/play-current`);
      await expect(page.getByRole('button', { name: 'Try a different one' })).toBeVisible();
      const stage = (await page.locator('crest-game-stage').boundingBox())!;
      expect(stage.height).toBeGreaterThanOrEqual(279);
      await expectFits(page, 'capsize game');
    },
  );
});

test(
  'large text grows the sea buttons without clipping them',
  { tag: '@layout' },
  async ({ page }) => {
    await page.goto('/');
    await expect(capsize(page)).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const clipped = await page.locator('button[crest-sea-button]').evaluateAll(
      (buttons) =>
        buttons.filter((b) => {
          const text = b.querySelector('span')!;
          const box = b.getBoundingClientRect();
          return (
            text.getBoundingClientRect().bottom > box.bottom + 1 || text.scrollWidth > b.clientWidth
          );
        }).length,
    );
    expect(clipped).toBe(0);
  },
);
