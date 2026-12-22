/**
 * Current's rules: pure, no browser. A board is a grid of tiles; each tile is a bitmask of the
 * sides its channel opens on. Water starts at the spring and flows through matching openings.
 * Reef walls sit between some tiles and stop the water. Boards are dealt so they can be solved by
 * reasoning alone (see solve.ts): every tile can be settled with no guessing.
 */
import type { Rng } from '../kit/rng';
import type { BoardStats, GameModel, Status, Tier } from '../model';
import {
  DIRS,
  E,
  N,
  S,
  W,
  domainOf,
  UNSOLVABLE,
  gradeOf,
  opposite,
  propagate,
  rotate,
} from './solve';

export { E, N, S, W, opposite, rotate };

export interface State {
  readonly size: number;
  readonly tier: Tier;
  /** The solved orientation of every tile (what the board was built from). */
  readonly solution: Uint8Array;
  /** What the person sees and turns. */
  readonly tiles: Uint8Array;
  /** 1 where the person pinned the tile: it cannot be turned until it is unpinned. */
  readonly locked: Uint8Array;
  /** Per tile, the sides with a reef wall (both tiles of a wall carry it). */
  readonly walls: Uint8Array;
  /** Index of the spring tile. */
  readonly spring: number;
}

export type Move =
  | { readonly k: 'turn'; readonly i: number }
  | { readonly k: 'lock'; readonly i: number }
  | { readonly k: 'unlock'; readonly i: number };

export interface Flow {
  /** 1 where water has arrived. */
  readonly reached: Uint8Array;
  /** Steps from the spring (-1 where the water has not arrived). */
  readonly depth: Int16Array;
}

/** Board sizes by tier: 3 (the first), 4, 5, 5, 6, 7, 7. */
const SIZES = [3, 4, 5, 5, 6, 7, 7];
/** The share of the dry edges between tiles that start with a reef wall, by tier. */
const WALL_SHARE = [0, 0.6, 0.45, 0.1, 0.15, 0.1, 0.05];
export const MAX_TIER = SIZES.length - 1;
export const boardSize = (tier: number): number =>
  SIZES[Math.min(Math.max(tier, 0), MAX_TIER)] as number;

/** The longest chain of clues a board of this tier must need (from tier 3, more than a glance). */
const MIN_CHAIN = [1, 1, 1, 4, 5, 5, 6];
export const minGrade = (tier: Tier): number =>
  MIN_CHAIN[Math.min(Math.max(tier, 0), MAX_TIER)] as number;

/** The centre tile; for an even size, the one up and left of centre. */
export const springOf = (size: number): number => {
  const mid = Math.floor((size - 1) / 2);
  return mid * size + mid;
};

/** Does turning this tile ever change it? (A cross never; a straight has two shapes.) */
export const turnable = (mask: number): boolean => rotate(mask) !== mask;

const neighbour = (size: number, i: number, k: number): number => {
  const d = DIRS[k] as { dr: number; dc: number };
  const r = Math.floor(i / size) + d.dr;
  const c = (i % size) + d.dc;
  return r < 0 || c < 0 || r >= size || c >= size ? -1 : r * size + c;
};

/** The edges of the solution that are closed between two tiles (where a wall can go). */
function closedEdges(size: number, solution: Uint8Array): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < size * size; i++) {
    for (const k of [1, 2]) {
      // E and S only: each edge once
      const j = neighbour(size, i, k);
      if (j < 0) continue;
      const bit = (DIRS[k] as { bit: number }).bit;
      if (!((solution[i] as number) & bit)) out.push([i, k]);
    }
  }
  return out;
}

function wall(walls: Uint8Array, size: number, i: number, k: number): void {
  const j = neighbour(size, i, k);
  const bit = (DIRS[k] as { bit: number }).bit;
  walls[i] = (walls[i] as number) | bit;
  walls[j] = (walls[j] as number) | opposite(bit);
}

