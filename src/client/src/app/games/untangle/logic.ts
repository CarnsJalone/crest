/**
 * Untangle's rules: pure, no browser. A net of ropes between cork floats, dealt tangled; drag
 * floats until no two ropes cross. Positions are in the unit square. The net is the crossings of
 * L chords of a circle (every pair crosses once), so a crossing-free layout always exists: the
 * crossing points themselves. Anyone's crossing-free layout counts as done.
 */
import type { Rng } from '../kit/rng';
import type { GameModel, Status, Tier } from '../model';

export type Pt = readonly [number, number];
export interface Move {
  readonly v: number;
  readonly x: number;
  readonly y: number;
}
export type Edge = readonly [number, number];

export interface State {
  readonly tier: Tier;
  /** Float positions, unit square. */
  readonly pts: readonly Pt[];
  readonly edges: readonly Edge[];
  /** A layout with no crossings (the dealt net's own). */
  readonly solution: readonly Pt[];
  /** Crossings the board was dealt with. */
  readonly start: number;
}

/** Lines per tier: tier 0 is the 4-float first net. */
const LINES = [0, 4, 5, 6, 7, 7];
export const MAX_TIER = LINES.length - 1;

const cross = (a: Pt, b: Pt, c: Pt): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const EPS = 1e-9;
const within = (a: Pt, b: Pt, p: Pt): boolean =>
  p[0] >= Math.min(a[0], b[0]) - EPS &&
  p[0] <= Math.max(a[0], b[0]) + EPS &&
  p[1] >= Math.min(a[1], b[1]) - EPS &&
  p[1] <= Math.max(a[1], b[1]) + EPS;

/**
 * Do the segments ab and cd cross or touch? Touching counts: a float stacked on another, or on a
 * rope, is as tangled as a crossing (and would otherwise be a way to "finish" by piling up).
 */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (
    (Math.abs(d1) < EPS && within(a, b, c)) ||
    (Math.abs(d2) < EPS && within(a, b, d)) ||
    (Math.abs(d3) < EPS && within(c, d, a)) ||
    (Math.abs(d4) < EPS && within(c, d, b))
  );
}

/** Every pair of ropes that cross, as edge indices. */
export function crossings(pts: readonly Pt[], edges: readonly Edge[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = edges[i] as Edge;
    for (let j = i + 1; j < edges.length; j++) {
      const [c, d] = edges[j] as Edge;
      if (a === c || a === d || b === c || b === d) continue;
      if (segmentsCross(pts[a] as Pt, pts[b] as Pt, pts[c] as Pt, pts[d] as Pt)) out.push([i, j]);
    }
  }
  return out;
}

export const countCrossings = (s: Pick<State, 'pts' | 'edges'>): number =>
  crossings(s.pts, s.edges).length;

/** How many crossings each float is part of. */
export function crossingsPerFloat(s: State): number[] {
  const n = s.pts.map(() => 0);
  for (const [i, j] of crossings(s.pts, s.edges)) {
    for (const e of [s.edges[i] as Edge, s.edges[j] as Edge]) {
      n[e[0]] = (n[e[0]] as number) + 1;
      n[e[1]] = (n[e[1]] as number) + 1;
    }
  }
  return n;
}

const round = (n: number): number => Math.round(n * 1000) / 1000;
const clamp = (n: number): number => Math.min(0.97, Math.max(0.03, n));

/** The first net: two ropes crossing in a plus; one float, moved left, frees them. */
function tutorial(): State {
  const pts: Pt[] = [
    [0.5, 0.25],
    [0.5, 0.75],
    [0.3, 0.5],
    [0.6, 0.5],
  ];
  const edges: Edge[] = [
    [0, 1],
    [2, 3],
  ];
  const solution: Pt[] = [pts[0] as Pt, pts[1] as Pt, pts[2] as Pt, [0.4, 0.5]];
  return { tier: 0, pts, edges, solution, start: 1 };
}

/** The crossing point of two chords (a1-a2 and b1-b2). */
function meet(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt {
  const d1x = a2[0] - a1[0];
  const d1y = a2[1] - a1[1];
  const d2x = b2[0] - b1[0];
  const d2y = b2[1] - b1[1];
  const t = ((b1[0] - a1[0]) * d2y - (b1[1] - a1[1]) * d2x) / (d1x * d2y - d1y * d2x);
  return [a1[0] + d1x * t, a1[1] + d1y * t];
}

function net(rng: Rng, lines: number, spread: number): { solution: Pt[]; edges: Edge[] } | null {
  const R = 0.46;
  const at = (a: number): Pt => [0.5 + R * Math.cos(a), 0.5 + R * Math.sin(a)];
  // 2L points round the circle; chord i joins point i to point i + L, so every pair crosses.
  const slot = Math.PI / lines;
  const angles = Array.from(
    { length: lines * 2 },
    (_, k) => (k + 0.5 + (rng.next() - 0.5) * 0.9) * slot,
  );
  for (let i = 0; i < angles.length; i++) {
    const next =
      (angles[(i + 1) % angles.length] as number) + (i + 1 === angles.length ? Math.PI * 2 : 0);
    if (next - (angles[i] as number) < 0.04) return null;
  }
  const ends: [Pt, Pt][] = [];
  for (let i = 0; i < lines; i++)
    ends.push([at(angles[i] as number), at(angles[i + lines] as number)]);
  // One float for every pair of chords.
  const id = new Map<string, number>();
  const solution: Pt[] = [];
  const along: { t: number; v: number }[][] = ends.map(() => []);
  for (let i = 0; i < lines; i++) {
    for (let j = i + 1; j < lines; j++) {
      const [a1, a2] = ends[i] as [Pt, Pt];
      const [b1, b2] = ends[j] as [Pt, Pt];
      const p = meet(a1, a2, b1, b2);
      for (const q of solution) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < spread) return null;
      const v = solution.length;
      id.set(`${i}-${j}`, v);
      solution.push([round(p[0]), round(p[1])]);
      const dxA = a2[0] - a1[0];
      const dyA = a2[1] - a1[1];
      const dxB = b2[0] - b1[0];
      const dyB = b2[1] - b1[1];
      along[i]?.push({
        t: ((p[0] - a1[0]) * dxA + (p[1] - a1[1]) * dyA) / (dxA * dxA + dyA * dyA),
        v,
      });
      along[j]?.push({
        t: ((p[0] - b1[0]) * dxB + (p[1] - b1[1]) * dyB) / (dxB * dxB + dyB * dyB),
        v,
      });
    }
  }
  const edges: Edge[] = [];
  for (const line of along) {
    line.sort((p, q) => p.t - q.t);
    for (let k = 0; k + 1 < line.length; k++)
      edges.push([(line[k] as { v: number }).v, (line[k + 1] as { v: number }).v]);
  }
  return { solution, edges };
}

