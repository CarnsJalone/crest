/** The measured layout of the three ways in (.rnd/21 §6): x, y, width, height in CSS px, ±1. */
import type { Locator, Page } from '@playwright/test';
import { PINNED } from './support/devices';
import { pinGreeting } from './support/snap';
import { capsizeOn, newWave } from './support/wave';
import { expect, test } from './fixtures';

type Box = [x: number | null, y: number | null, width: number | null, height: number | null];
type Row = [what: string, at: Locator, phone: Box, desktop: Box];

const SIZES = { phone: 'phone-393', desktop: 'desktop-1440x1024' } as const;

async function measure(page: Page, size: keyof typeof SIZES, rows: Row[]): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const off: string[] = [];
  for (const [what, at, phone, desktop] of rows) {
    await expect(at, what).toBeVisible();
    const box = (await at.boundingBox())!;
    const got = [box.x, box.y, box.width, box.height];
    const want = size === 'phone' ? phone : desktop;
    if (want.some((w, i) => w !== null && Math.abs(w - got[i]!) > 1)) {
      off.push(`${what}: want ${want.join(', ')} got ${got.map((n) => +n.toFixed(1)).join(', ')}`);
    }
  }
  expect(off).toEqual([]);
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const slip = (page: Page) => page.getByRole('link', { name: 'I slipped' });
const helpline = (page: Page) => page.getByRole('link', { name: /988/ });
const title = (page: Page) => page.locator('main h1');

for (const size of ['phone', 'desktop'] as const) {
  test.describe(`the core loop layout (${size})`, () => {
    test.use(PINNED[SIZES[size]]);

    test('home', { tag: '@pinned' }, async ({ page }) => {
      await pinGreeting(page, 'Take a breath. You made it here.');
      await page.goto('/');
      await expect(title(page)).toContainText('You made it here.');
      await measure(page, size, [
        ['greeting', title(page), [16, 88, 361, 75], [468, 48, 576, 45]],
        ['swelling', button(page, /wave swelling/), [16, 187, 361, 148], [468, 117, 576, 148]],
        ['capsizing', button(page, /about to capsize/), [16, 347, 361, 192], [468, 277, 576, 192]],
        ['calm', button(page, /Waters are calm/), [16, 551, 361, 100], [468, 481, 576, 100]],
        [
          'footer line',
          page.locator('crest-safety-footer'),
          [null, 683, null, null],
          [null, 891, null, null],
        ],
        ['I slipped', slip(page), [null, 708, null, 48], [null, 916, null, 48]],
        ['988', helpline(page), [null, 764, null, 20], [null, 972, null, 20]],
      ]);
    });

    test('home with an open wave', { tag: '@pinned' }, async ({ page, api }) => {
      await newWave(api, 'bored');
      await pinGreeting(page);
      await page.goto('/');
      await expect(title(page)).toContainText('No rush.');
      await measure(page, size, [
        ['greeting', title(page), [16, 88, 361, 37.5], [468, 48, 576, 45]],
        ['heading', page.locator('#checkback'), [null, 167.5, null, null], [null, 135, null, null]],
        ['rode', button(page, 'I rode it out'), [null, 207.5, null, 48], [null, 175, null, 48]],
        [
          'still',
          page.getByRole('link', { name: 'Still riding it' }),
          [null, 267.5, null, 48],
          [null, 235, null, 48],
        ],
        ['slipped', slip(page), [null, 327.5, null, 48], [null, 295, null, 48]],
        [
          'capsizing',
          button(page, /about to capsize/),
          [16, 423.5, 361, 192],
          [468, 391, 576, 192],
        ],
        ['988', helpline(page), [null, 736, null, null], [null, 972, null, null]],
      ]);
    });

    test('a random break, running', { tag: '@pinned' }, async ({ page, api }) => {
      const sid = await capsizeOn(api, 'cold-water');
      await page.goto(`/s/${sid}/b/cold-water`);
      await measure(page, size, [
        ['picked', page.getByText(/We picked this one/), [16, 72, 361, 20], [496, 72, 448, 20]],
        ['title', title(page), [16, 100, 361, 75], [496, 100, 448, 90]],
        [
          'description',
          page.getByText(/quick reset/),
          [null, 199, null, null],
          [null, 214, null, null],
        ],
        [
          'timer',
          page.getByRole('region', { name: 'Break timer' }),
          [16, 251, 361, 132],
          [496, 266, 448, 132],
        ],
        ['swap', button(page, 'Try a different one'), [16, 407, 361, 48], [496, 422, 448, 48]],
        ['extend', page.locator('crest-extend-chips > *'), [16, 479, 361, 76], [496, 494, 448, 76]],
        ['I slipped', slip(page), [null, 590, null, null], [null, 713.5, null, null]],
        ['bar', page.locator('crest-bottom-bar'), [null, 693, null, 135], [null, 925, null, 75]],
        [
          'done',
          page.getByRole('button', { name: 'Done', exact: true }),
          [16, 706, 361, 48],
          [496, 939, 245.8, 48],
        ],
        ['why', button(page, 'Remember why'), [16, 766, 361, 50], [753.8, 938, 190.2, 50]],
      ]);
    });

    test('the questions and still riding', { tag: '@pinned' }, async ({ page, api }) => {
      const sid = await capsizeOn(api, 'cold-water');
      await api.post(`/api/v1/sessions/${sid}/breaks/active/finish`, { data: { result: 'done' } });
      await page.goto(`/s/${sid}/after`);
      const chips = page.locator('crest-intensity-chips');
      await measure(page, size, [
        ['title', title(page), [16, 72, 361, 37.5], [496, 72, 448, 45]],
        ['line', page.getByText(/made it through/), [null, 117.5, null, 20], [null, 125, null, 20]],
        ['before', chips.first(), [16, 153.5, 361, 172.8], [496, 169, 448, 172.8]],
        ['now', chips.last(), [16, 342.3, 361, 172.8], [496, 365.8, 448, 172.8]],
        [
          'label',
          page.getByText('What stirred it up? (optional)'),
          [null, 531.1, null, null],
          [null, 562.6, null, null],
        ],
        ['select', page.locator('select'), [null, 563.9, null, 48], [null, 595.4, null, 48]],
        ['bar', page.locator('crest-bottom-bar'), [null, 635, null, 193], [null, 807, null, 193]],
        ['rode', button(page, 'I rode it out'), [null, 648, null, null], [null, 820, null, null]],
        [
          'riding',
          button(page, "I'm still riding"),
          [null, 708, null, null],
          [null, 880, null, null],
        ],
        ['slipped', button(page, 'I slipped'), [null, 768, null, null], [null, 940, null, null]],
      ]);

      await button(page, "I'm still riding").click();
      await expect(title(page)).toHaveText("Still riding. That's okay.");
      await measure(page, size, [
        ['back', page.locator('crest-back-link a'), [null, 72, null, 48], [null, 72, null, null]],
        ['title', title(page), [16, 144, 361, 37.5], [496, 144, 448, 45]],
        [
          'text',
          page.getByText(/more than one break/),
          [null, 205.5, null, null],
          [null, 213, null, null],
        ],
        [
          'another',
          button(page, 'Another random break'),
          [16, 285.5, 361, 48],
          [496, 293, 448, 48],
        ],
        [
          'choose',
          page.getByRole('link', { name: 'Let me choose' }),
          [16, 345.5, 361, 48],
          [496, 353, 448, 48],
        ],
        ['I slipped', slip(page), [null, 752, null, null], [null, 924, null, null]],
      ]);
    });
  });
}
