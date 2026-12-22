/**
 * Drift's rules: pure, no browser. Stones of three to five cells sink into an 8 x 13 basin; a
 * full row lifts away. A move is a placement: which turn of the coming stone, and which column,
 * dropped straight from the top. The game animates the same placement, so there is one copy of
 * the rules. When the coming stone has no room, a wave clears the basin and play goes on.
 */
import type { Rng } from '../kit/rng';
import type { GameModel, Status, Tier } from '../model';

export const W = 8;
export const H = 13;
const STONES = 12;
/** Stones the bag holds at tiers 1 and 2: the easy ones. */
const EASY = 6;

type Cell = readonly [number, number];
/** Twelve stones of our own: two of three cells, five of four, five of five. Ids are 1-based. */
const SHAPES: readonly (readonly Cell[])[] = [
  [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
  ],
  [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0, 2],
  ],
  [
    [0, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
    [1, 3],
  ],
  [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, 2],
    [1, 3],
  ],
];

export interface Orient {
  readonly cells: readonly Cell[];
  readonly w: number;
  readonly h: number;
}

function normalise(cells: readonly Cell[]): Orient {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  const out = cells
    .map((c): Cell => [c[0] - minX, c[1] - minY])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return {
    cells: out,
    w: Math.max(...out.map((c) => c[0])) + 1,
    h: Math.max(...out.map((c) => c[1])) + 1,
  };
}

/** Every distinct turn of every stone (clockwise from the drawn one), indexed by stone id. */
export const ORIENTS: readonly (readonly Orient[])[] = [
  [],
  ...SHAPES.map((shape) => {
    const seen = new Set<string>();
    const out: Orient[] = [];
    let cells = shape;
    for (let r = 0; r < 4; r++) {
      const o = normalise(cells);
      const key = o.cells.join('|');
      if (!seen.has(key)) {
        seen.add(key);
        out.push(o);
      }
      cells = cells.map((c): Cell => [-c[1], c[0]]); // a quarter turn clockwise
    }
    return out;
  }),
];

export interface Move {
  /** Which turn of the coming stone (index into ORIENTS[stone]). */
  readonly o: number;
  /** The column of the stone's left edge. */
  readonly c: number;
}

export interface State {
  readonly tier: Tier;
  /** 0 empty, else the stone id (1..12). Row 0 is the top. */
  readonly grid: Uint8Array;
  /** The stone coming down, and the one waiting on the shore. */
  readonly cur: number;
  readonly next: number;
  readonly bag: readonly number[];
  readonly lifted: number;
  readonly placed: number;
  /** Stones since the last four rows lifted (what adapts the pace). */
  readonly block: number;
}

/** Fall speed in ms per cell, by tier (tier 0, the first board, is the gentlest). */
export const FALL_MS = [1100, 1100, 1000, 900, 800, 700] as const;
export const MAX_TIER = FALL_MS.length - 1;
export const fallMs = (tier: Tier): number =>
  FALL_MS[Math.min(MAX_TIER, Math.max(0, tier))] as number;

const empty = (): Uint8Array => new Uint8Array(W * H);

const fits = (grid: Uint8Array, o: Orient, col: number, row: number): boolean => {
  if (col < 0 || col + o.w > W || row < 0 || row + o.h > H) return false;
  for (const [x, y] of o.cells) if (grid[(row + y) * W + col + x]) return false;
  return true;
};

/** The row a stone rests on when dropped straight down; -1 when it has no room to start. */
export function landing(grid: Uint8Array, o: Orient, col: number): number {
  if (!fits(grid, o, col, 0)) return -1;
  let row = 0;
  while (fits(grid, o, col, row + 1)) row++;
  return row;
}

export const orientsOf = (stone: number): readonly Orient[] => ORIENTS[stone] as readonly Orient[];

function draw(rng: Rng, tier: Tier, bag: readonly number[]): { stone: number; bag: number[] } {
  let b = bag.slice();
  if (!b.length) {
    const top = tier <= 2 ? EASY : STONES;
    b = rng.shuffle(Array.from({ length: top }, (_, i) => i + 1));
  }
  return { stone: b.pop() as number, bag: b };
}

/** Where a stone settles and which rows it completes. A pure helper the game also draws from. */
export function drop(
  grid: Uint8Array,
  stone: number,
  m: Move,
): { placed: Uint8Array; row: number; full: number[]; after: Uint8Array } | null {
  const o = orientsOf(stone)[m.o];
  if (!o) return null;
  const row = landing(grid, o, m.c);
  if (row < 0) return null;
  const placed = grid.slice();
  for (const [x, y] of o.cells) placed[(row + y) * W + m.c + x] = stone;
  const full: number[] = [];
  for (let y = 0; y < H; y++) {
    let all = true;
    for (let x = 0; x < W; x++) if (!placed[y * W + x]) all = false;
    if (all) full.push(y);
  }
  const after = empty();
  let to = H - 1;
  for (let y = H - 1; y >= 0; y--) {
    if (full.includes(y)) continue;
    after.set(placed.subarray(y * W, y * W + W), to * W);
    to--;
  }
  return { placed, row, full, after };
}

