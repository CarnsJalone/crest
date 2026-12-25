/** What the person is holding, read from the user agent. The one place that sniffs it. */
export type Os = 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'other';
export type Browser = 'safari' | 'chrome' | 'firefox' | 'edge' | 'other';

export interface Device {
  readonly os: Os;
  readonly browsers: Browser;
}

/** iPhone or iPad. iPadOS Safari says it is a Mac, so a touch screen gives it away. */
export function isAppleMobile(
  ua: string = navigator.userAgent,
  touchPoints: number = navigator.maxTouchPoints,
): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
}

function osOf(ua: string, touchPoints: number): Os {
  if (isAppleMobile(ua, touchPoints)) return 'ios';
  if (/Android/.test(ua)) return 'android'; // before Linux: Android says both
  if (/Macintosh|Mac OS X/.test(ua)) return 'macos';
  if (/Windows/.test(ua)) return 'windows';
  if (/Linux|X11|CrOS/.test(ua)) return 'linux';
  return 'other';
}

// Order matters: Edge and Chrome also say Safari, and iOS browsers use their own names.
function browserOf(ua: string, os: Os): Browser {
  if (/Edg\/|EdgA\/|EdgiOS/.test(ua)) return 'edge';
  if (/Firefox\/|FxiOS/.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS/.test(ua)) return 'chrome';
  // A Home Screen app on iOS leaves "Safari" out.
  if (/Safari\//.test(ua) || (os === 'ios' && /AppleWebKit/.test(ua))) return 'safari';
  return 'other';
}

export function detectDevice(ua: string, touchPoints: number): Device {
  const os = osOf(ua, touchPoints);
  return { os, browsers: browserOf(ua, os) };
}

const DEVICES: Record<Os, string> = {
  ios: 'iPhone',
  android: 'Android',
  macos: 'Mac',
  windows: 'Windows',
  linux: 'Linux',
  other: 'This device',
};
const BROWSERS: Record<Browser, string> = {
  safari: 'Safari',
  chrome: 'Chrome',
  firefox: 'Firefox',
  edge: 'Edge',
  other: 'your browser',
};

/** "iPhone, Safari". An iPad is named as one. */
export function deviceName(ua: string, touchPoints: number): string {
  const { os, browsers } = detectDevice(ua, touchPoints);
  const ipad = os === 'ios' && (/iPad/.test(ua) || /Macintosh/.test(ua));
  return `${ipad ? 'iPad' : DEVICES[os]}, ${BROWSERS[browsers]}`;
}
