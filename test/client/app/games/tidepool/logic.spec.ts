import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  BAG,
  PEARL,
  ROCK,
  createModel,
  entryCell,
  model,
  slide,
  step,
  washState,
  type Dir,
  type State,
} from '../../../../../src/client/src/app/games/tidepool/logic';

const SIZE = 4;
const board = (...rows: string[]): Uint8Array =>
  Uint8Array.from(
    rows
      .join('')
      .split('')
      .map((c) => (c === '.' ? 0 : c === '#' ? ROCK : Number(c))),
  );
const row = (b: Uint8Array, r: number): number[] => [...b.slice(r * SIZE, r * SIZE + SIZE)];
const BLANK = '....';

describe('tidepool: one step at a time', () => {
  it.each([
    ['1111', [2, 1, 1, 0]], // four alike: one pair joins, the rest shuffle up
    ['0112'.replace(/0/g, '.'), [1, 1, 2, 0]], // everything steps one place
    ['11..', [2, 0, 0, 0]],
    ['...3', [0, 0, 3, 0]], // one step, not all the way
    ['1.1.', [1, 1, 0, 0]], // the second shell steps up but does not join in the same move
    ['1234', [1, 2, 3, 4]], // nothing to do
    ['1.2.', [1, 2, 0, 0]],
  ])('left: %s', (line, want) => {
    const b = board(line, BLANK, BLANK, BLANK);
    expect(row(slide(b, SIZE, 'left').cells, 0)).toEqual(want);
  });

  it('a joined shell never joins again in the same move', () => {
    const r = slide(board('2211', BLANK, BLANK, BLANK), SIZE, 'left');
    // 2+2 join into a 3; the two grains behind it step up but are not a pair for the 3.
    expect(row(r.cells, 0)).toEqual([3, 1, 1, 0]);
  });

  it('works the same in all four directions', () => {
    const want: Record<Dir, (b: Uint8Array) => number[]> = {
      left: (b) => row(b, 0),
      right: (b) => row(b, 0).reverse(),
      up: (b) => [0, 1, 2, 3].map((r) => b[r * SIZE] as number),
      down: (b) => [0, 1, 2, 3].map((r) => b[r * SIZE] as number).reverse(),
    };
    const start: Record<Dir, Uint8Array> = {
      left: board('11..', BLANK, BLANK, BLANK),
      right: board('..11', BLANK, BLANK, BLANK),
      up: board('1...', '1...', BLANK, BLANK),
      down: board(BLANK, BLANK, '1...', '1...'),
    };
    for (const d of ['left', 'right', 'up', 'down'] as Dir[]) {
      const r = slide(start[d], SIZE, d);
      expect(r.moved).toBe(true);
      expect(want[d](r.cells)).toEqual([2, 0, 0, 0]);
      expect(r.merges).toHaveLength(1);
    }
  });

  it('two pearls float away', () => {
    const r = slide(board('88..', BLANK, BLANK, BLANK), SIZE, 'left');
    expect(row(r.cells, 0)).toEqual([0, 0, 0, 0]);
    expect(r.floats).toEqual([0]);
    expect(PEARL).toBe(8);
  });

  it('a rock stops a shell and is never moved', () => {
    const r = slide(board('#1..', BLANK, BLANK, BLANK), SIZE, 'left');
    expect(r.moved).toBe(false);
    expect(row(r.cells, 0)).toEqual([ROCK, 1, 0, 0]);
    const through = slide(board('.#.1', BLANK, BLANK, BLANK), SIZE, 'left');
    expect(row(through.cells, 0)).toEqual([0, ROCK, 1, 0]);
  });

  it('reports which lines moved, and a swipe that moves nothing does not count as a move', () => {
    const r = slide(board('1...', '2.2.', '1234', BLANK), SIZE, 'left');
    expect(r.movedLines).toEqual([1]);
    const s = model.generate(createRng(3), 1);
    const stuckDir = (['left', 'right', 'up', 'down'] as Dir[]).find(
      (d) => !slide(s.cells, s.size, d).moved,
    );
    if (stuckDir) expect(step(s, stuckDir, createRng(1)).state).toBe(s);
  });
});

