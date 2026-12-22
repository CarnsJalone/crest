/**
 * Current's rules: pure, no browser. A board is a grid of tiles; each tile is a bitmask of the
 * sides its channel opens on. Water starts at the spring and flows through matching openings.
 */
import type { Rng } from '../kit/rng';

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

export interface Board {
  readonly size: number;
  /** The solved orientation of every tile (what the board was built from). */
  readonly solution: Uint8Array;
  /** What the person sees and turns. */
  readonly tiles: Uint8Array;
  /** Index of the spring tile. */
  readonly spring: number;
}

export interface Flow {
  /** 1 where water has arrived. */
  readonly reached: Uint8Array;
  /** Steps from the spring (-1 where the water has not arrived). */
  readonly depth: Int16Array;
}

/** Board sizes by board number: 4, 5, 5, 6, 6, 7, 7, 7, ... */
const SIZES = [4, 5, 5, 6, 6, 7];
export const boardSize = (n: number): number =>
  SIZES[Math.min(Math.max(n, 0), SIZES.length - 1)] ?? 7;

/** The centre tile; for an even size, the one up and left of centre. */
export const springOf = (size: number): number => {
  const mid = Math.floor((size - 1) / 2);
  return mid * size + mid;
};

/** A quarter turn clockwise: N→E→S→W→N. */
export const rotate = (mask: number): number => ((mask << 1) | (mask >> 3)) & 15;

export const opposite = (bit: number): number =>
  bit === N ? S : bit === S ? N : bit === E ? W : E;

const DIRS: readonly { bit: number; dr: number; dc: number }[] = [
  { bit: N, dr: -1, dc: 0 },
  { bit: E, dr: 0, dc: 1 },
  { bit: S, dr: 1, dc: 0 },
  { bit: W, dr: 0, dc: -1 },
];

/** Does turning this tile ever change it? (A straight turns twice, a cross never.) */
const turns = (mask: number): number => {
  let m = rotate(mask);
  for (let n = 1; n <= 4; n++) {
    if (m === mask) return n;
    m = rotate(m);
  }
  return 4;
};

/**
 * A new board that can always be solved: a random spanning tree over the grid, grown from the
 * spring, gives every tile its openings. Then every tile is turned a random number of times, until
 * at least half are off and the board does not start solved.
 */
export function generate(rng: Rng, size: number): Board {
  const count = size * size;
  const spring = springOf(size);
  const solution = new Uint8Array(count);
  const inTree = new Uint8Array(count);
  inTree[spring] = 1;
  // Randomized Prim: pick any edge from the tree to the outside.
  const frontier: [number, number, number][] = []; // [from, to, bit]
  const addEdges = (cell: number): void => {
    const r = Math.floor(cell / size);
    const c = cell % size;
    for (const d of DIRS) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
      const to = nr * size + nc;
      if (!inTree[to]) frontier.push([cell, to, d.bit]);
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
    solution[from] = (solution[from] ?? 0) | bit;
    solution[to] = (solution[to] ?? 0) | opposite(bit);
    addEdges(to);
  }

  const tiles = new Uint8Array(count);
  const board = { size, solution, tiles, spring };
  for (let attempt = 0; attempt < 20; attempt++) {
    for (let i = 0; i < count; i++) {
      let m = solution[i] as number;
      for (let n = rng.int(4); n > 0; n--) m = rotate(m);
      tiles[i] = m;
    }
    if (off(board) * 2 >= count && !isSolved(board)) return board;
  }
  // Rare (tiny boards, many symmetric tiles): turn tiles that can change until it is scrambled.
  for (let i = 0; i < count && (off(board) * 2 < count || isSolved(board)); i++) {
    if (turns(solution[i] as number) > 1) tiles[i] = rotate(solution[i] as number);
  }
  return board;
}

/** How many tiles are not in their solved orientation. */
function off(board: Pick<Board, 'solution' | 'tiles'>): number {
  let n = 0;
  for (const [i, tile] of board.tiles.entries()) if (tile !== board.solution[i]) n++;
  return n;
}

/** Turn one tile a quarter turn clockwise (in place). */
export function turn(board: Board, index: number): void {
  board.tiles[index] = rotate(board.tiles[index] ?? 0);
}

/** Where the water is: a breadth-first walk from the spring through matching openings. */
export function flow(board: Board): Flow {
  const { size, tiles } = board;
  const reached = new Uint8Array(size * size);
  const depth = new Int16Array(size * size).fill(-1);
  const queue: number[] = [board.spring];
  reached[board.spring] = 1;
  depth[board.spring] = 0;
  // (for-of walks an array that grows while it is walked, which is what a queue needs)
  for (const cell of queue) {
    const r = Math.floor(cell / size);
    const c = cell % size;
    const mask = tiles[cell] ?? 0;
    for (const d of DIRS) {
      if (!(mask & d.bit)) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
      const to = nr * size + nc;
      if (reached[to] || !((tiles[to] ?? 0) & opposite(d.bit))) continue;
      reached[to] = 1;
      depth[to] = (depth[cell] as number) + 1;
      queue.push(to);
    }
  }
  return { reached, depth };
}

/** Solved when water reaches every tile. */
export function isSolved(board: Pick<Board, 'size' | 'tiles' | 'spring'>): boolean {
  const { reached } = flow({ ...board, solution: board.tiles });
  return reached.every((v) => v === 1);
}
