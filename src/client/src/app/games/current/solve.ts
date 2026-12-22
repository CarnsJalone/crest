/**
 * Current's solver: the deductions a person can make, and nothing else (no guessing, no search).
 * It is how the generator knows a board can be reasoned through, how hard it is, and what to hint.
 *
 * Every tile starts with the set of shapes it could be turned into (`domain`, a 16-bit set of
 * openings masks). Two rules cut the sets down until nothing changes:
 *  1. Walls: an opening toward the border or a reef wall is impossible.
 *  2. Neighbours agree: both sides of an edge are open or both closed (a solved board has no
 *     spill: every opening is in a matched pair, because the tiles form a tree).
 * How many sweeps over the board that takes is how long a chain of clues the board needs, which
 * is its difficulty. (Rules about loops and islands were tried: on thousands of boards they never
 * settled one that these two could not, so they are not here.)
 */

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

export const rotate = (mask: number): number => ((mask << 1) | (mask >> 3)) & 15;
export const opposite = (bit: number): number =>
  bit === N ? S : bit === S ? N : bit === E ? W : E;

export const DIRS: readonly { bit: number; dr: number; dc: number }[] = [
  { bit: N, dr: -1, dc: 0 },
  { bit: E, dr: 0, dc: 1 },
  { bit: S, dr: 1, dc: 0 },
  { bit: W, dr: 0, dc: -1 },
];

/** The set of masks that have `bit` (a 16-bit set: bit m is mask m). */
const HAS_SET = new Uint16Array(16);
for (let m = 0; m < 16; m++)
  for (const d of DIRS) if (m & d.bit) HAS_SET[d.bit] = (HAS_SET[d.bit] as number) | (1 << m);
const has = (bit: number): number => HAS_SET[bit] as number;

/** Every mask `mask` can be turned into. */
export function domainOf(mask: number): number {
  let d = 0;
  let m = mask;
  for (let k = 0; k < 4; k++) {
    d |= 1 << m;
    m = rotate(m);
  }
  return d;
}

const single = (dom: number): number =>
  dom && (dom & (dom - 1)) === 0 ? 31 - Math.clz32(dom) : -1;

export interface Solved {
  /** The settled mask of each tile, or -1 where the rules could not settle it. */
  readonly masks: Int8Array;
  readonly done: boolean;
  /** Sweeps over the board that changed something: the length of the longest chain of clues. */
  readonly sweeps: number;
}

/**
 * Run the rules. `locked` tiles are taken as they are. Returns null when the facts contradict
 * each other (a wrong lock, for example).
 */
export function propagate(
  size: number,
  tiles: Uint8Array,
  walls: Uint8Array,
  locked: Uint8Array | null,
): Solved | null {
  const n = size * size;
  const dom = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    dom[i] = locked && locked[i] ? 1 << (tiles[i] as number) : domainOf(tiles[i] as number);
  }
  // nb[i * 4 + k]: the neighbour of tile i through DIRS[k], or -1 (border or wall).
  const nb = new Int16Array(n * 4).fill(-1);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    DIRS.forEach((d, k) => {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nc < 0 || nr >= size || nc >= size) return;
      if ((walls[i] as number) & d.bit) return;
      nb[i * 4 + k] = nr * size + nc;
    });
  }

  let sweeps = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < n; i++) {
      let d = dom[i] as number;
      for (let k = 0; k < 4; k++) {
        const bit = (DIRS[k] as { bit: number }).bit;
        const j = nb[i * 4 + k] as number;
        if (j < 0) d &= ~has(bit);
        else {
          const dj = dom[j] as number;
          if (!(dj & has(opposite(bit))))
            d &= ~has(bit); // the neighbour cannot be open
          else if (!(dj & ~has(opposite(bit)))) d &= has(bit); // it must be open
        }
      }
      if (!d) return null;
      if (d !== dom[i]) {
        dom[i] = d;
        changed = true;
      }
    }
    if (changed) sweeps++;
  }
  const masks = new Int8Array(n);
  let done = true;
  for (let i = 0; i < n; i++) {
    masks[i] = single(dom[i] as number);
    if ((masks[i] as number) < 0) done = false;
  }
  return { masks, done, sweeps };
}

/** What `gradeOf` returns for a board that cannot be settled by clues alone (never dealt). */
export const UNSOLVABLE = 99;

/**
 * How hard a board is for a person: the longest chain of clues it needs (sweeps), or
 * `UNSOLVABLE` when it would need a guess.
 */
export function gradeOf(
  size: number,
  tiles: Uint8Array,
  walls: Uint8Array,
  locked: Uint8Array | null,
): number {
  const r = propagate(size, tiles, walls, locked);
  return r?.done ? r.sweeps : UNSOLVABLE;
}
