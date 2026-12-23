import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  E,
  N,
  S,
  W,
  boardSize,
  flow,
  generate,
  isSolved,
  lockedLoops,
  minGrade,
  model,
  opposite,
  rotate,
  spills,
  springOf,
  type State,
} from '../../../../../src/client/src/app/games/current/logic';
import { DIRS, propagate } from '../../../../../src/client/src/app/games/current/solve';

const hand = (
  tiles: number[],
  walls: number[] = new Array(9).fill(0),
  locked = new Array(9).fill(0),
): State => ({
  size: 3,
  tier: 1,
  solution: Uint8Array.from(tiles),
  tiles: Uint8Array.from(tiles),
  locked: Uint8Array.from(locked),
  walls: Uint8Array.from(walls),
  spring: 4,
});

/** A 3x3 whose solution is a cross at the spring with a corner tile hung off each side tile. */
const SOLUTION = [E, S | W, S, E | S, 15, W | N, N, N | E, W];

describe('current: rules', () => {
  it('grows 3, 4, 5, 5, 6, 7, 7 and stays at 7', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(boardSize)).toEqual([3, 4, 5, 5, 6, 7, 7, 7]);
  });

  it('puts the spring at the centre, up and left of it on an even board', () => {
    expect(springOf(5)).toBe(12);
    expect(springOf(4)).toBe(5);
  });

  it('four quarter turns are the identity, and one turn goes N to E', () => {
    for (let m = 0; m < 16; m++) expect(rotate(rotate(rotate(rotate(m))))).toBe(m);
    expect(rotate(N)).toBe(E);
    expect(rotate(W)).toBe(N);
  });

  it.each([1, 2, 3, 4, 5, 6])(
    'a tier %i board is a spanning tree that solves when put right',
    (tier) => {
      for (let seed = 1; seed <= 15; seed++) {
        const b = generate(createRng(seed), tier);
        let ends = 0;
        for (const m of b.solution) for (const d of DIRS) if (m & d.bit) ends++;
        expect(ends).toBe(2 * (b.size * b.size - 1)); // n-1 edges, every opening matched
        expect(isSolved({ ...b, tiles: b.solution.slice() })).toBe(true);
        expect(model.invariants(b)).toBeNull();
      }
    },
  );

  it('starts scrambled: at least half the tiles are off, and it is not solved', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const b = generate(createRng(seed), 3);
      let off = 0;
      for (let i = 0; i < b.tiles.length; i++) if (b.tiles[i] !== b.solution[i]) off++;
      expect(off * 2).toBeGreaterThanOrEqual(25);
      expect(isSolved(b)).toBe(false);
    }
  });

  it('is the same board for the same seed, and a different one for another', () => {
    const a = generate(createRng(9), 4);
    expect([...generate(createRng(9), 4).tiles]).toEqual([...a.tiles]);
    expect([...generate(createRng(10), 4).tiles]).not.toEqual([...a.tiles]);
  });

  it('flows through exactly the connected tiles on a hand-made 3x3 board', () => {
    const tiles = new Array(9).fill(0);
    tiles[4] = E | N;
    tiles[5] = W | E;
    tiles[1] = S;
    tiles[8] = N; // opens to a tile that does not open back
    tiles[0] = E; // opens to a tile that has no opening toward it
    const board = hand(tiles);
    const { reached, depth } = flow(board);
    expect([...reached].map((v, i) => (v ? i : -1)).filter((i) => i >= 0)).toEqual([1, 4, 5]);
    expect([depth[4], depth[5], depth[1], depth[8]]).toEqual([0, 1, 1, -1]);
    expect(isSolved(board)).toBe(false);
  });

  it('a reef wall stops the water between two tiles that would otherwise join', () => {
    const tiles = new Array(9).fill(0);
    tiles[4] = E;
    tiles[5] = W;
    const open = hand(tiles);
    expect(flow(open).reached[5]).toBe(1);
    const walls = new Array(9).fill(0);
    walls[4] = E;
    walls[5] = W;
    expect(flow(hand(tiles, walls)).reached[5]).toBe(0);
  });

  it('shows a spill where a wet opening leads nowhere, and only on wet tiles', () => {
    const tiles = new Array(9).fill(0);
    tiles[4] = N | E; // N opens onto an empty tile; E onto a tile that opens back
    tiles[5] = W;
    tiles[8] = N; // dry, and it also leads nowhere
    const board = hand(tiles);
    const { reached } = flow(board);
    expect(spills(board, reached)).toEqual([[4, 0]]);
  });

  it('rings a loop of pinned tiles, and nothing else', () => {
    // A 2x2 of bends, all pinned, joined in a ring.
    const tiles = new Array(9).fill(0);
    tiles[0] = E | S;
    tiles[1] = W | S;
    tiles[3] = N | E;
    tiles[4] = N | W;
    const locked = [1, 1, 0, 1, 1, 0, 0, 0, 0];
    expect([...lockedLoops(hand(tiles, undefined, locked))].sort()).toEqual([0, 1, 3, 4]);
    expect(lockedLoops(hand(tiles)).size).toBe(0);
  });
});

describe('current: the first board', () => {
  it('is 3x3, every tile set in place but one, and one turn finishes it, the same tile every time', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const b = generate(createRng(seed), 0);
      expect(b.size).toBe(3);
      const free = [...b.locked.keys()].filter((i) => !b.locked[i]);
      expect(free).toEqual([b.spring + 1]);
      expect(model.status(b)).toBe('playing');
      const done = model.apply(b, { k: 'turn', i: b.spring + 1 }, createRng(1));
      expect(model.status(done)).toBe('solved');
      expect(model.solve?.(b)).toEqual([{ k: 'turn', i: b.spring + 1 }]);
    }
  });
});

