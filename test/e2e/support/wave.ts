import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const START_LABELS = ['Start', 'Begin', 'Open my messages', 'Head out'];
export const DONE_LABELS = [
  'Done',
  'Done, glass empty',
  "I'm back",
  "I'm done",
  'I moved',
  'I sent the text',
];
const MAIN_BUTTON = new RegExp(
  `^(${[...START_LABELS, 'Next', ...DONE_LABELS].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`,
);

/** The big button at the bottom of a break page: Start, Next or Done, by the break's state. */
export function mainButton(page: Page) {
  return page.getByRole('button', { name: MAIN_BUTTON }).first();
}

/**
 * Start whichever kind of break this is, go through it, and press Done. The label is read and the
 * button pressed in one step in the page: the button changes (Next, then Done) as soon as it is
 * pressed, and a label read a moment too early would be pressed as the wrong thing.
 */
export async function finishBreak(page: Page): Promise<void> {
  const close = page.getByRole('heading', { name: "How's the wave now?" });
  for (let i = 0; i < 20; i++) {
    const button = mainButton(page);
    await expect(button.or(close).first()).toBeVisible();
    if (await close.isVisible()) return;
    await expect(button).toBeEnabled();
    const label = await button.evaluate((el: HTMLElement) => {
      const text = (el.textContent ?? '').trim();
      el.click();
      return text;
    });
    if (DONE_LABELS.includes(label)) break; // the page is on its way to the close page
    if (START_LABELS.includes(label)) {
      // the break runs: the extend chips appear
      await expect(page.getByRole('button', { name: 'Add 1 minute' })).toBeVisible();
    }
  }
  await expect(close).toBeVisible();
}

/** A wave made through the API, on a swell. Returns its id. */
export async function newWave(api: APIRequestContext, swell?: string): Promise<string> {
  const made = await api.post('/api/v1/sessions', { data: { entry: 'craving' } });
  const id = ((await made.json()) as { id: string }).id;
  if (swell) await api.patch(`/api/v1/sessions/${id}`, { data: { swell_id: swell } });
  return id;
}

/**
 * A capsize wave whose running break is `breakId`: the pick is random, so swap until it comes up
 * (a swap never repeats a break while others are left). Returns the wave's id.
 */
export async function capsizeOn(api: APIRequestContext, breakId: string): Promise<string> {
  const made = await api.post('/api/v1/capsize');
  const wave = (await made.json()) as { id: string; active_break: { break_id: string } };
  let current = wave.active_break.break_id;
  for (let i = 0; i < 200 && current !== breakId; i++) {
    const swapped = await api.post(`/api/v1/sessions/${wave.id}/breaks/active/swap`);
    current = ((await swapped.json()) as { break_id: string }).break_id;
  }
  expect(current).toBe(breakId);
  return wave.id;
}

/** A few finished waves, a slip and a check-in, made through the API. */
export async function seedJournal(api: APIRequestContext): Promise<void> {
  for (const [start, end] of [
    [7, 3],
    [6, 2],
  ] as const) {
    const id = await newWave(api, 'bored');
    await api.patch(`/api/v1/sessions/${id}`, { data: { intensity_start: start } });
    const done = await api.patch(`/api/v1/sessions/${id}`, {
      data: { outcome: 'rode_it_out', intensity_end: end },
    });
    expect(done.ok()).toBe(true);
  }
  expect((await api.post('/api/v1/slips', { data: { swell_id: 'stressed' } })).ok()).toBe(true);
  await api.post('/api/v1/sessions', { data: { entry: 'ok_checkin' } });
}
