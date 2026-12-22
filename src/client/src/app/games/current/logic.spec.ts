import { createRng } from '../kit/rng';
import {
  E,
  N,
  S,
  W,
  boardSize,
  flow,
  generate,
  isSolved,
  opposite,
  rotate,
  springOf,
  turn,
  type Board,
} from './logic';

const DIRS = [
  { bit: N, dr: -1, dc: 0 },
  { bit: E, dr: 0, dc: 1 },
  { bit: S, dr: 1, dc: 0 },
  { bit: W, dr: 0, dc: -1 },
];

/** Count the connections of the solution: each matched pair of openings is one edge. */
function solutionEdges(b: Board): number {
  let ends = 0;
  let matched = 0;
  for (let i = 0; i < b.solution.length; i++) {
    const r = Math.floor(i / b.size);
    const c = i % b.size;
    for (const d of DIRS) {
      if (!((b.solution[i] ?? 0) & d.bit)) continue;
      ends++;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nc < 0 || nr >= b.size || nc >= b.size) continue;
      if ((b.solution[nr * b.size + nc] ?? 0) & opposite(d.bit)) matched++;
    }
  }
  return ends === matched ? matched / 2 : -1; // -1: an opening that points at nothing
}

describe('current: rules', () => {
  it('grows from 4 to 7 and stays at 7', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(boardSize)).toEqual([4, 5, 5, 6, 6, 7, 7, 7]);
  });

  it('puts the spring at the centre, up and left of it on an even board', () => {
    expect(springOf(5)).toBe(12);
    expect(springOf(4)).toBe(5);
  });

  it('four quarter turns are the identity, and one turn goes N to E', () => {
    for (let m = 0; m < 16; m++) {
      expect(rotate(rotate(rotate(rotate(m))))).toBe(m);
    }
    expect(rotate(N)).toBe(E);
    expect(rotate(W)).toBe(N);
  });

  it.each([4, 5, 6, 7])(
    'a %i board is a spanning tree: n-1 matched edges, all reachable',
    (size) => {
      for (let seed = 1; seed <= 25; seed++) {
        const b = generate(createRng(seed), size);
        expect(solutionEdges(b)).toBe(size * size - 1);
        // restoring the solution solves it
        const solved: Board = { ...b, tiles: b.solution.slice() };
        expect(isSolved(solved)).toBe(true);
      }
    },
  );

  it('starts scrambled: at least half the tiles are off, and it is not solved', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const b = generate(createRng(seed), 5);
      let off = 0;
      for (let i = 0; i < b.tiles.length; i++) if (b.tiles[i] !== b.solution[i]) off++;
      expect(off * 2).toBeGreaterThanOrEqual(25);
      expect(isSolved(b)).toBe(false);
    }
  });

  it('is the same board for the same seed, and a different one for another', () => {
    const a = generate(createRng(9), 6);
    expect([...generate(createRng(9), 6).tiles]).toEqual([...a.tiles]);
    expect([...generate(createRng(10), 6).tiles]).not.toEqual([...a.tiles]);
  });

  it('turning solves it again: undoing the scramble by turns reaches a solved board', () => {
    const b = generate(createRng(4), 5);
    for (let i = 0; i < b.tiles.length; i++) {
      for (let n = 0; n < 4 && b.tiles[i] !== b.solution[i]; n++) turn(b, i);
    }
    expect(isSolved(b)).toBe(true);
  });

  it('flows through exactly the connected tiles on a hand-made 3x3 board', () => {
    // Spring in the middle (4). Right: a straight run to the east edge. Up: a dead end. The rest
    // is dry because nothing joins it.
    const tiles = new Uint8Array(9);
    tiles[4] = E | N;
    tiles[5] = W | E;
    tiles[1] = S;
    tiles[8] = N; // opens to a tile that does not open back
    tiles[0] = E; // opens to a tile that has no opening toward it
    const board: Board = { size: 3, solution: tiles.slice(), tiles, spring: 4 };
    const { reached, depth } = flow(board);
    expect([...reached].map((v, i) => (v ? i : -1)).filter((i) => i >= 0)).toEqual([1, 4, 5]);
    expect(depth[4]).toBe(0);
    expect(depth[5]).toBe(1);
    expect(depth[1]).toBe(1);
    expect(depth[8]).toBe(-1);
    expect(isSolved(board)).toBe(false);
  });
});