export function generate(rng: Rng, tier: Tier): State {
  if (tier <= 0) return tutorial();
  const lines = LINES[Math.min(tier, MAX_TIER)] as number;
  for (let tries = 0; tries < 6000; tries++) {
    const n = net(rng, lines, tries < 400 ? 0.02 : 0.004);
    if (!n) continue;
    // Tangled: the floats go round a ring in a shuffled order (a scatter on the top tier).
    const order = rng.shuffle(n.solution.map((_, i) => i));
    const pts: Pt[] = n.solution.map(() => [0, 0]);
    order.forEach((v, k) => {
      const a = (Math.PI * 2 * k) / order.length;
      const r = tier >= MAX_TIER ? 0.18 + rng.next() * 0.26 : 0.42;
      pts[v] = [round(0.5 + r * Math.cos(a)), round(0.5 + r * Math.sin(a))];
    });
    const start = countCrossings({ pts, edges: n.edges });
    if (start >= Math.max(2, lines))
      return { tier, pts, edges: n.edges, solution: n.solution, start };
  }
  return tutorial();
}

const status = (s: State): Status => (countCrossings(s) === 0 ? 'solved' : 'playing');

export function apply(s: State, m: Move): State {
  const pts = s.pts.slice();
  pts[m.v] = [round(clamp(m.x)), round(clamp(m.y))];
  return { ...s, pts };
}

const moveFloat = (s: State, v: number, x: number, y: number): Move => ({
  v,
  x: round(clamp(x)),
  y: round(clamp(y)),
});

/** A coarse grid of places the bots may put a float (people place freely). */
const SPOTS: readonly Pt[] = [0.15, 0.38, 0.62, 0.85].flatMap((x) =>
  [0.2, 0.5, 0.8].map((y): Pt => [x, y]),
);

/** What the bots may do: take one of the three floats in the most crossings to a spot. */
export function moves(s: State): Move[] {
  const per = crossingsPerFloat(s);
  const busy = per
    .map((n, v) => ({ n, v }))
    .filter((e) => e.n > 0)
    .sort((a, b) => b.n - a.n || a.v - b.v)
    .slice(0, 3);
  return busy.flatMap(({ v }) => SPOTS.map(([x, y]) => moveFloat(s, v, x, y)));
}

/** The float in the most crossings (the later one on a tie), and the pick spot to put it. */
export function hint(s: State): Move | null {
  if (countCrossings(s) === 0) return null;
  const per = crossingsPerFloat(s);
  let v = 0;
  for (let i = 0; i < per.length; i++) if ((per[i] as number) >= (per[v] as number)) v = i;
  let pick: Move | null = null;
  let top = Infinity;
  const p = s.pts[v] as Pt;
  for (let gx = 0; gx < 12; gx++) {
    for (let gy = 0; gy < 12; gy++) {
      const m: Move = { v, x: round((gx + 0.5) / 12), y: round((gy + 0.5) / 12) };
      const c = countCrossings(apply(s, m)) + Math.hypot(m.x - p[0], m.y - p[1]) * 0.01;
      if (c < top) {
        top = c;
        pick = m;
      }
    }
  }
  return pick;
}

/** Floats to their places in the dealt net, the ones already there left alone. */
export function solve(s: State): Move[] | null {
  const out: Move[] = [];
  s.solution.forEach((p, v) => {
    const q = s.pts[v] as Pt;
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02) out.push({ v, x: p[0], y: p[1] });
  });
  return out;
}

export const model: GameModel<State, Move> = {
  maxTier: MAX_TIER,
  generate,
  moves,
  apply: (s, m) => apply(s, m),
  status,
  wash: (s) => s,
  value: (s) => -countCrossings(s),
  progress: (s) => (s.start ? 1 - Math.min(1, countCrossings(s) / s.start) : 1),
  hint,
  nextTier: (current, last) => {
    if (last.hints === 0 && last.moves <= last.optimal * 2) return Math.min(MAX_TIER, current + 1);
    if (last.hints >= 2 || last.moves > last.optimal * 4) return Math.max(1, current - 1);
    return current;
  },
  // The habit: take each float in turn to the first spot, tangled or not.
  rote: (s, i) => moveFloat(s, i % s.pts.length, (SPOTS[0] as Pt)[0], (SPOTS[0] as Pt)[1]),
  skillsOn: (tier) => (tier <= 0 ? 1 : 2),
  invariants: (s) => {
    for (const p of s.pts)
      if (!(p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1)) return 'a float left the board';
    return s.pts.length === s.solution.length ? null : 'the net changed size';
  },
  hash: (s) => `${s.tier}:${s.pts.map((p) => `${p[0]},${p[1]}`).join(';')}`,
};
