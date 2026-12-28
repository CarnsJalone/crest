import type { APIRequestContext, Page } from '@playwright/test';
import { expectFits } from './support/fits';
import { snap } from './support/snap';
import { finishBreak, newWave, seedJournal } from './support/wave';
import { expect, test } from './fixtures';

/** Waves where one break was rated often enough to be ranked. */
async function seedRatedBreak(api: APIRequestContext, breakId: string): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const id = await newWave(api, 'bored');
    await api.patch(`/api/v1/sessions/${id}`, { data: { intensity_start: 8 } });
    const started = await api.post(`/api/v1/sessions/${id}/breaks/${breakId}/start`);
    expect(started.ok()).toBe(true);
    await api.post(`/api/v1/sessions/${id}/breaks/active/finish`, { data: { result: 'done' } });
    const done = await api.patch(`/api/v1/sessions/${id}`, {
      data: { outcome: 'rode_it_out', intensity_end: 4 },
    });
    expect(done.ok()).toBe(true);
  }
}

/** The names of the breaks a swell offers, in order. */
async function offered(api: APIRequestContext): Promise<{ id: string; name: string }[]> {
  const res = await api.get('/api/v1/swells/bored');
  return ((await res.json()) as { breaks: { id: string; name: string }[] }).breaks;
}

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Reports' }).getByRole('link', { name });

test(
  'reports: the four tabs, the weekday grid and history',
  { tag: ['@layout', '@matrix'] },
  async ({ page, api }) => {
    await seedJournal(api);

    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Your waves' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Day by day' })).toBeVisible();
    await expect(page.getByText('waves ridden', { exact: false }).first()).toBeVisible();
    expect(page.url()).toMatch(/\/reports\/overview$/);
    await expectFits(page, '1-overview');

    await tab(page, 'What helps').click();
    await expect(page.getByRole('heading', { name: 'Still learning what helps' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Returning Notes' })).toBeVisible();
    await expectFits(page, '2-helps');

    await tab(page, 'Patterns').click();
    const grid = page.getByRole('button', { name: /By weekday and hour/ });
    await expect(grid).toHaveAttribute('aria-expanded', 'false');
    await grid.click();
    await expectFits(page, '3-patterns');
    await page.locator('crest-heat-grid button').filter({ hasText: /\d/ }).first().click();
    await expect(page.locator('crest-heat-grid p[aria-live]')).toContainText('wave');

    await tab(page, 'History').click();
    const rows = page.locator('crest-history-page li');
    await expect(rows.first()).toBeVisible();
    await page.getByRole('button', { name: 'Check-ins' }).click();
    await expect(rows).toHaveCount(1);
    await expectFits(page, '4-history');
    await snap(page, '4-history', [page.locator('crest-history-page ul')]); // dates move every day
  },
);

test('a day is picked by tap and by keyboard', { tag: '@layout' }, async ({ page, api }) => {
  await seedJournal(api);
  // Two weeks of days, so there is somewhere to move to (a new account has only today).
  const days = Array.from({ length: 14 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10),
    cravings: i % 3,
    ridden: i % 3,
    slipped: i === 3 ? 1 : 0,
  }));
  await page.route('**/api/v1/reports/days', (r) => r.fulfill({ json: { days } }));
  await page.clock.setFixedTime(new Date('2026-11-15T12:00:00Z')); // no years in the words
  await page.goto('/reports/overview');

  const said = page.locator('crest-day-map p[aria-live]');
  await expect(said).toHaveText('Tap a day for details.');
  await page.locator('[data-date="2026-11-05"]').click();
  await expect(said).toHaveText('Nov 5: 1 slip.');
  await page.keyboard.press('ArrowRight');
  await expect(said).toContainText('Nov 12:');
  await page.keyboard.press('ArrowDown');
  await expect(said).toContainText('Nov 13:');
  await page.keyboard.press('Home');
  await expect(said).toContainText('Nov 6:');
  await expect(page.locator('[data-date="2026-11-06"]')).toBeFocused();
});

test('an old link to the crest tab lands on the overview, and the nav goes home', async ({
  page,
}) => {
  await page.goto('/reports/crest?range=30d');
  await expect(page).toHaveURL(/\/reports\/overview/);
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await page.getByRole('link', { name: 'Home' }).last().click();
  await expect(page.getByRole('button', { name: /Waters are calm right now/ })).toBeVisible();
});

