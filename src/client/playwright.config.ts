/**
 * Real-browser tests of the built app against a real crest (test/e2e, .rnd/17).
 * Needs `npm run build` first. `npm run e2e` is the everyday run; `npm run e2e:matrix` adds the
 * device x theme matrix and the screenshot diffs (by hand, at milestones).
 */
import { availableParallelism } from 'node:os';
import { defineConfig, type Project } from '@playwright/test';
import { DEVICES } from '../../test/e2e/support/devices';

const MATRIX = process.env['CREST_E2E_MATRIX'] === '1';

const project = (name: string, use: object, extra: Partial<Project> = {}): Project => ({
  name,
  use,
  ...extra,
});

// Default: the phone runs everything; the small phone and the desktop re-run the layout tests.
// `@pinned` tests choose their own device, so they run once. `@slow` ones wait for the matrix.
const projects: Project[] = [
  project(
    'phone',
    { ...DEVICES['Pixel 7'], colorScheme: 'light' },
    {
      grepInvert: MATRIX ? /@matrix/ : /@slow/,
    },
  ),
  project(
    'small',
    { ...DEVICES['small-320'], colorScheme: 'dark' },
    {
      grep: /@layout/,
      grepInvert: /@pinned/,
    },
  ),
  project(
    'desktop',
    { ...DEVICES['desktop'], colorScheme: 'dark' },
    {
      grep: /@layout/,
      grepInvert: /@pinned/,
    },
  ),
];

if (MATRIX) {
  for (const [name, use] of Object.entries(DEVICES)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      projects.push(
        project(
          `${name}-${colorScheme}`,
          { ...use, colorScheme },
          {
            grep: /@matrix/,
            snapshotPathTemplate:
              '{testDir}/__screenshots__/{platform}/{projectName}/{testFilePath}/{arg}{ext}',
          },
        ),
      );
    }
  }
}

export default defineConfig({
  testDir: '../../test/e2e',
  testMatch: '**/*.spec.ts',
  globalSetup: '../../test/e2e/global-setup.ts',
  fullyParallel: true,
  // Half the logical cores: more workers only fight over the same physical ones.
  workers: process.env['CI'] ? 2 : Math.max(2, Math.floor(availableParallelism() / 2)),
  retries: 0, // a flaky test is a bug to fix, not to retry
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    // The app honours reduced motion everywhere, so nothing is waited out. Tests that are about
    // motion opt back in with test.use({ reducedMotion: 'no-preference' }).
    reducedMotion: 'reduce',
    trace: (process.env['CREST_E2E_TRACE'] ?? 'off') as 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    serviceWorkers: 'block',
    launchOptions: {
      args: [
        // CI's headless Chromium hints glyphs on Linux and sets text a few px wider than Chrome, so
        // lines wrap differently and the measured layouts fail. No hinting: same widths in both.
        '--font-render-hinting=none',
        ...(process.env['CREST_E2E_CHROME_ARGS'] ?? '').split(' ').filter(Boolean),
      ],
    },
    ...(process.env['CREST_E2E_CHROMIUM'] === '1' ? {} : { channel: 'chrome' }),
  },
  projects,
});