describe('current: pinning', () => {
  it('a pinned tile cannot be turned until it is freed', () => {
    const b = generate(createRng(2), 1);
    const i = [...b.tiles.keys()].find((k) =>
      model.moves(b).some((m) => m.k === 'turn' && m.i === k),
    ) as number;
    const pinned = model.apply(b, { k: 'lock', i }, createRng(1));
    expect(pinned.locked[i]).toBe(1);
    expect(model.apply(pinned, { k: 'turn', i }, createRng(1))).toBe(pinned);
    expect(model.moves(pinned).some((m) => m.k === 'turn' && m.i === i)).toBe(false);
    const freed = model.apply(pinned, { k: 'unlock', i }, createRng(1));
    expect(freed.locked[i]).toBe(0);
  });

  it('when every tile is pinned and the board is not done, the only moves free a tile', () => {
    const b = generate(createRng(2), 1);
    const all: State = { ...b, locked: new Uint8Array(b.tiles.length).fill(1) };
    expect(model.moves(all).length).toBeGreaterThan(0);
    expect(model.moves(all).every((m) => m.k === 'unlock')).toBe(true);
  });

  it('a wrong pin is told apart: the solver refuses facts that contradict each other', () => {
    const b = generate(createRng(3), 2);
    const wrong = b.tiles.slice();
    const locked = new Uint8Array(wrong.length);
    // pin every tile as it is dealt: nearly certain to contradict, and solve says so
    locked.fill(1);
    expect(model.solve?.({ ...b, tiles: wrong, locked })).toBeNull();
  });
});

describe('current: the solver reasons, it never guesses', () => {
  it('settles a board once every closed edge has a wall (walls alone)', () => {
    const walls = new Array(9).fill(0);
    for (let i = 0; i < 9; i++) {
      DIRS.forEach((d) => {
        const r = Math.floor(i / 3) + d.dr;
        const c = (i % 3) + d.dc;
        if (r < 0 || c < 0 || r > 2 || c > 2) return;
        if (!((SOLUTION[i] as number) & d.bit)) walls[i] |= d.bit;
      });
    }
    const scrambled = SOLUTION.map((m, i) =>
      i === 4 ? m : ([m, rotate(m), rotate(rotate(m))][i % 3] as number),
    );
    const r = propagate(3, Uint8Array.from(scrambled), Uint8Array.from(walls), null);
    expect(r?.done).toBe(true);
    expect([...(r?.masks ?? [])]).toEqual(SOLUTION);
  });

  it.each([1, 2, 3, 4, 5, 6])(
    'is sound and complete on tier %i boards: it finds the dealt solution',
    (tier) => {
      for (let seed = 1; seed <= 40; seed++) {
        const b = generate(createRng(seed * 7 + tier), tier);
        const r = propagate(b.size, b.tiles, b.walls, null);
        expect(r?.done).toBe(true);
        expect([...(r?.masks ?? [])]).toEqual([...b.solution]);
      }
    },
  );

  it('the later tiers need a longer chain of clues', () => {
    for (let tier = 0; tier <= 6; tier++) {
      for (let seed = 1; seed <= 25; seed++) {
        const b = generate(createRng(seed + 100), tier);
        expect(model.grade?.(b) ?? 0).toBeGreaterThanOrEqual(minGrade(tier));
      }
    }
  });

  it('puts walls only on closed edges, on both sides, and flow ignores nothing else', () => {
    for (let tier = 1; tier <= 6; tier++) {
      const b = generate(createRng(tier), tier);
      expect(model.invariants(b)).toBeNull();
      let walls = 0;
      for (const w of b.walls) for (const d of DIRS) if (w & d.bit) walls++;
      expect(walls % 2).toBe(0);
    }
  });
});

describe('current: hints and tiers', () => {
  it('the first hint on a tier 2 board shows pinning, then it hints turns', () => {
    const b = generate(createRng(5), 2);
    const first = model.hint(b);
    expect(first?.k).toBe('lock');
    const pinned = model.apply(b, first!, createRng(1));
    expect(model.hint(pinned)?.k).toBe('turn');
  });

  it('a hint is always a tile the clues settle, turned wrong', () => {
    const b = generate(createRng(6), 3);
    const h = model.hint(b);
    expect(h?.k).toBe('turn');
    expect(b.tiles[h!.i]).not.toBe(b.solution[h!.i]);
  });

  it('moves up when done in a few moves with no hints, down when it took hints, never below 1', () => {
    const quick = { moves: 12, optimal: 10, hints: 0, ms: 1 };
    expect(model.nextTier(0, { moves: 1, optimal: 1, hints: 0, ms: 1 })).toBe(1);
    expect(model.nextTier(2, quick)).toBe(3);
    expect(model.nextTier(2, { ...quick, hints: 2 })).toBe(1);
    expect(model.nextTier(1, { ...quick, hints: 3 })).toBe(1);
    expect(model.nextTier(2, { moves: 30, optimal: 10, hints: 1, ms: 1 })).toBe(2);
    expect(model.nextTier(6, quick)).toBe(6);
  });

  it('the opposite of each side is the other end', () => {
    expect([N, E, S, W].map(opposite)).toEqual([S, W, N, E]);
  });
});