test(
  'the break that eases most can be suggested first',
  { tag: '@layout' },
  async ({ page, api }) => {
    const breaks = await offered(api);
    const chosen = breaks.at(-1)!; // not already first
    await seedRatedBreak(api, chosen.id);

    await page.goto('/reports/helps');
    await expect(
      page.getByRole('heading', { name: 'One break eases your waves most' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Suggest it first' }).click();
    await expect(page.getByText('It goes first when a swell offers it.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
    await expectFits(page, 'helps-suggested');
    expect((await offered(api))[0]!.id).toBe(chosen.id);

    const wave = await newWave(api, 'bored');
    await page.goto(`/s/${wave}/w`);
    await expect(page.getByText(chosen.name).first()).toBeVisible();
    const names = await page.locator('main').innerText();
    for (const other of breaks.slice(0, -1)) {
      const at = names.indexOf(other.name);
      if (at >= 0) expect(names.indexOf(chosen.name)).toBeLessThan(at);
    }
  },
);

test(
  'a check-in is planned, comes due, starts the break and ends at the questions',
  { tag: '@layout' },
  async ({ page, api }) => {
    // Enough waves in one part of the day for Patterns to offer a plan.
    await seedRatedBreak(api, 'short-walk');
    for (let i = 0; i < 3; i++) await api.post('/api/v1/slips', { data: { swell_id: 'bored' } });

    await page.goto('/reports/patterns');
    await page.getByRole('button', { name: /^Plan for (today|tonight|tomorrow)$/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('radio').first()).toBeChecked();
    await expectFits(page, 'plan-sheet');
    await sheet.getByRole('button', { name: /^Check on me at/ }).click();
    await expect(
      page
        .locator('crest-times-card')
        .getByText(/^\s*Planned for/)
        .first(),
    ).toBeVisible();
    // The button that opened the sheet is gone: focus goes to what replaced it.
    const change = page.getByRole('button', { name: 'Change' });
    await expect(change).toBeFocused();
    await change.click();
    await sheet.getByRole('button', { name: 'Cancel this plan' }).click();
    const planButton = page.getByRole('button', { name: /^Plan for (today|tonight|tomorrow)$/ });
    await expect(planButton).toBeFocused();
    await planButton.click();
    await sheet.getByRole('button', { name: /^Check on me at/ }).click();
    await expect(change).toBeFocused();

    const plan = (await (await api.get('/api/v1/plans/next')).json()) as { due_at: string };
    await page.clock.setFixedTime(Date.parse(plan.due_at) + 60_000); // its time has come
    await page.goto('/');
    const card = page.getByRole('region', { name: "How's the water?" });
    await expect(card).toContainText(/You wanted .+ ready for (today|tonight)\./);

    // Home's last action can be scrolled clear of the card.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const calm = page.getByRole('button', { name: /Waters are calm right now/ });
    const [button, box] = [(await calm.boundingBox())!, (await card.boundingBox())!];
    const apart =
      button.y + button.height <= box.y ||
      button.x + button.width <= box.x ||
      button.x >= box.x + box.width;
    expect(apart, 'the card covers the last action').toBe(true);

    await card.getByRole('button', { name: 'Start it now' }).click();
    await expect(page).toHaveURL(/\/b\/short-walk$/);
    await expect(page.getByText('We picked this one for you')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try a different one' })).toHaveCount(0);
    await finishBreak(page);
    await expect(page).toHaveURL(/\/after$/);
    await page.getByRole('button', { name: 'I rode it out' }).click();
    await expect(page).toHaveURL(/\/ridden$/);
  },
);

test('a year of days scrolls inside its card', { tag: '@layout' }, async ({ page, api }) => {
  await seedJournal(api);
  const days = Array.from({ length: 371 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
    cravings: 1,
    ridden: 1,
    slipped: 0,
  }));
  await page.route('**/api/v1/reports/days', (r) => r.fulfill({ json: { days } }));
  await page.goto('/reports/overview');
  // It opens scrolled to the newest week.
  await expect(page.locator('[data-date="2027-01-10"]')).toBeAttached();
  await expect
    .poll(() =>
      page.locator('crest-day-map .overflow-x-auto').evaluate((el) => {
        return el.scrollLeft > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      }),
    )
    .toBe(true);

  // No card grows past the column the title sits in.
  const column = (await page.locator('crest-reports-page').boundingBox())!;
  for (const card of ['crest-total-card', 'crest-days-card']) {
    const box = (await page.locator(card).boundingBox())!;
    expect(box.x + box.width, card).toBeLessThanOrEqual(column.x + column.width + 1);
  }
  await expectFits(page, 'a-year');
});

/** A long journal ending on Sunday, December 20, 2026, one ridden wave a day. */
async function longJournal(page: Page): Promise<void> {
  const days = Array.from({ length: 203 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10),
    cravings: 1,
    ridden: 1,
    slipped: 0,
  }));
  await page.route('**/api/v1/reports/days', (r) => r.fulfill({ json: { days } }));
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
}

test(
  'the day map shows whole weeks and whole month names',
  { tag: '@layout' },
  async ({ page, api }) => {
    await seedJournal(api);
    await longJournal(page);
    await page.goto('/reports/overview');
    await expect(page.locator('[data-date="2026-12-20"]')).toBeAttached();
    await expect
      .poll(() => page.locator('crest-day-map .weeks').evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);

    // Nothing is cut by the left edge, beside the weekday names.
    const cut = await page.locator('crest-day-map .weeks').evaluate((el) => {
      const edge = el.getBoundingClientRect().left;
      const shown = [...el.querySelectorAll<HTMLElement>('[data-date], [aria-hidden] > span')];
      return shown
        .filter((e) => getComputedStyle(e).visibility !== 'hidden')
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.right > edge + 0.5 && r.left < edge - 0.5;
        })
        .map((e) => e.dataset['date'] ?? e.textContent?.trim());
    });
    expect(cut).toEqual([]);
  },
);

/** Each hour column's left and right, and the edges of the box and of the weekday names. */
function hourEdges(page: Page) {
  return page.locator('crest-heat-grid [role="group"]').evaluate((el) => {
    const box = el.getBoundingClientRect();
    const day = el.querySelector('.day')!.getBoundingClientRect();
    const hours = [...el.querySelectorAll('.hour')].map((e) => e.getBoundingClientRect());
    return {
      left: box.left,
      right: box.right,
      scrolls: el.scrollWidth - el.clientWidth > 1,
      names: { left: day.left, right: day.right },
      hours: hours.map((r) => ({ left: r.left, right: r.right, width: r.width })),
    };
  });
}

test('the hour grid fits a wide window, and says to slide wherever it does not', async ({
  page,
  api,
}) => {
  await seedJournal(api);
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto('/reports/patterns');
  await page.getByRole('button', { name: /By weekday and hour/ }).click();
  const hint = page.getByText('Slide for earlier hours.');
  await expect(page.locator('crest-heat-grid .hour')).toHaveCount(24);
  await expect.poll(async () => (await hourEdges(page)).scrolls).toBe(false);
  const wide = await hourEdges(page);
  expect(wide.hours[0]!.left).toBeGreaterThanOrEqual(wide.names.right - 0.5);
  expect(wide.hours[23]!.right).toBeLessThanOrEqual(wide.right + 0.5);
  await expect(hint).toHaveCount(0);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(async () => (await hourEdges(page)).hours[0]!.width).toBeGreaterThan(43.9);
  expect((await hourEdges(page)).scrolls).toBe(false);

  for (const width of [1100, 412, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(hint).toBeVisible();
    await page.locator('crest-heat-grid [role="group"]').evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
    });
    const at = await hourEdges(page);
    expect(at.hours[0]!.width, 'cells keep their size').toBeCloseTo(48, 0);
    // The names sit at the box's edge (nothing shows left of them) and no hour shows in part.
    expect(at.names.left, `${width}: left of the names`).toBeCloseTo(at.left, 0);
    const part = at.hours.filter(
      (h) => h.left < at.names.right - 0.5 && h.right > at.names.right + 0.5,
    );
    expect(part, `${width}: a column cut by the names`).toEqual([]);
  }
});

test(
  'the headline, the grid title and the tabs look as drawn',
  { tag: '@layout' },
  async ({ page, api }) => {
    await seedJournal(api);
    await page.goto('/reports/overview');
    const total = page.locator('crest-total-card span').first();
    await expect(total).toHaveText('2');
    await expect(total).toHaveCSS('font-variant-numeric', 'normal'); // digits sit together

    const tabs = (await page.getByRole('navigation', { name: 'Reports' }).boundingBox())!;
    const card = (await page.locator('crest-total-card').boundingBox())!;
    const wide = page.viewportSize()!.width >= 1024;
    expect(card.y - (tabs.y + tabs.height), 'under the tabs').toBeCloseTo(wide ? 24 : 16, 0);

    await tab(page, 'Patterns').click();
    const title = page.getByText('By weekday and hour', { exact: true });
    const body = await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
    await expect(title).toHaveCSS('font-family', body); // the row's sans, not the headings' serif
  },
);

test('Undo still knows the break that was first after a change of tab', async ({ page, api }) => {
  const breaks = await offered(api);
  const [before, chosen] = [breaks[1]!.id, breaks.at(-1)!.id];
  await seedRatedBreak(api, chosen);
  await api.patch('/api/v1/reports/settings', { data: { first_break_id: before } });

  await page.goto('/reports/helps');
  await page.getByRole('button', { name: 'Suggest it first' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await tab(page, 'Patterns').click();
  await expect(page.getByRole('button', { name: /By weekday and hour/ })).toBeVisible();
  await tab(page, 'What helps').click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Suggest it first' })).toBeVisible();
  const settings = await (await api.get('/api/v1/reports/settings')).json();
  expect(settings).toMatchObject({ first_break_id: before });
});

test('still riding after a planned break leads to another, on the same wave', async ({
  page,
  api,
}) => {
  const made = await api.put('/api/v1/plans/next', {
    data: { hour: 21, break_id: 'short-walk' },
  });
  const plan = (await made.json()) as { id: string };
  const wave = (await (await api.post(`/api/v1/plans/${plan.id}/start`)).json()) as { id: string };

  await page.goto(`/s/${wave.id}/b/short-walk`);
  await finishBreak(page);
  await expect(page).toHaveURL(new RegExp(`/s/${wave.id}/after$`));
  await page.getByRole('button', { name: "I'm still riding" }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${wave.id}/still$`));
  await page.getByRole('link', { name: 'Let me choose' }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${wave.id}$`));
  await page.getByRole('button', { name: 'Bored and restless' }).click();
  await expect(page).toHaveURL(new RegExp(`/s/${wave.id}/w$`));
});
