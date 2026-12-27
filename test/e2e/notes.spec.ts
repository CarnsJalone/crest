/** Returning Notes: written after a wave, back when its swell is picked again, kept under Support. */
import type { APIRequestContext, Page } from '@playwright/test';
import { expectFits } from './support/fits';
import { capsizeOn, finishBreak, newWave } from './support/wave';
import { expect, test } from './fixtures';

const FIRST = 'Water the plants before anything else.';
const BETTER = 'Water the plants, then stretch.';

const field = (page: Page) => page.getByLabel('What might help next time?');
const panel = (page: Page) => page.locator('crest-returning-notes');

async function rideOut(api: APIRequestContext, id: string): Promise<void> {
  const done = await api.patch(`/api/v1/sessions/${id}`, { data: { outcome: 'rode_it_out' } });
  expect(done.ok()).toBe(true);
}

const notes = async (api: APIRequestContext) =>
  (
    (await (await api.get('/api/v1/notes')).json()) as {
      notes: { text: string; swell_id: string | null }[];
    }
  ).notes;

/** The breaks page of a fresh wave on the "bored" swell. */
async function breaksAgain(page: Page, api: APIRequestContext): Promise<void> {
  await page.goto(`/s/${await newWave(api, 'bored')}/w`);
  await expect(page.getByText('Pick one thing to try:')).toBeVisible();
}

test(
  'a note comes back with its swell, and can be hidden, edited and deleted',
  { tag: '@layout' },
  async ({ page, api }) => {
    const first = await newWave(api, 'bored');
    await rideOut(api, first);
    await page.goto(`/s/${first}/ridden`);
    await expect(page.getByText('It comes back with this swell.')).toBeVisible();
    await field(page).fill(FIRST);
    await expectFits(page, 'ridden page with a note');
    await page.getByRole('link', { name: 'Back home' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect((await notes(api)).map((n) => n.text)).toEqual([FIRST]);

    await breaksAgain(page, api);
    await expect(panel(page).getByRole('heading', { name: 'From last time' })).toBeVisible();
    await expect(panel(page)).toContainText(FIRST);
    await expect(panel(page)).toContainText('after riding it out');
    await expectFits(page, 'break list with notes');
    const [above, list] = await Promise.all([
      panel(page).boundingBox(),
      page.locator('.tide-list').boundingBox(),
    ]);
    expect(above!.y + above!.height).toBeLessThanOrEqual(list!.y);

    await panel(page)
      .getByRole('button', { name: `Hide: ${FIRST}` })
      .click();
    await expect(panel(page)).toHaveCount(0);
    await expect(
      page.getByText('Hidden. You can bring it back on your notes page.'),
    ).toBeAttached();

    await page.goto('/support/notes');
    await expect(page.getByRole('heading', { name: 'Returning Notes', level: 1 })).toBeVisible();
    await expect(page.getByText('hidden from waves')).toBeVisible();
    await expectFits(page, 'Returning Notes');
    await page.getByRole('button', { name: `Edit: ${FIRST}` }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit note' });
    const show = sheet.getByRole('switch', { name: 'Show with this swell' });
    await expect(show).not.toBeChecked();
    await show.click();
    await sheet.getByLabel('Your note').fill(BETTER);
    await expectFits(page, 'Edit note');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('hidden from waves')).toHaveCount(0);

    await breaksAgain(page, api);
    await expect(panel(page)).toContainText(BETTER);
    await panel(page).getByRole('link', { name: 'All notes' }).click();

    await page.getByRole('button', { name: `Edit: ${BETTER}` }).click();
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Nothing here yet.')).toBeVisible();
  },
);

/** Ride a wave out through its close page, so browser Back stays inside the app. */
async function rideInApp(page: Page, api: APIRequestContext): Promise<string> {
  const sid = await newWave(api, 'bored');
  await page.goto(`/s/${sid}/close`);
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await page.waitForURL('**/ridden');
  return sid;
}

test('browser Back keeps the note, and it is there on the next visit', async ({ page, api }) => {
  const sid = await rideInApp(page, api);
  await field(page).fill(FIRST);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/); // the close page of a finished wave goes home
  expect((await notes(api)).map((n) => n.text)).toEqual([FIRST]);
  await page.goto(`/s/${sid}/ridden`);
  await expect(field(page)).toHaveValue(FIRST);
});

test('history between two waves shows each its own note', async ({ page, api }) => {
  const made: string[] = [];
  for (const text of [FIRST, BETTER]) {
    const sid = await newWave(api, 'bored');
    await rideOut(api, sid);
    await api.put(`/api/v1/sessions/${sid}/note`, { data: { text } });
    made.push(sid);
  }
  await page.goto(`/s/${made[0]}/ridden`);
  await expect(field(page)).toHaveValue(FIRST);
  // Move within the app, so the page is reused rather than loaded again.
  await page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/s/${made[1]}/ridden`);
  await expect(field(page)).toHaveValue(BETTER);
  await page.goBack();
  await expect(field(page)).toHaveValue(FIRST);
  await page.getByRole('link', { name: 'Back home' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await notes(api)).map((n) => n.text)).toEqual([BETTER, FIRST]);
});

test('a note left after a slip comes back too', async ({ page, api }) => {
  await page.goto(`/slip?sid=${await newWave(api, 'bored')}`);
  await expect(page.getByText('It comes back with this swell.')).toBeVisible();
  await field(page).fill(FIRST);
  await page.getByRole('button', { name: 'Log it and move on' }).click();
  await expect(page).toHaveURL(/\/slip\/logged$/);

  await breaksAgain(page, api);
  await expect(panel(page)).toContainText(FIRST);
  await expect(panel(page)).toContainText('after a slip');
});

test('a capsize wave with no swell asks for one next to the note', async ({ page, api }) => {
  const sid = await capsizeOn(api, 'short-walk');
  await page.goto(`/s/${sid}/b/short-walk`);
  await finishBreak(page);
  await page.getByRole('button', { name: 'I rode it out' }).click();
  await page.waitForURL('**/ridden');
  await expect(page.getByText('it is kept on your notes page only.')).toBeVisible();
  await page
    .getByLabel('Which swell was it? (optional)')
    .selectOption({ label: 'Bored and restless' });
  await field(page).fill(FIRST);
  await expectFits(page, 'ridden page asking for the swell');
  await page.getByRole('link', { name: 'Back home' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await notes(api)).toMatchObject([{ text: FIRST, swell_id: 'bored' }]);
});

test.describe('when the save fails', () => {
  test.use({ strictErrors: false }); // the refused write is logged by the browser

  test('Back stays once with the text, then lets them leave', async ({ page, api }) => {
    await page.route('**/api/v1/sessions/*/note', (route) =>
      route.request().method() === 'PUT' ? route.abort() : route.continue(),
    );
    const sid = await rideInApp(page, api);
    await field(page).fill(FIRST);
    await page.goBack();
    await expect(page.getByRole('alert')).toContainText("Couldn't save your note");
    await expect(page).toHaveURL(new RegExp(`/s/${sid}/ridden$`));
    await expect(field(page)).toHaveValue(FIRST);
    await page.getByRole('link', { name: 'Back home' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await notes(api)).toEqual([]);
  });
});
