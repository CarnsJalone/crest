/**
 * Cove's rules: pure, no browser. A rock pool (cells on a grid) and the stones that fill it
 * exactly, each lying on the shore turned (and, from tier 3, flipped) at random. Any exact
 * cover is a win; the board is dealt from one, so one always exists.
 */
import type { Rng } from '../kit/rng';
import type { GameModel, Status, Tier } from '../model';

export type Cell = readonly [number, number];

export interface Stone {
  /** The cells as dealt, before any turn or flip. */
  readonly base: readonly Cell[];
  /** Quarter turns clockwise, 0..3. */
  readonly rot: number;
  readonly flip: 0 | 1;
  /** Top-left of the turned stone on the pool, as y * w + x; -1 while it lies on the shore. */
  readonly at: number;
}

export interface Placement {
  readonly stone: number;
  readonly rot: number;
  readonly flip: 0 | 1;
  readonly x: number;
  readonly y: number;
}

export interface State {
  readonly tier: Tier;
  readonly w: number;
  readonly h: number;
  /** 1 where the pool has water room. */
  readonly pool: Uint8Array;
  readonly stones: readonly Stone[];
  /** The deal's own cover (one of possibly many). */
  readonly solution: readonly Placement[];
}

export type Move =
  | { readonly k: 'turn'; readonly i: number }
  | { readonly k: 'flip'; readonly i: number }
  | { readonly k: 'place'; readonly i: number; readonly x: number; readonly y: number }
  | { readonly k: 'remove'; readonly i: number };

/** Pool size and stone count by tier; tier 0 is the first pool. */
const TIERS: readonly { cells: number; stones: number; w: number; h: number }[] = [
  { cells: 6, stones: 2, w: 3, h: 2 },
  { cells: 12, stones: 3, w: 3, h: 4 },
  { cells: 17, stones: 5, w: 5, h: 5 },
  { cells: 22, stones: 6, w: 6, h: 6 },
  { cells: 26, stones: 7, w: 6, h: 6 },
  { cells: 31, stones: 8, w: 6, h: 7 },
];
export const MAX_TIER = TIERS.length - 1;
/** From this tier on, stones lie flipped as well as turned. */
export const FLIP_TIER = 2;