/** A random spanning tree grown from the spring (randomized Prim): every tile's openings. */
function tree(rng: Rng, size: number, spring: number): Uint8Array {
  const count = size * size;
  const solution = new Uint8Array(count);
  const inTree = new Uint8Array(count);
  inTree[spring] = 1;
  const frontier: [number, number, number][] = []; // [from, to, bit]
  const addEdges = (cell: number): void => {
    for (let k = 0; k < 4; k++) {
      const to = neighbour(size, cell, k);
      if (to >= 0 && !inTree[to]) frontier.push([cell, to, (DIRS[k] as { bit: number }).bit]);
    }
  };
  addEdges(spring);
  while (frontier.length) {
    const k = rng.int(frontier.length);
    const edge = frontier[k] as [number, number, number];
    frontier[k] = frontier[frontier.length - 1] as [number, number, number];
    frontier.pop();
    const [from, to, bit] = edge;
    if (inTree[to]) continue;
    inTree[to] = 1;
    solution[from] = (solution[from] as number) | bit;
    solution[to] = (solution[to] as number) | opposite(bit);
    addEdges(to);
  }
  return solution;
}

/** How many tiles are not in their solved orientation. */
function off(solution: Uint8Array, tiles: Uint8Array): number {
  let n = 0;
  for (const [i, tile] of tiles.entries()) if (tile !== solution[i]) n++;
  return n;
}

/** Where the water is: a breadth-first walk from the spring through matching openings. */
export function flow(board: Pick<State, 'size' | 'tiles' | 'spring' | 'walls'>): Flow {
  const { size, tiles, walls } = board;
  const reached = new Uint8Array(size * size);
  const depth = new Int16Array(size * size).fill(-1);
  const queue: number[] = [board.spring];
  reached[board.spring] = 1;
  depth[board.spring] = 0;
  for (const cell of queue) {
    const mask = tiles[cell] ?? 0;
    for (let k = 0; k < 4; k++) {
      const bit = (DIRS[k] as { bit: number }).bit;
      if (!(mask & bit) || (walls[cell] as number) & bit) continue;
      const to = neighbour(size, cell, k);
      if (to < 0 || reached[to] || !((tiles[to] ?? 0) & opposite(bit))) continue;
      reached[to] = 1;
      depth[to] = (depth[cell] as number) + 1;
      queue.push(to);
    }
  }
  return { reached, depth };
}

export function isSolved(board: Pick<State, 'size' | 'tiles' | 'spring' | 'walls'>): boolean {
  return flow(board).reached.every((v) => v === 1);
}

/** Openings that spill: a wet tile whose opening meets a wall, the border or a closed side. */
export function spills(
  board: Pick<State, 'size' | 'tiles' | 'spring' | 'walls'>,
  reached: Uint8Array,
): [number, number][] {
  const out: [number, number][] = [];
  const { size, tiles, walls } = board;
  for (let i = 0; i < size * size; i++) {
    if (!reached[i]) continue;
    for (let k = 0; k < 4; k++) {
      const bit = (DIRS[k] as { bit: number }).bit;
      if (!((tiles[i] as number) & bit)) continue;
      const j = neighbour(size, i, k);
      if (j < 0 || (walls[i] as number) & bit || !((tiles[j] as number) & opposite(bit)))
        out.push([i, k]);
    }
  }
  return out;
}

/** Locked tiles that close a loop among themselves (their ring is shown, nothing else is told). */
export function lockedLoops(
  board: Pick<State, 'size' | 'tiles' | 'locked' | 'walls'>,
): Set<number> {
  const { size, tiles, locked, walls } = board;
  const parent = Array.from({ length: size * size }, (_, i) => i);
  const find = (a: number): number => {
    let x = a;
    while (parent[x] !== x) x = parent[x] as number;
    return x;
  };
  const ring = new Set<number>();
  const edges: [number, number][] = [];
  for (let i = 0; i < size * size; i++) {
    if (!locked[i]) continue;
    for (const k of [1, 2]) {
      const j = neighbour(size, i, k);
      const bit = (DIRS[k] as { bit: number }).bit;
      if (j < 0 || !locked[j] || (walls[i] as number) & bit) continue;
      if ((tiles[i] as number) & bit && (tiles[j] as number) & opposite(bit)) edges.push([i, j]);
    }
  }
  for (const [a, b] of edges) {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) {
      ring.add(a);
      ring.add(b);
    } else parent[ra] = rb;
  }
  if (!ring.size) return ring;
  // Mark the whole loop: every locked tile in a group that holds a loop edge.
  const groups = new Set([...ring].map(find));
  for (let i = 0; i < size * size; i++) if (locked[i] && groups.has(find(i))) ring.add(i);
  return ring;
}

