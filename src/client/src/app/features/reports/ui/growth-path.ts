/**
 * The line under the total: a smooth curve through cumulative totals that never dips, because
 * the totals never do (monotone cubic interpolation). Coordinates are in a WIDTH x HEIGHT box.
 */
export const WIDTH = 300;
export const HEIGHT = 100;
const PAD = 3;

export interface GrowthPath {
  line: string;
  area: string;
}

export function growthPath(totals: readonly number[]): GrowthPath | null {
  if (!totals.length) return null;
  // One point is a flat line: there is nothing to join it to.
  const ys = totals.length === 1 ? [totals[0]!, totals[0]!] : [...totals];
  const top = Math.max(1, ...ys);
  const step = WIDTH / (ys.length - 1);
  const x = (i: number) => i * step;
  const y = ys.map((v) => HEIGHT - PAD - (v / top) * (HEIGHT - 2 * PAD));
  const slopes = y.slice(1).map((v, i) => (v - y[i]!) / step);
  const tangents = y.map((_, i) => {
    const [a, b] = [slopes[i - 1], slopes[i]];
    if (a === undefined) return b!;
    if (b === undefined) return a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b); // harmonic mean: no overshoot
  });
  const f = (n: number) => Math.round(n * 100) / 100;
  let line = `M0 ${f(y[0]!)}`;
  for (let i = 0; i + 1 < y.length; i++) {
    const third = step / 3;
    line +=
      ` C${f(x(i) + third)} ${f(y[i]! + tangents[i]! * third)}` +
      ` ${f(x(i + 1) - third)} ${f(y[i + 1]! - tangents[i + 1]! * third)}` +
      ` ${f(x(i + 1))} ${f(y[i + 1]!)}`;
  }
  return { line, area: `${line} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z` };
}
