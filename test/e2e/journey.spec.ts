/** The whole journey: home -> wave -> swell -> rate -> break -> close -> ridden -> slip. */
import { expectFits } from './support/fits';
import { pinGreeting, snap } from './support/snap';
import { capsizeOn, finishBreak, mainButton } from './support/wave';
import { expect, test } from './fixtures';

test('the journey, from a craving to a slip', { tag: '@matrix' }, async ({ page }) => {
  await pinGreeting(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
  await expectFits(page, '1-home');
  await snap(page, '1-home');

  await page.getByRole('button', { name: /There's a wave swelling/ }).click();
  await expect(page.getByRole('heading', { name: "What's stirring it up?" })).toBeVisible();
  await expectFits(page, '2-swells');
  await snap(page, '2-swells');
  await page.getByRole('button', { name: 'Bored and restless' }).click();

  await expect(page.getByRole('heading', { name: 'How strong is it right now?' })).toBeVisible();
  await page.locator('label.tap', { hasText: '7' }).first().click();
  await expectFits(page, '3-rate');
  await snap(page, '3-rate');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Bored and restless' })).toBeVisible();
  await expectFits(page, '4-swell');
  await snap(page, '4-swell');
  await page.getByRole('button', { name: "I can't decide" }).click();
  await page.waitForURL('**/b/**');

  await expect(mainButton(page)).toBeVisible();
  await expectFits(page, '5-break');
  await snap(page, '5-break');
  await page.getByRole('button', { name: 'Remember why' }).click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet).toBeVisible();
  await expectFits(page, '5b-sheet');
  await snap(page, '5b-sheet');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await finishBreak(page);

  await expect(page.getByRole('heading', { name: "How's the wave now?" })).toBeVisible();
  await page.locator('label.tap', { hasText: '3' }).first().click();
  await expectFits(page, '6-close');
  await snap(page, '6-close');
  await page.getByRole('button', { name: 'I rode it out' }).click();

  await expect(page.getByRole('heading', { name: 'You rode it out.' })).toBeVisible();
  await expect(page.getByText('from 7 to 3')).toBeVisible();
  await expectFits(page, '7-ridden');
  await snap(page, '7-ridden');

  await page.getByRole('link', { name: 'Back home' }).click();
  await page.getByRole('link', { name: 'I slipped' }).click();
  await expect(page.getByRole('heading', { name: 'Thank you for being honest.' })).toBeVisible();
  await page.getByText("Late and can't switch off").click();
  await expectFits(page, '8-slip');
  await snap(page, '8-slip');
  await page.getByRole('button', { name: 'Log it and move on' }).click();
  await expect(page.getByRole('heading', { name: 'Logged.' })).toBeVisible();
  await expectFits(page, '9-slip-logged');
  await snap(page, '9-slip-logged');
});

test(
  'the capsize path, from one tap to the same wave again',
  { tag: '@matrix' },
  async ({ page, api }) => {
    await pinGreeting(page);
    // The pick is random: land on a known break, so the screenshots are stable.
    const sid = await capsizeOn(api, 'cold-water');
    await page.goto(`/s/${sid}/b/cold-water`);
    await expect(page.getByText('We picked this one for you.')).toBeVisible();
    await expectFits(page, 'c1-break');
    await snap(page, 'c1-break', [page.getByRole('region', { name: 'Break timer' })]);

    await finishBreak(page);
    await page.locator('label.tap', { hasText: '9' }).first().click();
    await expectFits(page, 'c2-close');
    await snap(page, 'c2-close');
    await page.getByRole('button', { name: "I'm still riding" }).click();

    await expect(page.getByRole('heading', { name: "Still riding. That's okay." })).toBeVisible();
    await expectFits(page, 'c3-still');
    await snap(page, 'c3-still');
  },
);