function scramble(
  rng: Rng,
  solution: Uint8Array,
  tiles: Uint8Array,
  size: number,
  walls: Uint8Array,
  spring: number,
): void {
  const count = size * size;
  const board = { size, tiles, spring, walls };
  for (let attempt = 0; attempt < 20; attempt++) {
    for (let i = 0; i < count; i++) {
      let m = solution[i] as number;
      for (let n = rng.int(4); n > 0; n--) m = rotate(m);
      tiles[i] = m;
    }
    if (off(solution, tiles) * 2 >= count && !isSolved(board)) return;
  }
  // Rare (small boards, many symmetric tiles): turn tiles that can change until it is scrambled.
  for (let i = 0; i < count && (off(solution, tiles) * 2 < count || isSolved(board)); i++) {
    if (turnable(solution[i] as number)) tiles[i] = rotate(solution[i] as number);
  }
}

/** The first board: three by three, every tile set in place but one, and one turn finishes it. */
function tutorial(rng: Rng): State {
  const size = 3;
  const spring = springOf(size);
  const solution = tree(rng, size, spring);
  const walls = new Uint8Array(size * size);
  const tiles = solution.slice();
  const locked = new Uint8Array(size * size).fill(1);
  // Always the tile to the right of the spring (an edge tile, so never a cross): the same place
  // every time, so the first board can be taught and tested with the same gesture.
  const pick = spring + 1;
  let m = solution[pick] as number;
  for (let n = 0; n < 3; n++) m = rotate(m); // three turns round: one more finishes it
  tiles[pick] = m;
  locked[pick] = 0;
  return { size, tier: 0, solution, tiles, locked, walls, spring };
}

export function generate(rng: Rng, tier: Tier): State {
  if (tier <= 0) return tutorial(rng);
  const size = boardSize(tier);
  const spring = springOf(size);
  const need = minGrade(tier);
  let kept: State | null = null;
  for (let attempt = 0; attempt < 80; attempt++) {
    const solution = tree(rng, size, spring);
    const walls = new Uint8Array(size * size);
    const edges = rng.shuffle(closedEdges(size, solution));
    let used = Math.floor(edges.length * (WALL_SHARE[tier] as number));
    for (let n = 0; n < used; n++) {
      const [i, k] = edges[n] as [number, number];
      wall(walls, size, i, k);
    }
    const tiles = new Uint8Array(size * size);
    scramble(rng, solution, tiles, size, walls, spring);
    // Add walls where the reasoning stalls, until the board can be solved with no guessing.
    let g = gradeOf(size, tiles, walls, null);
    while (g === UNSOLVABLE && used < edges.length) {
      const batch = Math.max(1, Math.ceil((edges.length - used) / 6));
      for (let n = 0; n < batch && used < edges.length; n++, used++) {
        const [i, k] = edges[used] as [number, number];
        wall(walls, size, i, k);
      }
      g = gradeOf(size, tiles, walls, null);
    }
    const state: State = {
      size,
      tier,
      solution,
      tiles,
      locked: new Uint8Array(size * size),
      walls,
      spring,
    };
    kept = state;
    if (g >= need && g < UNSOLVABLE) return state;
  }
  return kept as State;
}

const matched = (s: Pick<State, 'size' | 'tiles' | 'walls'>, i: number): boolean => {
  for (let k = 0; k < 4; k++) {
    const bit = (DIRS[k] as { bit: number }).bit;
    if (!((s.tiles[i] as number) & bit)) continue;
    const j = neighbour(s.size, i, k);
    if (j < 0 || (s.walls[i] as number) & bit || !((s.tiles[j] as number) & opposite(bit)))
      return false;
  }
  return true;
};

function valueOf(s: State): number {
  const { reached } = flow(s);
  let wet = 0;
  let content = 0;
  for (let i = 0; i < s.tiles.length; i++) {
    if (reached[i]) wet++;
    if (matched(s, i)) content++;
  }
  return wet + 0.25 * content;
}

/** The moves that finish the board by reasoning alone, or null if the facts do not allow it. */
function solveMoves(s: State): Move[] | null {
  const r = propagate(s.size, s.tiles, s.walls, s.locked);
  if (!r?.done) return null;
  const out: Move[] = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const want = r.masks[i] as number;
    let m = s.tiles[i] as number;
    let turns = 0;
    while (m !== want && turns < 4) {
      m = rotate(m);
      turns++;
    }
    if (m !== want || (turns > 0 && s.locked[i])) return null;
    for (let t = 0; t < turns; t++) out.push({ k: 'turn', i });
  }
  return out;
}

