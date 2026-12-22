/**
 * Tidepool's rules: pure, no browser. A 5x5 board of shells, tier 1 (a grain) to tier 8 (a
 * pearl); 0 is an empty cell. Slide everything one way; two alike meeting become one of the next
 * tier. Nothing is ever lost: when no move is left a wave clears the small shells.
 */
import type { Rng } from '../kit/rng';

export const SIZE = 5;
export const CELLS = SIZE * SIZE;
export const PEARL = 8;
/** A wave clears at least this many shells (a third of the board). */
export const WASH_MIN = Math.ceil(CELLS / 3);

export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Slide {
  readonly from: number;
  readonly to: number;
  readonly tier: number;
  /** This shell joined another at `to` (and is gone once it arrives). */
  readonly merged: boolean;
}

export interface MoveResult {
  readonly board: Uint8Array;
  readonly moved: boolean;
  /** Every shell that was on the board, where it started and where it ends. */
  readonly slides: Slide[];
  /** Cells where two shells became one of `tier`. */
  readonly merges: { at: number; tier: number }[];
  /** Cells where two pearls floated away. */
  readonly floats: number[];
}

/** The cells of each line, in the order shells travel (first = the wall they slide toward). */
function lines(dir: Dir): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < SIZE; a++) {
    const line: number[] = [];
    for (let b = 0; b < SIZE; b++) {
      const k = dir === 'left' || dir === 'up' ? b : SIZE - 1 - b;
      line.push(dir === 'left' || dir === 'right' ? a * SIZE + k : k * SIZE + a);
    }
    out.push(line);
  }
  return out;
}
const LINES: Record<Dir, number[][]> = {
  up: lines('up'),
  down: lines('down'),
  left: lines('left'),
  right: lines('right'),
};

/** Slide every shell as far as it goes. Two alike meet once per move, with no chains. */
export function move(board: Uint8Array, dir: Dir): MoveResult {
  const next = new Uint8Array(CELLS);
  const slides: Slide[] = [];
  const merges: { at: number; tier: number }[] = [];
  const floats: number[] = [];
  let moved = false;
  for (const cells of LINES[dir]) {
    let w = 0;
    const joined = [false, false, false, false, false];
    for (const from of cells) {
      const v = board[from] ?? 0;
      if (!v) continue;
      const last = w > 0 ? (next[cells[w - 1] as number] ?? 0) : 0;
      if (w > 0 && last === v && !joined[w - 1]) {
        const at = cells[w - 1] as number;
        slides.push({ from, to: at, tier: v, merged: true });
        moved = true;
        if (v === PEARL) {
          next[at] = 0;
          floats.push(at);
          w--;
        } else {
          next[at] = v + 1;
          joined[w - 1] = true;
          merges.push({ at, tier: v + 1 });
        }
      } else {
        const to = cells[w] as number;
        next[to] = v;
        joined[w] = false;
        slides.push({ from, to, tier: v, merged: false });
        if (to !== from) moved = true;
        w++;
      }
    }
  }
  return { board: next, moved, slides, merges, floats };
}

/** A new shell (a grain, now and then a pebble) on a random empty cell. Changes `board`. */
export function spawn(board: Uint8Array, rng: Rng): { at: number; tier: number } | null {
  const empty: number[] = [];
  for (const [i, v] of board.entries()) if (!v) empty.push(i);
  if (!empty.length) return null;
  const at = empty[rng.int(empty.length)] as number;
  const tier = rng.next() < 0.9 ? 1 : 2;
  board[at] = tier;
  return { at, tier };
}

/** A fresh board: two shells. */
export function newBoard(rng: Rng): Uint8Array {
  const board = new Uint8Array(CELLS);
  spawn(board, rng);
  spawn(board, rng);
  return board;
}

/** Is any move left? (An empty cell, or two alike side by side.) */
export function canMove(board: Uint8Array): boolean {
  for (let i = 0; i < CELLS; i++) {
    const v = board[i] ?? 0;
    if (!v) return true;
    if (i % SIZE < SIZE - 1 && board[i + 1] === v) return true;
    if (i + SIZE < CELLS && board[i + SIZE] === v) return true;
  }
  return false;
}

export interface Wash {
  readonly board: Uint8Array;
  /** The cells that were cleared. */
  readonly cleared: number[];
  /** Shells put back if the wave took everything. */
  readonly planted: { at: number; tier: number }[];
}

/**
 * The wave: clear every shell of the two smallest tiers present, and keep clearing the next tier
 * up until at least a third of the board is free. Takes nothing if it does not have to.
 */
export function wash(board: Uint8Array, rng: Rng): Wash {
  const tiers = [...new Set(board)].filter((t) => t > 0).sort((a, b) => a - b);
  const count = (set: Set<number>): number => board.filter((v) => set.has(v)).length;
  const take = new Set(tiers.slice(0, 2));
  for (const t of tiers.slice(2)) {
    if (count(take) >= WASH_MIN) break;
    take.add(t);
  }
  const next = board.slice();
  const cleared: number[] = [];
  for (const [i, v] of board.entries()) {
    if (take.has(v)) {
      next[i] = 0;
      cleared.push(i);
    }
  }
  const planted: { at: number; tier: number }[] = [];
  if (next.every((v) => v === 0)) {
    for (let n = 0; n < 2; n++) {
      const s = spawn(next, rng);
      if (s) planted.push(s);
    }
  }
  return { board: next, cleared, planted };
}
