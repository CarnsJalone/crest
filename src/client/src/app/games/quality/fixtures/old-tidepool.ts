/**
 * A frozen copy of Tidepool as it was before .rnd/15: a 5x5 board, shells slide all the way, a
 * grain (90%) or a pebble (10%) lands on a random empty cell, nothing shows what comes next, and a
 * wave clears the small shells when stuck. It is the 2048 model, which the Threes designers called
 * broken because a corner habit beats it. It stays here, never shipped, so the quality suite can
 * prove it WOULD HAVE FAILED: if this ever passes, the thresholds are too weak.
 */
import { createRng, type Rng } from '../../kit/rng';
import type { GameModel, Status } from '../../model';

const SIZE = 5;
const CELLS = SIZE * SIZE;
const PEARL = 8;
type Dir = 'up' | 'down' | 'left' | 'right';
const DIRS: Dir[] = ['left', 'down', 'right', 'up'];

interface State {
  readonly cells: Uint8Array;
  readonly pts: number;
}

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

function move(board: Uint8Array, dir: Dir): { board: Uint8Array; moved: boolean } {
  const next = new Uint8Array(CELLS);
  let moved = false;
  for (const cells of lines(dir)) {
    let w = 0;
    const joined = [false, false, false, false, false];
    for (const from of cells) {
      const v = board[from] ?? 0;
      if (!v) continue;
      const last = w > 0 ? (next[cells[w - 1] as number] ?? 0) : 0;
      if (w > 0 && last === v && !joined[w - 1]) {
        const at = cells[w - 1] as number;
        moved = true;
        if (v === PEARL) {
          next[at] = 0;
          w--;
        } else {
          next[at] = v + 1;
          joined[w - 1] = true;
        }
      } else {
        const to = cells[w] as number;
        next[to] = v;
        joined[w] = false;
        if (to !== from) moved = true;
        w++;
      }
    }
  }
  return { board: next, moved };
}

function spawn(board: Uint8Array, rng: Rng): void {
  const empty = [...board.entries()].filter(([, v]) => !v).map(([i]) => i);
  if (!empty.length) return;
  board[rng.pick(empty)] = rng.next() < 0.9 ? 1 : 2;
}

const build = (cells: Uint8Array): number => {
  let sum = 0;
  for (const v of cells) if (v > 0) sum += Math.pow(3, v - 1);
  return sum;
};

function value(s: State): number {
  let empty = 0;
  let pairs = 0;
  let top = 0;
  for (let i = 0; i < CELLS; i++) {
    const v = s.cells[i] as number;
    if (!v) empty++;
    else top = Math.max(top, v);
    if (v && i % SIZE < SIZE - 1 && s.cells[i + 1] === v) pairs++;
    if (v && i + SIZE < CELLS && s.cells[i + SIZE] === v) pairs++;
  }
  return 2 * empty + pairs + 1.5 * top;
}

const moves = (s: State): readonly Dir[] => DIRS.filter((d) => move(s.cells, d).moved);

export const oldTidepool: GameModel<State, Dir> = {
  maxTier: 1,
  endless: true,
  generate(rng) {
    const cells = new Uint8Array(CELLS);
    spawn(cells, rng);
    spawn(cells, rng);
    return { cells, pts: build(cells) };
  },
  moves,
  apply(s, d, rng) {
    const r = move(s.cells, d);
    if (!r.moved) return s;
    spawn(r.board, rng);
    return { cells: r.board, pts: Math.max(s.pts, build(r.board)) };
  },
  status: (s): Status => (moves(s).length ? 'playing' : 'stuck'),
  wash(s, rng) {
    const tiers = [...new Set(s.cells)].filter((t) => t > 0).sort((a, b) => a - b);
    const take = new Set(tiers.slice(0, 2));
    const count = (): number => s.cells.filter((v) => take.has(v)).length;
    for (const t of tiers.slice(2)) {
      if (count() >= Math.ceil(CELLS / 3)) break;
      take.add(t);
    }
    const cells = s.cells.map((v) => (take.has(v) ? 0 : v));
    if (cells.every((v) => v === 0)) {
      spawn(cells, rng);
      spawn(cells, rng);
    }
    return { cells, pts: s.pts };
  },
  value,
  progress: (s) => s.pts,
  hint(s) {
    let pick: Dir | null = null;
    let top = -Infinity;
    for (const d of moves(s)) {
      const r = move(s.cells, d);
      spawn(r.board, createRng(7));
      const v = value({ cells: r.board, pts: 0 });
      if (v > top) {
        top = v;
        pick = d;
      }
    }
    return pick;
  },
  nextTier: (t) => t,
  rote(s, i) {
    const legal = moves(s);
    const order: Dir[] = i % 2 ? ['down', 'left', 'right', 'up'] : ['left', 'down', 'right', 'up'];
    return order.find((d) => legal.includes(d)) ?? null;
  },
  skillsOn: () => 1,
  invariants: () => null,
  hash: (s) => `${[...s.cells].join('.')}|${s.pts}`,
};