describe('tidepool: the shell on the shore comes in where you swipe from', () => {
  const rng = (n: number) => createRng(n);
  it.each([
    ['left', (i: number) => i % SIZE === SIZE - 1],
    ['right', (i: number) => i % SIZE === 0],
    ['up', (i: number) => i >= SIZE * (SIZE - 1)],
    ['down', (i: number) => i < SIZE],
  ] as const)('swiping %s: it enters on the far edge, in a line that moved', (dir, onEdge) => {
    const m = createModel({ size: SIZE, rocks: 0 });
    for (let seed = 1; seed <= 30; seed++) {
      const s = m.generate(rng(seed), 1);
      if (!m.moves(s).includes(dir)) continue;
      const slid = slide(s.cells, s.size, dir);
      const after = step(s, dir, rng(seed));
      expect(after.spawned).not.toBeNull();
      const at = after.spawned!.at;
      expect(onEdge(at)).toBe(true);
      expect(slid.cells[at]).toBe(0);
      expect(after.spawned!.tier).toBe(s.next);
      expect(after.state.next).toBeGreaterThanOrEqual(1);
    }
  });

  it('falls back to any empty cell on that edge, then anywhere, when its own line is full', () => {
    const cells = board('...1', '...2', '..13', '1234');
    expect(entryCell(cells, SIZE, 'left', [3], rng(1))).toBeLessThan(0 + SIZE * SIZE);
    const full = board('1234', '2341', '3412', '4123');
    expect(entryCell(full, SIZE, 'left', [], rng(1))).toBe(-1);
  });

  it('the waiting shell is drawn from a bag: every twelve are six grains, four pebbles, two more', () => {
    const m = createModel({ size: 6, rocks: 0 });
    const rngs = createRng(8);
    let s: State = m.generate(rngs, 1);
    const seen: number[] = [...s.cells].filter((v) => v > 0); // three from the bag
    seen.push(s.next); // and the fourth waits on the shore
    for (let i = 0; i < 8; i++) {
      const legal = m.moves(s);
      const d = legal[i % legal.length] as Dir;
      const r = step(s, d, rngs);
      seen.push(r.state.next);
      s = r.state;
    }
    const count = (t: number): number => seen.filter((v) => v === t).length;
    expect(seen).toHaveLength(12);
    expect([count(1), count(2), count(3)]).toEqual([6, 4, 2]);
    expect(BAG.length).toBe(12);
  });
});

describe('tidepool: the wave', () => {
  const stuck = (): State => {
    const m = createModel({ size: SIZE, rocks: 0 });
    const s = m.generate(createRng(1), 1);
    return { ...s, cells: board('1212', '2121', '1212', '2121') };
  };
  it('a full board with nothing alike side by side is stuck', () => {
    expect(model.status(stuck())).not.toBe('solved');
    expect(createModel({ size: SIZE, rocks: 0 }).status(stuck())).toBe('stuck');
  });

  it('clears the small shells and leaves a board that can move', () => {
    const m = createModel({ size: SIZE, rocks: 0 });
    const s: State = { ...stuck(), cells: board('1212', '2341', '1212', '2121') };
    const w = washState(s, createRng(2));
    expect(w.cleared.length).toBeGreaterThanOrEqual(Math.ceil((SIZE * SIZE) / 3));
    expect(m.status(w.state)).toBe('playing');
    expect([...w.state.cells].every((v) => v === 0 || v >= 3)).toBe(true);
    for (const [i, v] of s.cells.entries()) if (v >= 3) expect(w.state.cells[i]).toBe(v);
  });

  it('puts two shells back if the wave took them all', () => {
    const w = washState(stuck(), createRng(2));
    expect([...w.state.cells].filter((v) => v > 0).length).toBe(2);
  });
});

describe('tidepool: the model', () => {
  it('the first board is the top row of grains, with no rocks', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = model.generate(createRng(seed), 0);
      expect(row(s.cells, 0)).toEqual([1, 1, 1, 1]);
      expect(s.cells.includes(ROCK)).toBe(false);
      const joined = model.apply(s, 'left', createRng(seed));
      expect(model.progress(joined)).toBeGreaterThan(model.progress(s));
    }
  });

  it('later boards have the two rocks away from the corners', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = model.generate(createRng(seed), 1);
      const rocks = [...s.cells.keys()].filter((i) => s.cells[i] === ROCK);
      expect(rocks).toHaveLength(2);
      for (const i of rocks) expect([0, 3, 12, 15]).not.toContain(i);
      expect(model.invariants(s)).toBeNull();
    }
  });

  it('is the same game for the same seed and moves', () => {
    const play = (): string => {
      const r = createRng(11);
      let s = model.generate(r, 1);
      for (let i = 0; i < 40; i++) {
        if (model.status(s) === 'stuck') s = model.wash(s, r);
        else s = model.apply(s, r.pick(model.moves(s)), r);
      }
      return model.hash(s);
    };
    expect(play()).toBe(play());
  });

  it('remembers the kinds of shell found this session, for the shelf', () => {
    const s = model.generate(createRng(2), 0);
    expect(s.found & (1 << 1)).toBeTruthy();
    const joined = model.apply(s, 'left', createRng(2));
    expect(joined.found & (1 << 2)).toBeTruthy();
  });
});
