import type { GamePalette } from '../contract';

// Used only where a token cannot be read (a test DOM). The live values come from the theme.
const FALLBACK: GamePalette = {
  bg: '#fbf8f3',
  surface: '#ffffff',
  raised: '#f1ece3',
  ink: '#1f2a33',
  muted: '#5b6770',
  line: '#d9d2c5',
  lineStrong: '#9a9384',
  primary: '#1f6f8b',
  onPrimary: '#ffffff',
  primarySoft: '#d6e8ee',
  sand: '#efe3cc',
  onSand: '#3b3326',
  coral: '#d9684b',
  focus: '#e0a000',
};

const VARS: Record<keyof GamePalette, string> = {
  bg: '--bg',
  surface: '--surface',
  raised: '--raised',
  ink: '--ink',
  muted: '--muted',
  line: '--line',
  lineStrong: '--line-strong',
  primary: '--primary',
  onPrimary: '--on-primary',
  primarySoft: '--primary-soft',
  sand: '--sand',
  onSand: '--on-sand',
  coral: '--coral',
  focus: '--focus',
};

export function readPalette(el: Element): GamePalette {
  const style = getComputedStyle(el);
  const out = { ...FALLBACK };
  for (const key of Object.keys(VARS) as (keyof GamePalette)[]) {
    const v = style.getPropertyValue(VARS[key]).trim();
    if (v) out[key] = v;
  }
  return out;
}