export function moves(s: State): Move[] {
  const out: Move[] = [];
  orientsOf(s.cur).forEach((o, oi) => {
    for (let c = 0; c + o.w <= W; c++) if (landing(s.grid, o, c) >= 0) out.push({ o: oi, c });
  });
  return out;
}

const status = (s: State): Status => (moves(s).length ? 'playing' : 'stuck');

/** Aggregate height, holes and bumpiness: what a careful player keeps low. */
function surface(grid: Uint8Array): { height: number; holes: number; bumps: number } {
  let height = 0;
  let holes = 0;
  let bumps = 0;
  let prev = -1;
  for (let x = 0; x < W; x++) {
    let top = H;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x]) {
        top = y;
        break;
      }
    }
    height += H - top;
    for (let y = top + 1; y < H; y++) if (!grid[y * W + x]) holes++;
    if (prev >= 0) bumps += Math.abs(prev - (H - top));
    prev = H - top;
  }
  return { height, holes, bumps };
}

export function nextTier(
  current: Tier,
  last: { moves: number; optimal: number; hints: number },
): Tier {
  if (last.hints === 0 && last.moves <= last.optimal * 2) return Math.min(MAX_TIER, current + 1);
  if (last.hints >= 2 || last.moves > last.optimal * 4) return Math.max(1, current - 1);
  return current;
}

export function generate(rng: Rng, tier: Tier): State {
  const grid = empty();
  let cur: number;
  let bag: number[] = [];
  if (tier <= 0) {
    // The first board: a row missing four cells, and a bar of four coming to fill them.
    for (const x of [0, 1, 2, 7]) grid[(H - 1) * W + x] = 3;
    cur = 3;
  } else {
    ({ stone: cur, bag } = draw(rng, tier, bag));
  }
  const d = draw(rng, tier, bag);
  return { tier, grid, cur, next: d.stone, bag: d.bag, lifted: 0, placed: 0, block: 0 };
}

export function apply(s: State, m: Move, rng: Rng): State {
  const r = drop(s.grid, s.cur, m);
  if (!r) return s;
  const lifted = s.lifted + r.full.length;
  let tier = s.tier;
  let block = s.block + 1;
  if (Math.floor(lifted / 4) > Math.floor(s.lifted / 4)) {
    tier = nextTier(Math.max(1, tier), { moves: block, optimal: 8, hints: 0 });
    block = 0;
  }
  const d = draw(rng, tier, s.bag);
  return {
    tier,
    grid: r.after,
    cur: s.next,
    next: d.stone,
    bag: d.bag,
    lifted,
    placed: s.placed + 1,
    block,
  };
}

export const model: GameModel<State, Move> = {
  maxTier: MAX_TIER,
  generate,
  moves,
  apply,
  status,
  // The wave: the basin clears, the pace eases a notch, and the stones keep coming.
  wash: (s, rng) => {
    const tier = Math.max(1, s.tier - 1);
    const d = draw(rng, tier, s.bag);
    return { ...s, tier, grid: empty(), cur: s.next, next: d.stone, bag: d.bag, block: 0 };
  },
  value: (s) => {
    const { height, holes, bumps } = surface(s.grid);
    return -(height + 4 * holes + bumps);
  },
  // Rows lifted, with a little for each stone settled (so a first board always moves on).
  progress: (s) => s.lifted + s.placed * 0.02,
  hint: (s) => {
    let pick: Move | null = null;
    let top = -Infinity;
    for (const m of moves(s)) {
      const r = drop(s.grid, s.cur, m);
      if (!r) continue;
      const { height, holes, bumps } = surface(r.after);
      const v = -(height + 4 * holes + bumps);
      if (v > top) {
        top = v;
        pick = m;
      }
    }
    return pick;
  },
  nextTier,
  // The habit: every stone down the left edge, never turned.
  rote: (s) => moves(s).find((m) => m.o === 0) ?? moves(s)[0] ?? null,
  skillsOn: (tier) => (tier <= 0 ? 1 : tier === 1 ? 2 : 3),
  invariants: (s) => {
    for (const v of s.grid) if (v > STONES) return 'a stone id is out of range';
    return s.grid.length === W * H ? null : 'the basin changed size';
  },
  hash: (s) => `${s.tier}:${s.cur}:${s.next}:${s.lifted}:${s.placed}:${s.grid.join('')}`,
  endless: true,
};
