/**
 * Games in a real browser, on the built app: each game plays through a real game break.
 * Uses the pinned fixture game breaks (test/api/fixtures/games), so every run plays the same game.
 */
import { PINNED } from './support/devices';
import { expectFits, expectNoScroll } from './support/fits';
import { newWave } from './support/wave';
import { expect, test } from './fixtures';
import type { APIRequestContext, Page } from '@playwright/test';

test.use({ serverKind: 'games' });

const GAMES = [
  ['current', 'play-current'],
  ['tidepool', 'play-tidepool'],
  ['drift', 'play-drift'],
  ['cove', 'play-cove'],
  ['untangle', 'play-untangle'],
] as const;
const CLOSE = "How's the wave now?";

/** One wave on a swell (`playful`) that offers a break pinned to each game. */
async function openGame(page: Page, api: APIRequestContext, breakId: string) {
  const sid = await newWave(api, 'playful');
  await page.goto(`/s/${sid}/b/${breakId}`);
  return sid;
}

const play = async (page: Page) => {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('crest-game-stage canvas')).toBeVisible();
};

const activeGame = async (api: APIRequestContext, sid: string) => {
  const session = (await (await api.get(`/api/v1/sessions/${sid}`)).json()) as {
    active_break?: { game?: string } | null;
  };
  return session.active_break?.game ?? null;
};

async function canvasBox(page: Page) {
  const box = await page.locator('crest-game-stage canvas').boundingBox();
  expect(box, 'the game canvas has no size').not.toBeNull();
  return box!;
}

/** Real input on the real canvas: taps for Current, swipes and keys for the rest. */
async function fiddle(page: Page, game: string) {
  const b = await canvasBox(page);
  const midX = b.x + b.width / 2;
  const midY = b.y + b.height / 2;
  if (game === 'current') {
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.35, 0.4],
      [0.65, 0.4],
      [0.4, 0.65],
      [0.6, 0.62],
    ] as const) {
      await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
    }
  } else {
    for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'])
      await page.keyboard.press(key);
    for (const [dx, dy] of [
      [110, 0],
      [-110, 0],
      [0, 110],
      [0, -110],
    ] as const) {
      await page.mouse.move(midX, midY);
      await page.mouse.down();
      await page.mouse.move(midX + dx, midY + dy, { steps: 6 });
      await page.mouse.up();
    }
  }
}

for (const [game, breakId] of GAMES) {
  test.describe(game, () => {
    test.describe('Done washes it away', () => {
      test.use({ reducedMotion: 'no-preference' }); // the sweep is the motion version of the wash

      test('a game plays and Done washes it away', async ({ page, api }) => {
        const sid = await openGame(page, api, breakId);
        await expect(page.getByText('About 1 minute.')).toBeVisible();
        await expectFits(page, `game-${game} 1-before`);

        await play(page);
        expect(await activeGame(api, sid)).toBe(game); // the run keeps the pick, so a reload brings it back
        await expect(page.locator('[role=timer]')).toBeVisible();
        // The page gives itself over to the game: no big timer, no Extend, no principles.
        await expect(page.getByRole('button', { name: 'Add 1 minute' })).toHaveCount(0);
        await expect(page.getByText('Time left')).toHaveCount(0);
        await fiddle(page, game);
        await expectFits(page, `game-${game} 2-playing`);
        // The immersive page (with the flow header) still fits the phone without scrolling.
        await expectNoScroll(page, 'the immersive game page');

        await page.getByRole('button', { name: "I'm done" }).click();
        await expect(page.locator('crest-wave-wash .sweep')).toBeVisible();
        await expect(page.getByRole('heading', { name: CLOSE })).toBeVisible({ timeout: 10_000 });
      });
    });

    test('a reload brings back the same game', async ({ page, api }) => {
      const sid = await openGame(page, api, breakId);
      await play(page);
      await page.reload();
      await expect(page.locator('crest-game-stage canvas')).toBeVisible();
      expect(await activeGame(api, sid)).toBe(game);
    });

    test('when time is up the wave washes by itself', async ({ page, api }) => {
      await page.clock.install(); // timers are faked but keep time; fastForward jumps ahead
      await openGame(page, api, breakId);
      await play(page);
      await fiddle(page, game);
      await page.clock.fastForward(61_000); // the break is one minute
      // No tap: the wave sweeps up, the game is gone, and the app asks how it went.
      await expect(page.getByRole('heading', { name: CLOSE })).toBeVisible({ timeout: 15_000 });
    });

    test.describe('on the smallest phone', () => {
      test.use({ ...PINNED['small-320'], colorScheme: 'dark' });

      // Regression: on a short phone the board ran under the bottom bar. The whole board and the
      // Done button are on screen together, with no scrolling.
      test('fits before and during play', { tag: '@pinned' }, async ({ page, api }) => {
        await openGame(page, api, breakId);
        await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
        await expectFits(page, `small-${game} 1-before`);
        await play(page);
        await expectFits(page, `small-${game} 2-playing`);
        const box = await canvasBox(page);
        expect(box.width).toBeLessThanOrEqual(320);
        expect(box.height).toBeGreaterThanOrEqual(270);
        const done = (await page.getByRole('button', { name: "I'm done" }).boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, JSON.stringify({ box, done })).toBeLessThanOrEqual(done.y);
      });
    });

    // It measures frames, so it needs real seconds of play: it belongs to the matrix run.
    test('stays smooth on a slow CPU', { tag: '@slow' }, async ({ page, api, context }) => {
      await openGame(page, api, breakId);
      await play(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.evaluate(() => {
        const w = window as unknown as { __dts: number[] };
        w.__dts = [];
        let last = performance.now();
        const tick = (t: number) => {
          w.__dts.push(t - last);
          last = t;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      for (let i = 0; i < 2; i++) await fiddle(page, game);
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __dts: number[] }).__dts.length), {
          timeout: 20_000,
        })
        .toBeGreaterThan(90); // about 3 s of frames, however slow they come
      const dts = (
        await page.evaluate(() => (window as unknown as { __dts: number[] }).__dts.slice(5))
      ).sort((a, b) => a - b);
      const p95 = dts[Math.floor(dts.length * 0.95)]!;
      expect(p95, `${game}: p95 frame time on a 4x slower CPU`).toBeLessThan(50);
    });
  });
}

test.describe('the built-in game break', () => {
  test.use({ own: { kind: 'app' } });

  test('is offered on a built-in swell, and plays a known game', async ({ page, api }) => {
    const sid = await newWave(api, 'bored');
    const offered = (
      (await (await api.get('/api/v1/swells/bored')).json()) as { breaks: { id: string }[] }
    ).breaks.map((b) => b.id);
    expect(offered).toContain('play-a-game');

    await page.goto(`/s/${sid}/b/play-a-game`);
    await expect(page.getByText('A different game each time.')).toBeVisible();
    await play(page);
    expect(await activeGame(api, sid)).toMatch(/^(current|tidepool|drift|cove|untangle)$/);
  });
});
