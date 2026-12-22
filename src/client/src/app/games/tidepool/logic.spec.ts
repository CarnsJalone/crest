import { createRng } from '../kit/rng';
import {
  CELLS,
  PEARL,
  SIZE,
  WASH_MIN,
  canMove,
  move,
  newBoard,
  spawn,
  wash,
  type Dir,
} from './logic';

/** A board from five rows; `.` is empty. */
const rows = (...r: string[]): Uint8Array =>
  Uint8Array.from(
    r
      .join('')
      .split('')
      .map((c) => (c === '.' ? 0 : Number(c))),
  );
const line = (b: Uint8Array, row: number): number[] => [...b.slice(row * SIZE, row * SIZE + SIZE)];
const BLANK = '.....';

describe('tidepool: sliding and merging', () => {
  it.each([
    ['11111'.slice(0, 4) + '.', [2, 2, 0, 0, 0]], // four alike: two pairs, no chain
    ['112..', [2, 2, 0, 0, 0]], // a merge never merges again in the same move
    ['.1.1.', [2, 0, 0, 0, 0]],
    ['1.2.2', [1, 3, 0, 0, 0]],
    ['12345', [1, 2, 3, 4, 5]],
    ['..3..', [3, 0, 0, 0, 0]],
  ])('left: %s', (row, want) => {
    const b = rows(row, BLANK, BLANK, BLANK, BLANK);
    expect(line(move(b, 'left').board, 0)).toEqual(want);
  });

  it('works the same in all four directions', () => {
    const want: Record<Dir, (b: Uint8Array) => number[]> = {
      left: (b) => line(b, 2),
      right: (b) => line(b, 2).reverse(),
      up: (b) => [0, 1, 2, 3, 4].map((r) => b[r * SIZE + 2] ?? 0),
      down: (b) => [0, 1, 2, 3, 4].map((r) => b[(4 - r) * SIZE + 2] ?? 0),
    };
    for (const dir of ['left', 'right', 'up', 'down'] as const) {
      // a row (or column) holding 1,1,2 in the middle line
      const cells = new Uint8Array(CELLS);
      const idx =
        dir === 'left' || dir === 'right'
          ? [10, 11, 12].map((i) => (dir === 'left' ? i : 14 - (i - 10)))
          : [2, 7, 12].map((i) => (dir === 'up' ? i : 22 - (i - 2)));
      [1, 1, 2].forEach((v, k) => (cells[idx[k] as number] = v));
      const out = move(cells, dir).board;
      expect(want[dir](out).slice(0, 2)).toEqual([2, 2]);
      expect(out.reduce((a, b) => a + b, 0)).toBe(4);
    }
  });

  it('reports no move, and changes nothing, when nothing can slide', () => {
    const b = rows('12...', BLANK, BLANK, BLANK, BLANK);
    const r = move(b, 'left');
    expect(r.moved).toBe(false);
    expect([...r.board]).toEqual([...b]);
  });

  it('does not change the board it was given', () => {
    const b = rows('1.1..', BLANK, BLANK, BLANK, BLANK);
    const copy = [...b];
    move(b, 'left');
    expect([...b]).toEqual(copy);
  });

  it('reports every shell once, with where it started and ended', () => {
    const b = rows('1.1..', '.2...', BLANK, BLANK, BLANK);
    const r = move(b, 'left');
    expect(r.slides).toHaveLength(3);
    expect(r.slides.filter((s) => s.merged)).toHaveLength(1);
    expect(r.merges).toEqual([{ at: 0, tier: 2 }]);
    expect(r.slides.find((s) => s.tier === 2)).toMatchObject({ from: 6, to: 5 });
  });

  it('two pearls float away and leave the cell free for the next shell', () => {
    const b = rows(`${PEARL}${PEARL}.3.`, BLANK, BLANK, BLANK, BLANK);
    const r = move(b, 'left');
    expect(line(r.board, 0)).toEqual([3, 0, 0, 0, 0]);
    expect(r.floats).toEqual([0]);
  });
});

describe('tidepool: spawning', () => {
  it('puts a grain (mostly) or a pebble on an empty cell only', () => {
    const rng = createRng(5);
    const b = rows('12345', '12345', '12345', '12345', '1234.');
    const s = spawn(b, rng);
    expect(s?.at).toBe(24);
    expect([1, 2]).toContain(s?.tier);
    expect(spawn(b, rng)).toBeNull();
  });

  it('is the same for the same seed', () => {
    expect([...newBoard(createRng(3))]).toEqual([...newBoard(createRng(3))]);
    expect([...newBoard(createRng(3))].filter(Boolean)).toHaveLength(2);
  });
});

describe('tidepool: when stuck, a wave clears the small shells', () => {
  const stuck = (): Uint8Array => rows('12121', '21212', '12121', '21212', '12123');

  it('knows when no move is left', () => {
    expect(canMove(stuck())).toBe(false);
    const open = stuck();
    open[0] = 0;
    expect(canMove(open)).toBe(true);
    const pair = stuck();
    pair[1] = 1;
    expect(canMove(pair)).toBe(true);
  });

  it('clears only the smallest tiers, enough to move again', () => {
    const board = rows('12345', '34567', '12345', '34567', '12345');
    const w = wash(board, createRng(1));
    expect(canMove(w.board)).toBe(true);
    const gone = new Set(w.cleared.map((i) => board[i] ?? 0));
    expect(Math.max(...gone)).toBeLessThan(Math.max(...board));
    expect(w.cleared.length).toBeGreaterThanOrEqual(WASH_MIN);
    for (const [i, v] of w.board.entries()) {
      if (!w.cleared.includes(i)) expect(v).toBe(board[i]);
    }
  });

  it('keeps clearing the next tier up when the smallest two are too few', () => {
    const board = rows('12333', '33345', '33345', '33345', '33345');
    const w = wash(board, createRng(1));
    expect(w.cleared.length).toBeGreaterThanOrEqual(WASH_MIN);
    expect(w.board.some((v) => v === 3)).toBe(false);
  });

  it('never leaves an empty pool: if the wave took everything it plants two grains', () => {
    const w = wash(rows('22222', '22222', '22222', '22222', '22222'), createRng(2));
    expect(w.planted).toHaveLength(2);
    expect(w.board.filter(Boolean)).toHaveLength(2);
    expect(canMove(w.board)).toBe(true);
  });

  it('plays the same for the same seed and moves', () => {
    const play = (seed: number): number[] => {
      const rng = createRng(seed);
      let b = newBoard(rng);
      const dirs: Dir[] = ['left', 'up', 'right', 'down'];
      for (let i = 0; i < 80; i++) {
        const r = move(b, dirs[i % 4] as Dir);
        if (r.moved) {
          b = r.board;
          spawn(b, rng);
        }
        if (!canMove(b)) b = wash(b, rng).board;
      }
      return [...b];
    };
    expect(play(11)).toEqual(play(11));
    expect(play(11)).not.toEqual(play(12));
  });
});
