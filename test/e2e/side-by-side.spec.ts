/**
 * Files and the app side by side (.rnd/11): locked file items, app items linked to them.
 * Each test serves its own small config dir, so what one test saves never leaks into another.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PINNED } from './support/devices';
import { expectFits } from './support/fits';
import { newWave } from './support/wave';
import { ADMIN, expect, signIn, test, type ServerOptions } from './fixtures';
import type { APIRequestContext } from '@playwright/test';

test.use(PINNED['desktop-1366']);

const CREST = 'profile:\n  name: Tester\n  timezone: UTC\ngreetings:\n  - Welcome back.\n';

const yaml = (data: Record<string, unknown>) =>
  Object.entries(data)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n') + '\n';

const put = (
  root: string,
  kind: 'break' | 'swell',
  id: string,
  prefix: number,
  data: Record<string, unknown>,
) => {
  const dir = join(root, `${kind}s`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${prefix}.${id}.${kind}.yaml`), yaml({ id, ...data }));
};

/** A small config dir: one swell on one break (and optionally a second, spare break). */
function config({ crest = true, spare = true } = {}): ServerOptions['config'] {
  return (root) => {
    if (crest) writeFileSync(join(root, 'crest.yaml'), CREST);
    put(root, 'break', 'deep-breath', 10, { name: 'Deep breath' });
    if (spare) put(root, 'break', 'calm-hands', 20, { name: 'Calm hands' });
    put(root, 'swell', 'tides', 10, { name: 'Tides', breaks: [{ id: 'deep-breath' }] });
  };
}

interface Overview {
  items: Record<string, { id: string; links: string[]; joined: string[]; status: string }[]>;
}
const item = async (api: APIRequestContext, kind: string, id: string) => {
  const o = (await (await api.get('/api/v1/shape')).json()) as Overview;
  return o.items[`${kind}s`]!.find((i) => i.id === id)!;
};

test.describe('a locked swell', () => {
  test.use({ own: { config: config() } });

  test('takes a new break, which joins it without touching the file', async ({ page, api }) => {
    await page.goto('/settings/shape/swell/tides');
    await expect(page.getByText('comes from your config files').first()).toBeVisible();
    await expect(page.getByText('Deep breath').first()).toBeVisible(); // its effective breaks
    await expectFits(page, 'side-by-side 1-locked-swell');

    // The locked swell offers a way in: the sheet's "Make a new one" joins the new break to it.
    await page.getByRole('button', { name: 'Add a break to this swell' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Add a break' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Make a new one' }).click();
    await sheet.getByLabel('Name', { exact: true }).fill('Skip stones');
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await sheet.getByRole('button', { name: 'Save it' }).click();
    await expect(sheet).toBeHidden();

    // The locked swell now lists it, marked as added from the app.
    await expect(page.getByText('Skip stones').first()).toBeVisible();
    await expect(page.getByText('added by you')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expectFits(page, 'side-by-side 2-joined');

    const tides = await item(api, 'swell', 'tides');
    expect(tides.links).toEqual(['break:deep-breath', 'break:skip-stones']);
    expect(tides.joined).toEqual(['break:skip-stones']);

    // And it is live: a wave on that swell offers it.
    const sid = await newWave(api, 'tides');
    await page.goto(`/s/${sid}/w`);
    await expect(page.getByText('Skip stones').first()).toBeVisible();
  });

  test('the map draws a joined link dashed', async ({ page, api }) => {
    await api.post('/api/v1/shape/break', {
      data: { id: 'skip-stones', name: 'Skip stones', swells: [{ id: 'tides' }] },
    });
    await page.goto('/settings/shape/map');
    await expect(page.getByRole('heading', { name: 'Map' })).toBeVisible();
    await expect
      .poll(() => page.locator('svg path[stroke-dasharray]').count())
      .toBeGreaterThanOrEqual(1);
  });

  test('"bring it ashore" can export only what was made here', async ({ page, api }) => {
    await api.post('/api/v1/shape/break', {
      data: { id: 'skip-stones', name: 'Skip stones', swells: [{ id: 'tides' }] },
    });
    await page.goto('/settings/shape');
    await page.getByRole('button', { name: 'Bring it ashore' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Only what I made here').click();
    await expect(dialog.getByText('next to the files already there')).toBeVisible();
    await expect(dialog.getByText('1 file in one zip')).toBeVisible(); // the sheet counts, not lists
    await expectFits(page, 'side-by-side 3-export-app');

    const href = (await dialog
      .getByRole('link', { name: 'Download crest-config.zip' })
      .getAttribute('href'))!;
    const res = await api.get(href);
    // The zip's file names are asserted by the API test (test/api/test_side_by_side.py).
    expect(res.ok()).toBe(true);
    expect(res.headers()['content-type']).toBe('application/zip');
  });

  test('the settings stay locked with a crest file', async ({ page, api }) => {
    await page.goto('/settings/shape/crest/crest');
    await expect(page.getByLabel('Greetings (one per line)', { exact: true })).toBeDisabled();
    const res = await api.put('/api/v1/shape/crest/crest', { data: { greetings: ['Hi.'] } });
    expect(res.status()).toBe(409);
  });
});

test.describe('no crest file', () => {
  test.use({ own: { config: config({ crest: false }) } });

  test('the settings are editable, and the swells still come from files', async ({ page }) => {
    await page.goto('/settings/shape');
    await expect(page.getByText('set up from config files')).toBeVisible();
    await page.getByRole('link', { name: 'Name, greetings and check-ins' }).click();
    await expect(page.getByLabel('Greetings (one per line)', { exact: true })).toBeEnabled();
    await page.getByLabel('Greetings (one per line)', { exact: true }).fill('Hello there.');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Save it' }).click();
    await expect(page.getByRole('status')).toContainText('Saved settings');
    // The swells still come from the files, so they are locked.
    await page.goto('/settings/shape/swell/tides');
    await expect(page.getByText('comes from your config files').first()).toBeVisible();
  });
});

test('a missing file sets an app swell aside, and the app still starts', async ({
  browser,
  startServer,
}) => {
  const first = await startServer({ config: config() });
  const one = await signIn(first.url, ADMIN.username, ADMIN.password);
  const made = await one.api.post(`${first.url}/api/v1/shape/swell`, {
    data: { id: 'edge', name: 'On edge', breaks: [{ id: 'calm-hands' }] },
  });
  expect(made.status(), await made.text()).toBe(201);
  await one.api.dispose();
  await first.stop(false); // stop the server, keep the database

  // The file it leaned on goes away. The app still starts; the swell waits for a fix.
  rmSync(join(first.dir, 'cfg', 'breaks', '20.calm-hands.break.yaml'));
  const second = await startServer({ dir: first.dir, config: config() });
  const two = await signIn(second.url, ADMIN.username, ADMIN.password);
  const ctx = await browser.newContext({
    storageState: two.state,
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  await page.goto(`${second.url}/settings/shape`);
  await expect(page.getByText('On edge', { exact: true })).toBeVisible();
  await expect(page.getByText('Needs a fix').first()).toBeVisible();
  await page.goto(`${second.url}/settings/shape/swell/edge`);
  await expect(page.getByText('Needs a fix').first()).toBeVisible();
  expect((await item(two.api, 'swell', 'edge')).status).toBe('set_aside');

  // It is not offered in a wave.
  await page.goto(`${second.url}/`);
  await page.getByRole('button', { name: 'Riding a wave' }).click();
  await expect(page.getByRole('button', { name: 'Tides' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'On edge', exact: true })).toHaveCount(0);
  await ctx.close();
  await two.api.dispose();
});