const norm = (cells: readonly Cell[]): Cell[] => {
  const mx = Math.min(...cells.map((c) => c[0]));
  const my = Math.min(...cells.map((c) => c[1]));
  return cells.map((c): Cell => [c[0] - mx, c[1] - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
};

/** The cells of a stone with `rot` quarter turns and `flip`, moved to the top-left corner. */
export function shape(base: readonly Cell[], rot: number, flip: number): Cell[] {
  let cells = flip ? base.map((c): Cell => [-c[0], c[1]]) : base;
  for (let r = 0; r < rot; r++) cells = cells.map((c): Cell => [-c[1], c[0]]);
  return norm(cells);
}

/** A stone is never changed once made (a turn makes a new one), so its cells are worked out once. */
const CELLS = new WeakMap<Stone, Cell[]>();
export const cellsOfStone = (s: Stone): Cell[] => {
  let cells = CELLS.get(s);
  if (!cells) {
    cells = shape(s.base, s.rot, s.flip);
    CELLS.set(s, cells);
  }
  return cells;
};
export const sizeOf = (cells: readonly Cell[]): { w: number; h: number } => ({
  w: Math.max(...cells.map((c) => c[0])) + 1,
  h: Math.max(...cells.map((c) => c[1])) + 1,
});

/** Which pool cells are taken, by stone index (-1 for free, -2 for no pool). */
export function occupancy(s: State, except = -1): Int8Array {
  const o = new Int8Array(s.w * s.h).fill(-1);
  s.pool.forEach((p, i) => {
    if (!p) o[i] = -2;
  });
  s.stones.forEach((st, i) => {
    if (st.at < 0 || i === except) return;
    const bx = st.at % s.w;
    const by = Math.floor(st.at / s.w);
    for (const [x, y] of cellsOfStone(st)) o[(by + y) * s.w + bx + x] = i;
  });
  return o;
}

const fitsAt = (
  s: State,
  occ: Int8Array,
  cells: readonly Cell[],
  x: number,
  y: number,
): boolean => {
  for (const [cx, cy] of cells) {
    const px = x + cx;
    const py = y + cy;
    if (px < 0 || py < 0 || px >= s.w || py >= s.h || occ[py * s.w + px] !== -1) return false;
  }
  return true;
};

/** Can stone `i` (as it lies now) go with its top-left at (x, y)? Its own cells do not block it. */
export const canPlace = (s: State, i: number, x: number, y: number): boolean =>
  fitsAt(s, occupancy(s, i), cellsOfStone(s.stones[i] as Stone), x, y);

const unplaced = (s: State): number[] => s.stones.flatMap((st, i) => (st.at < 0 ? [i] : []));

// ---- dealing ----------------------------------------------------------------------------------

function growRegion(rng: Rng, w: number, h: number, n: number): Uint8Array | null {
  const pool = new Uint8Array(w * h);
  const start = Math.floor(h / 2) * w + Math.floor(w / 2);
  pool[start] = 1;
  let count = 1;
  while (count < n) {
    const edge: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      if (pool[i]) continue;
      const x = i % w;
      const y = Math.floor(i / w);
      if (
        (x > 0 && pool[i - 1]) ||
        (x < w - 1 && pool[i + 1]) ||
        (y > 0 && pool[i - w]) ||
        (y < h - 1 && pool[i + w])
      )
        edge.push(i);
    }
    if (!edge.length) return null;
    pool[rng.pick(edge)] = 1;
    count++;
  }
  // No holes: every cell outside the pool must reach the edge of the box.
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    const x = i % w;
    const y = Math.floor(i / w);
    if (!pool[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) {
      seen[i] = 1;
      stack.push(i);
    }
  }
  while (stack.length) {
    const i = stack.pop() as number;
    const x = i % w;
    const y = Math.floor(i / w);
    for (const j of [
      x > 0 ? i - 1 : -1,
      x < w - 1 ? i + 1 : -1,
      y > 0 ? i - w : -1,
      y < h - 1 ? i + w : -1,
    ]) {
      if (j >= 0 && !pool[j] && !seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  for (let i = 0; i < pool.length; i++) if (!pool[i] && !seen[i]) return null;
  return pool;
}

/** Cut the pool into connected stones of three to five cells (null if the cut does not close). */
function partition(rng: Rng, pool: Uint8Array, w: number, h: number, k: number): number[][] | null {
  const cells = [...pool.keys()].filter((i) => pool[i]);
  const sizes = new Array<number>(k).fill(3);
  let extra = cells.length - 3 * k;
  if (extra < 0 || extra > 2 * k) return null;
  while (extra > 0) {
    const j = rng.int(k);
    if ((sizes[j] as number) < 5) {
      sizes[j] = (sizes[j] as number) + 1;
      extra--;
    }
  }
  const owner = new Int8Array(w * h).fill(-1);
  const parts: number[][] = [];
  for (const c of rng.shuffle(cells.slice()).slice(0, k)) {
    owner[c] = parts.length;
    parts.push([c]);
  }
  if (parts.length < k) return null;
  const near = (i: number): number[] => {
    const x = i % w;
    const y = Math.floor(i / w);
    return [
      x > 0 ? i - 1 : -1,
      x < w - 1 ? i + 1 : -1,
      y > 0 ? i - w : -1,
      y < h - 1 ? i + w : -1,
    ].filter((j) => j >= 0);
  };
  for (let guard = 0; guard < 400; guard++) {
    const open = parts
      .map((p, j) => j)
      .filter((j) => (parts[j] as number[]).length < (sizes[j] as number));
    if (!open.length) break;
    const j = rng.pick(open);
    const part = parts[j] as number[];
    const free = [...new Set(part.flatMap(near))].filter(
      (c) => pool[c] && (owner[c] as number) < 0,
    );
    if (!free.length) return null;
    const c = rng.pick(free);
    owner[c] = j;
    part.push(c);
  }
  return parts.every((p, j) => p.length === sizes[j]) &&
    cells.every((c) => (owner[c] as number) >= 0)
    ? parts
    : null;
}

const FIRST_POOL = (): { pool: Uint8Array; parts: number[][]; w: number; h: number } => ({
  pool: new Uint8Array(6).fill(1),
  parts: [
    [0, 1, 2],
    [3, 4, 5],
  ],
  w: 3,
  h: 2,
});

export function generate(rng: Rng, tier: Tier): State {
  const t = Math.min(MAX_TIER, Math.max(0, tier));
  const cfg = TIERS[t] as (typeof TIERS)[number];
  let deal: { pool: Uint8Array; parts: number[][]; w: number; h: number } | null = null;
  if (t === 0) deal = FIRST_POOL();
  else if (t === 1) {
    const pool = new Uint8Array(cfg.w * cfg.h).fill(1);
    for (let i = 0; i < 50 && !deal; i++) {
      const parts = partition(rng, pool, cfg.w, cfg.h, cfg.stones);
      if (parts) deal = { pool, parts, w: cfg.w, h: cfg.h };
    }
  } else {
    let n = cfg.cells;
    for (let tries = 0; tries < 60 && !deal; tries++) {
      if (tries === 40) n -= 1; // rather a smaller pool than none
      const pool = growRegion(rng, cfg.w, cfg.h, n);
      if (!pool) continue;
      // The same pool is cut again and again: most cuts close.
      for (let cut = 0; cut < 40 && !deal; cut++) {
        const parts = partition(rng, pool, cfg.w, cfg.h, cfg.stones);
        if (parts) deal = { pool, parts, w: cfg.w, h: cfg.h };
      }
    }
  }
  // A deal that would not close (rare at the top): the next tier down, never a blank pool.
  if (!deal && t > 1) return generate(rng, t - 1);
  deal ??= FIRST_POOL();
  const { pool, parts, w, h } = deal;
  const flips = t >= FLIP_TIER;
  const solution: Placement[] = [];
  const stones: Stone[] = parts.map((part, i) => {
    const xs = part.map((c) => c % w);
    const ys = part.map((c) => Math.floor(c / w));
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const base = norm(part.map((c): Cell => [(c % w) - x0, Math.floor(c / w) - y0]));
    solution.push({ stone: i, rot: 0, flip: 0, x: x0, y: y0 });
    // Lying on the shore: turned (and flipped) at random.
    const rot = t === 0 ? 0 : rng.int(4);
    const flip = flips ? (rng.int(2) as 0 | 1) : 0;
    return { base, rot, flip, at: -1 };
  });
  let s: State = { tier: t, w, h, pool, stones, solution };
  if (t === 0) {
    // One stone is already in; one is left to set.
    const st = s.stones[0] as Stone;
    s = {
      ...s,
      stones: [
        { ...st, at: (s.solution[0] as Placement).y * w + (s.solution[0] as Placement).x },
        s.stones[1] as Stone,
      ],
    };
  }
  return s;
}

// ---- moves ------------------------------------------------------------------------------------

const turned = (st: Stone): Stone => ({ ...st, rot: (st.rot + 1) % 4 });

interface Orientation {
  readonly rot: number;
  readonly flip: 0 | 1;
  readonly cells: Cell[];
}

/**
 * A stone's shape never changes, only how it lies, so its distinct orientations are worked out once
 * per stone (keyed by its `base`, which every turned or set copy of the stone shares). The search
 * and the quality bots ask for them millions of times; rebuilding them each time was most of
 * Cove's cost (.rnd/17). Callers must not change what they get back.
 */
const ORIENTATIONS = new WeakMap<readonly Cell[], readonly [Orientation[], Orientation[]]>();

function buildOrientations(base: readonly Cell[], flips: boolean): Orientation[] {
  const seen = new Set<string>();
  const out: Orientation[] = [];
  for (const flip of flips ? ([0, 1] as const) : ([0] as const)) {
    for (let rot = 0; rot < 4; rot++) {
      const cells = shape(base, rot, flip);
      const key = cells.join('|');
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ rot, flip, cells });
      }
    }
  }
  return out;
}

/** Every (rot, flip) of a stone that gives a different shape. */
function orientations(st: Stone, flips: boolean): readonly Orientation[] {
  let both = ORIENTATIONS.get(st.base);
  if (!both) {
    both = [buildOrientations(st.base, false), buildOrientations(st.base, true)];
    ORIENTATIONS.set(st.base, both);
  }
  return both[flips ? 1 : 0];
}

/** The first free cell, scanning rows, that some stone could still cover; -1 if none. */
function anchorCell(s: State, occ: Int8Array): number {
  const flips = s.tier >= FLIP_TIER;
  const open = unplaced(s);
  for (let f = 0; f < occ.length; f++) {
    if (occ[f] !== -1) continue;
    const fx = f % s.w;
    const fy = Math.floor(f / s.w);
    for (const i of open) {
      for (const o of orientations(s.stones[i] as Stone, flips)) {
        for (const [cx, cy] of o.cells) if (fitsAt(s, occ, o.cells, fx - cx, fy - cy)) return f;
      }
    }
  }
  return -1;
}

export function moves(s: State): Move[] {
  const open = unplaced(s);
  if (!open.length) return [];
  const occ = occupancy(s);
  const f = anchorCell(s, occ);
  if (f < 0) return [];
  const fx = f % s.w;
  const fy = Math.floor(f / s.w);
  const out: Move[] = [];
  for (const i of open) {
    const cells = cellsOfStone(s.stones[i] as Stone);
    for (const [cx, cy] of cells) {
      if (fitsAt(s, occ, cells, fx - cx, fy - cy))
        out.push({ k: 'place', i, x: fx - cx, y: fy - cy });
    }
    out.push({ k: 'turn', i });
    if (s.tier >= FLIP_TIER) out.push({ k: 'flip', i });
  }
  return out;
}

export function apply(s: State, m: Move): State {
  const stones = s.stones.slice();
  const st = stones[m.i] as Stone | undefined;
  if (!st) return s;
  if (m.k === 'remove') {
    if (st.at < 0) return s;
    stones[m.i] = { ...st, at: -1 };
  } else if (st.at >= 0 && m.k !== 'place')
    return s; // lift it off the pool first
  else if (m.k === 'turn') stones[m.i] = turned(st);
  else if (m.k === 'flip') stones[m.i] = { ...st, flip: st.flip ? 0 : 1 };
  else {
    if (!canPlace(s, m.i, m.x, m.y)) return s;
    stones[m.i] = { ...st, at: m.y * s.w + m.x };
  }
  return { ...s, stones };
}

const status = (s: State): Status => {
  if (s.stones.every((st) => st.at >= 0)) return 'solved';
  // No way left to fill the pool with what is on the shore: the stones set so far are in the way.
  return cover(s) === null ? 'stuck' : 'playing';
};

/** Free cells no stone left on the shore could ever cover, turned or flipped any way. */
function pockets(s: State): number {
  const open = unplaced(s);
  if (!open.length) return 0;
  const occ = occupancy(s);
  const flips = s.tier >= FLIP_TIER;
  const all = open.flatMap((i) => orientations(s.stones[i] as Stone, flips).map((o) => o.cells));
  let dead = 0;
  for (let f = 0; f < occ.length; f++) {
    if (occ[f] !== -1) continue;
    const fx = f % s.w;
    const fy = Math.floor(f / s.w);
    const ok = all.some((cells) =>
      cells.some(([cx, cy]) => fitsAt(s, occ, cells, fx - cx, fy - cy)),
    );
    if (!ok) dead++;
  }
  return dead;
}

const covered = (s: State): number =>
  s.stones.reduce((n, st) => n + (st.at >= 0 ? st.base.length : 0), 0);

/**
 * Answers `cover` already worked out, per pool: the answer depends only on which cells are taken
 * and which stones are left, and the bots (and the game's own status, hint and value) ask about
 * the same position again and again. The arrays are shared: callers must not change them.
 */
const COVERS = new WeakMap<Uint8Array, Map<number, Placement[] | null>>();

/** Exact cover of what is free with the stones still on the shore, as placements (or null). */
export function cover(s: State): Placement[] | null {
  const occ = occupancy(s);
  const open = unplaced(s);
  const flips = s.tier >= FLIP_TIER;
  const free = occ.reduce((n, v) => n + (v === -1 ? 1 : 0), 0);
  if (free !== open.reduce((n, i) => n + (s.stones[i] as Stone).base.length, 0)) return null;
  const out: Placement[] = [];
  // Dead ends seen before (which cells are taken, which stones are left): never search them twice.
  // The key is one number when the pool and the stones fit in 52 bits (every real pool does), which
  // is far cheaper than a string built at every step; the string is the same key for the rest.
  const numeric = occ.length + s.stones.length <= 52;
  const failed = new Set<number | string>();
  let taken = 0; // bit f is set while cell f is not free
  for (let f = 0; f < occ.length; f++) if (occ[f] !== -1) taken += 2 ** f;
  const memo = numeric
    ? (COVERS.get(s.pool) ?? COVERS.set(s.pool, new Map()).get(s.pool))
    : undefined;
  const keyOf = (left: number[]): number | string => {
    if (numeric) {
      let stones = 0;
      for (const i of left) stones += 2 ** i;
      return taken * 2 ** s.stones.length + stones;
    }
    return `${left.join('.')}|${occ.map((v) => (v === -1 ? 0 : 1)).join('')}`;
  };
  const go = (left: number[]): boolean => {
    if (!left.length) return true;
    const f = occ.indexOf(-1);
    if (f < 0) return false;
    const key = keyOf(left);
    if (failed.has(key)) return false;
    const fx = f % s.w;
    const fy = Math.floor(f / s.w);
    for (const i of left) {
      for (const o of orientations(s.stones[i] as Stone, flips)) {
        for (const [cx, cy] of o.cells) {
          const x = fx - cx;
          const y = fy - cy;
          if (!fitsAt(s, occ, o.cells, x, y)) continue;
          for (const [px, py] of o.cells) {
            const at = (y + py) * s.w + x + px;
            occ[at] = i;
            taken += 2 ** at;
          }
          out.push({ stone: i, rot: o.rot, flip: o.flip, x, y });
          if (go(left.filter((j) => j !== i))) return true;
          out.pop();
          for (const [px, py] of o.cells) {
            const at = (y + py) * s.w + x + px;
            occ[at] = -1;
            taken -= 2 ** at;
          }
        }
      }
    }
    failed.add(key);
    return false;
  };
  const rootKey = numeric ? (keyOf(open) as number) : 0;
  if (memo?.has(rootKey)) return memo.get(rootKey) as Placement[] | null;
  const found = go(open) ? out : null;
  memo?.set(rootKey, found);
  return found;
}

/** The moves that get one stone from how it lies to a placement: flip if needed, turns, then set. */
function route(st: Stone, p: Placement, i: number): Move[] {
  const goal = shape(st.base, p.rot, p.flip).join('|');
  const reach = (c: Stone): number => {
    for (let n = 0; n < 4; n++)
      if (shape(c.base, (c.rot + n) % 4, c.flip).join('|') === goal) return n;
    return -1;
  };
  const out: Move[] = [];
  let cur = st;
  let n = reach(cur);
  if (n < 0) {
    out.push({ k: 'flip', i });
    cur = { ...cur, flip: cur.flip ? 0 : 1 };
    n = reach(cur);
  }
  for (let t = 0; t < n; t++) out.push({ k: 'turn', i });
  out.push({ k: 'place', i, x: p.x, y: p.y });
  return out;
}

export function solve(s: State): Move[] | null {
  const plan = cover(s);
  if (!plan) return null;
  return plan.flatMap((p) => route(s.stones[p.stone] as Stone, p, p.stone));
}

/** A good next move: the next step of a cover; or, when the pool is blocked, take a stone back. */
function hint(s: State): Move | null {
  if (status(s) === 'solved') return null;
  const plan = solve(s);
  if (plan?.length) return plan[0] as Move;
  const placed = s.stones.map((st, i) => (st.at >= 0 ? i : -1)).filter((i) => i >= 0);
  const last = placed[placed.length - 1];
  return last === undefined ? null : { k: 'remove', i: last };
}

export const model: GameModel<State, Move> = {
  maxTier: MAX_TIER,
  generate,
  moves,
  apply: (s, m) => apply(s, m),
  status,
  // The tide takes the stones back to the shore, as they lie.
  wash: (s) => ({
    ...s,
    stones: s.stones.map((st, i) => (s.tier === 0 && i === 0 ? st : { ...st, at: -1 })),
  }),
  // Stones set, less a penalty once what is left on the shore can no longer fill the pool (and
  // more of it for every cell nothing could cover): the thing a careful player checks in their head.
  value: (s) => {
    const placed = s.stones.filter((st) => st.at >= 0).length;
    return cover(s) === null ? placed - 3 - 2 * pockets(s) : placed;
  },
  progress: (s) =>
    covered(s) /
    Math.max(
      1,
      s.pool.reduce((n, v) => n + v, 0),
    ),
  hint,
  solve,
  nextTier: (current, last) => {
    if (last.hints === 0 && last.moves <= last.optimal * 2) return Math.min(MAX_TIER, current + 1);
    if (last.hints >= 2 || last.moves > last.optimal * 4) return Math.max(1, current - 1);
    return current;
  },
  // The habit: set the first stone that goes anywhere, as it lies, scanning from the top-left.
  rote: (s) => {
    const all = moves(s);
    return all.find((m) => m.k === 'place') ?? all[0] ?? null;
  },
  skillsOn: (tier) => (tier <= 0 ? 1 : tier === 1 ? 2 : 3),
  invariants: (s) => {
    const o = new Uint8Array(s.w * s.h);
    for (const st of s.stones) {
      if (st.at < 0) continue;
      const bx = st.at % s.w;
      const by = Math.floor(st.at / s.w);
      for (const [x, y] of cellsOfStone(st)) {
        const i = (by + y) * s.w + bx + x;
        if (bx + x >= s.w || i >= o.length || !s.pool[i]) return 'a stone is out of the pool';
        if (o[i]) return 'two stones share a cell';
        o[i] = 1;
      }
    }
    return null;
  },
  hash: (s) => `${s.tier}:${s.stones.map((st) => `${st.rot}${st.flip}${st.at}`).join(',')}`,
};
