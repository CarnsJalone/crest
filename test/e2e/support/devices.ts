import { devices } from '@playwright/test';

/** A device profile without its browser (we always run Chrome, WebKit profiles included). */
function profile(name: string) {
  const { defaultBrowserType: _browser, deviceScaleFactor: _dpr, ...rest } = devices[name]!;
  void _browser;
  void _dpr;
  // 1x: layout is the same, and software rendering at 3x is the costliest thing a test does.
  return { ...rest, deviceScaleFactor: 1 };
}

// A real desktop: pinned tests run inside the phone project, so they must undo its touch,
// mobile and user-agent settings, or there is no hover and the layout is the phone's.
const desktop = (width: number, height: number) => ({
  ...profile('Desktop Chrome'),
  viewport: { width, height },
  isMobile: false,
  hasTouch: false,
});

const mobile = (width: number, height: number) => ({
  viewport: { width, height },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
});

export const DEVICES = {
  'iPhone SE (3rd gen)': profile('iPhone SE (3rd gen)'),
  'iPhone SE (3rd gen) landscape': profile('iPhone SE (3rd gen) landscape'),
  'iPhone 15 Pro': profile('iPhone 15 Pro'),
  'Pixel 7': profile('Pixel 7'),
  'iPad Mini': profile('iPad Mini'),
  'small-320': mobile(320, 568),
  desktop: desktop(1280, 800),
} as const;

/** One-off viewports a test asks for by name, with `test.use(PINNED['desktop-1366'])`. */
export const PINNED = {
  'small-320': mobile(320, 568),
  'desktop-1366': desktop(1366, 768),
  'desktop-1920': desktop(1920, 1080),
  'ipad-landscape': mobile(1024, 768),
  'desktop-1024': desktop(1024, 768),
  'desktop-1440': desktop(1440, 1000),
  'desktop-short': desktop(1440, 400),
  'phone-393': mobile(393, 852),
  'desktop-1440x1024': desktop(1440, 1024),
  'iPad Mini': profile('iPad Mini'),
  'Pixel 7': profile('Pixel 7'),
} as const;