/** A tile the reasoning settles, that is turned wrong, easiest deductions first. */
function hintMove(s: State): Move | null {
  if (s.tier === 2 && !s.locked.some((v) => v)) {
    // The first time pinning shows up: one tile the walls and its neighbours already settle.
    const r = propagate(s.size, s.tiles, s.walls, null);
    if (r) {
      const edge = [...s.tiles.keys()].find(
        (i) => (r.masks[i] as number) === s.tiles[i] && matched(s, i) && onBorder(s.size, i),
      );
      const any = [...s.tiles.keys()].find((i) => (r.masks[i] as number) === s.tiles[i]);
      const pick = edge ?? any;
      if (pick !== undefined) return { k: 'lock', i: pick };
    }
  }
  for (const locks of [s.locked, null]) {
    const r = propagate(s.size, s.tiles, s.walls, locks);
    if (!r) continue;
    const wrong = [...s.tiles.keys()].filter(
      (i) => (r.masks[i] as number) >= 0 && r.masks[i] !== s.tiles[i],
    );
    const free = wrong.find((i) => !s.locked[i]);
    if (free !== undefined) return { k: 'turn', i: free };
    const stuck = wrong[0];
    if (stuck !== undefined) return { k: 'unlock', i: stuck };
  }
  return null;
}

const onBorder = (size: number, i: number): boolean =>
  i % size === 0 || i % size === size - 1 || i < size || i >= size * (size - 1);

export const model: GameModel<State, Move> = {
  maxTier: MAX_TIER,
  generate,
  moves(s) {
    const out: Move[] = [];
    for (let i = 0; i < s.tiles.length; i++) {
      if (!s.locked[i] && turnable(s.tiles[i] as number)) out.push({ k: 'turn', i });
    }
    if (!out.length && !isSolved(s)) {
      for (let i = 0; i < s.tiles.length; i++) if (s.locked[i]) out.push({ k: 'unlock', i });
    }
    return out;
  },
  apply(s, m) {
    if (m.k === 'turn') {
      if (s.locked[m.i] || !turnable(s.tiles[m.i] as number)) return s;
      const tiles = s.tiles.slice();
      tiles[m.i] = rotate(tiles[m.i] as number);
      return { ...s, tiles };
    }
    const locked = s.locked.slice();
    locked[m.i] = m.k === 'lock' ? 1 : 0;
    return { ...s, locked };
  },
  status: (s): Status => (isSolved(s) ? 'solved' : 'playing'),
  wash: (s) => s,
  value: valueOf,
  progress: (s) => flow(s).reached.reduce((a, b) => a + b, 0) / s.tiles.length,
  hint: hintMove,
  solve: solveMoves,
  nextTier(current, last: BoardStats) {
    if (last.hints >= 2 || last.moves > 5 * Math.max(1, last.optimal))
      return Math.max(1, current - 1);
    if (last.hints === 0 && last.moves <= 2 * Math.max(1, last.optimal))
      return Math.min(MAX_TIER, current + 1);
    return current;
  },
  rote: (s, i) => {
    const legal = model.moves(s);
    return legal.length ? (legal[i % legal.length] as Move) : null;
  },
  skillsOn: (tier) => Math.min(4, tier + 1),
  invariants(s) {
    for (let i = 0; i < s.tiles.length; i++) {
      if (!(domainOf(s.solution[i] as number) & (1 << (s.tiles[i] as number))))
        return 'a tile changed shape';
      for (let k = 0; k < 4; k++) {
        const bit = (DIRS[k] as { bit: number }).bit;
        if (!((s.walls[i] as number) & bit)) continue;
        const j = neighbour(s.size, i, k);
        if (j < 0 || !((s.walls[j] as number) & opposite(bit))) return 'a wall is on one side only';
        if ((s.solution[i] as number) & bit) return 'a wall on an open edge';
      }
    }
    return null;
  },
  hash: (s) => `${[...s.tiles].join('.')}|${[...s.locked].join('')}`,
  grade: (s) => gradeOf(s.size, s.tiles, s.walls, s.locked.some((v) => v) ? s.locked : null),
  minGrade,
};
