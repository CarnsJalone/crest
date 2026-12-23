import { expectFits } from './support/fits';
import type { Page } from '@playwright/test';
import { newWave } from './support/wave';
import { expect, test } from './fixtures';

async function onBored(api: Parameters<typeof newWave>[0], page: Page) {
  const sid = await newWave(api);
  await page.goto(`/s/${sid}`);
  await page.getByRole('button', { name: 'Bored and restless' }).click();
  await page.getByRole('button', { name: 'Skip rating' }).click();
  return sid;
}

test('a timed break counts down and asks how it went', async ({ page, api }) => {
  const sid = await newWave(api, 'bored');
  await page.goto(`/s/${sid}/b/short-walk`);
  await expect(page.getByText('About 3 minutes')).toBeVisible();
  await expectFits(page, 'timed 1-before');
  await page.getByRole('button', { name: 'Head out' }).click();
  await expect(page.getByText('Time left')).toBeVisible();
  await expect(page.getByText(/^[0-3]:\d\d$/)).toBeVisible();
  await expectFits(page, 'timed 2-counting');

  await page.reload(); // the countdown is picked up again, not restarted
  await expect(page.getByText('Time left')).toBeVisible();

  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
});

test('the break flow locks, extends and carries on', async ({ page, api }) => {
  await onBored(api, page);
  await page.getByRole('link', { name: 'Take a short walk' }).click();
  await expect(page.getByRole('link', { name: 'Try another' })).toBeVisible();
  await page.getByRole('button', { name: 'Head out' }).click();

  // Started: locked in, with a countdown and more time on offer.
  await expect(page.getByText('Time left')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try another' })).toHaveCount(0);
  await expectFits(page, 'flow running');
  const waveUrl = page.url().split('/b/')[0]!;
  await page.goto(`${waveUrl}/w`); // any other step of this wave sends you back to the break
  await page.waitForURL('**/b/short-walk');

  const extended = page.waitForResponse((r) => r.url().endsWith('/breaks/active/extend'));
  await page.getByRole('button', { name: 'Add 1 minute' }).click();
  const ext = await extended;
  expect(ext.ok()).toBe(true);
  expect(((await ext.json()) as { extended_minutes: number }).extended_minutes).toBe(1);

  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
  await page.locator('label.tap', { hasText: '4' }).first().click();
  await expectFits(page, 'flow close-three-endings');
  await expect(page.getByRole('button', { name: 'I rode it out' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'I slipped' })).toBeVisible();
  await page.getByRole('button', { name: "I'm still riding" }).click();

  // Same wave, same swell: straight back to its breaks, with the one just tried marked.
  await expect(page.getByText('Still riding. Pick one more thing to try:')).toBeVisible();
  expect(page.url().split('/s/')[1]!.split('/')[0]).toBe(waveUrl.split('/s/')[1]);
  const walk = page.getByRole('link', { name: 'Take a short walk' });
  await expect(walk).toContainText('Tried this wave');
  await expectFits(page, 'flow still-riding-breaks');

  // A second break on the same wave, then the wave ends.
  await walk.click();
  await page.getByRole('button', { name: 'Head out' }).click();
  await expect(page.getByText('Time left')).toBeVisible();
  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
  await page.locator('label.tap', { hasText: '2' }).first().click();
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await page.waitForURL('**/ridden');

  const sid = waveUrl.split('/s/')[1]!;
  const done = (await (await api.get(`/api/v1/sessions/${sid}`)).json()) as {
    outcome: string;
    intensity_end: number;
    swell_id: string;
    break_runs: { position: number; intensity_after: number; swell_id: string }[];
  };
  expect(done.outcome).toBe('rode_it_out');
  expect(done.intensity_end).toBe(2);
  expect(done.break_runs.map((r) => r.position)).toEqual([1, 2]);
  expect(done.break_runs.map((r) => r.intensity_after)).toEqual([4, 2]);
  expect(new Set(done.break_runs.map((r) => r.swell_id))).toEqual(new Set([done.swell_id]));
});

test('when the timer runs out the page says so, and Done stays', async ({ page, api }) => {
  await page.clock.install(); // a fake browser clock we can wind forward
  await onBored(api, page);
  await page.getByRole('link', { name: 'Take a short walk' }).click();
  await page.getByRole('button', { name: 'Head out' }).click();
  await expect(page.getByText('Time left')).toBeVisible();

  const seen = page.waitForResponse((r) => r.url().endsWith('/seen'));
  await page.clock.fastForward('05:00'); // past the 3 minutes
  await expect(page.getByText("Time's up")).toBeVisible();
  expect((await seen).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Add 3 minutes' })).toBeVisible();
  await expectFits(page, 'flow times-up');
  await page.getByRole('button', { name: "I'm back" }).click();
  await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
});

test('a wave left open asks how it went, wherever you are', async ({ page, api }) => {
  await newWave(api, 'bored');
  await page.clock.install(); // time is ours: the check-back is due in 20 minutes
  const asked = page.waitForResponse((r) => r.url().endsWith('/pending'));
  await page.goto('/reports');
  await page.clock.runFor(2000); // the prompt mounts itself shortly after the first paint
  await asked;
  await expect(page.getByRole('region', { name: "How's the water?" })).toHaveCount(0);

  await page.clock.fastForward(21 * 60 * 1000);
  const card = page.getByRole('region', { name: "How's the water?" });
  await expect(card).toBeVisible();
  await expectFits(page, 'check-back card');

  await card.getByRole('button', { name: 'I rode it out' }).click();
  await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
});
