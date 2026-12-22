/**
 * Tidepool's rules: pure, no browser. A small board of shells, tier 1 (a grain) to tier 8 (a
 * pearl); 0 is an empty cell and ROCK a rock nothing passes. Every swipe moves each shell ONE
 * step; a shell that meets its twin joins it as the next tier. The shell waiting on the shore
 * (`next`, drawn for the person) comes in from the edge opposite the swipe, in a line that moved:
 * so where it lands is a choice. Nothing is ever lost: when no move is left, a wave clears the
 * small shells.
 */
import { createRng, type Rng } from '../kit/rng';
import type { GameModel, Status, Tier } from '../model';

export const PEARL = 8;
export const ROCK = 255;
/** The bag the waiting shell is drawn from: six grains, four pebbles, two periwinkles. */
export const BAG: readonly number[] = [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3];

export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: readonly Dir[] = ['left', 'down', 'right', 'up'];

export interface Config {
  readonly size: number;
  readonly rocks: number;
}
/** What ships: 4x4 with two rocks (1.9x the skill gap of plain 4x4 and 1.4x of 5x5; `npm run games:report`). */
export const SHIPPED: Config = { size: 4, rocks: 2 };

export interface State {
  readonly size: number;
  /** 0 empty, 1..8 a shell, ROCK a rock. */
  readonly cells: Uint8Array;
  /** The shell waiting on the shore. */
  readonly next: number;
  /** What is left in the bag after `next`. */
  readonly bag: readonly number[];
  /** Bit t is set once tier t has been on the board this session (the shelf). */
  readonly found: number;
  /** The biggest build seen so far (internal; never drawn). */
  readonly pts: number;
  readonly tier: Tier;
  readonly config: Config;
}

export interface Slide {
  readonly from: number;
  readonly to: number;
  readonly tier: number;
  /** This shell joined another at `to` (and is gone once it arrives). */
  readonly merged: boolean;
}

export interface SlideResult {
  readonly cells: Uint8Array;
  readonly moved: boolean;
  readonly slides: Slide[];
  /** Cells where two shells became one of `tier`. */
  readonly merges: { at: number; tier: number }[];
  /** Cells where two pearls floated away. */
  readonly floats: number[];
  /** Which lines (rows for left/right, columns for up/down) changed. */
  readonly movedLines: number[];
}

/** The cells of each line, in the order shells travel (index 0 = the wall they slide toward). */
export function lines(size: number, dir: Dir): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < size; a++) {
    const line: number[] = [];
    for (let b = 0; b < size; b++) {
      const k = dir === 'left' || dir === 'up' ? b : size - 1 - b;
      line.push(dir === 'left' || dir === 'right' ? a * size + k : k * size + a);
    }
    out.push(line);
  }
  return out;
}

/** One step: every shell moves one cell toward the wall, or joins its twin. */
export function slide(cells: Uint8Array, size: number, dir: Dir): SlideResult {
  const next = cells.slice();
  const slides: Slide[] = [];
  const merges: { at: number; tier: number }[] = [];
  const floats: number[] = [];
  const movedLines: number[] = [];
  lines(size, dir).forEach((line, li) => {
    let changed = false;
    for (let k = 0; k < line.length; k++) {
      const from = line[k] as number;
      const v = next[from] as number;
      if (v === 0 || v === ROCK) continue;
      if (k === 0) {
        slides.push({ from, to: from, tier: v, merged: false });
        continue;
      }
      const to = line[k - 1] as number;
      const tv = next[to] as number;
      if (tv === 0) {
        next[to] = v;
        next[from] = 0;
        slides.push({ from, to, tier: v, merged: false });
        changed = true;
      } else if (tv === v) {
        next[from] = 0;
        slides.push({ from, to, tier: v, merged: true });
        changed = true;
        if (v === PEARL) {
          next[to] = 0;
          floats.push(to);
        } else {
          next[to] = v + 1;
          merges.push({ at: to, tier: v + 1 });
        }
      } else {
        slides.push({ from, to: from, tier: v, merged: false });
      }
    }
    if (changed) movedLines.push(li);
  });
  return { cells: next, moved: movedLines.length > 0, slides, merges, floats, movedLines };
}

/** A shuffled bag. */
function freshBag(rng: Rng): number[] {
  return rng.shuffle([...BAG]);
}

/** Take the shell that waits next, refilling the bag when it runs out. */
function draw(bag: readonly number[], rng: Rng): { tier: number; bag: number[] } {
  const rest = bag.length ? [...bag] : freshBag(rng);
  return { tier: rest.pop() as number, bag: rest };
}

/** Where the waiting shell comes in: the edge opposite the swipe, in a line that moved. */
export function entryCell(
  cells: Uint8Array,
  size: number,
  dir: Dir,
  movedLines: readonly number[],
  rng: Rng,
): number {
  const ls = lines(size, dir);
  const edge = (li: number): number => (ls[li] as number[])[size - 1] as number;
  const inMoved = movedLines.filter((li) => cells[edge(li)] === 0);
  if (inMoved.length) return edge(rng.pick(inMoved));
  const onEdge = ls.map((_, li) => li).filter((li) => cells[edge(li)] === 0);
  if (onEdge.length) return edge(rng.pick(onEdge));
  const empty: number[] = [];
  for (const [i, v] of cells.entries()) if (v === 0) empty.push(i);
  return empty.length ? rng.pick(empty) : -1;
}

const weight = (tier: number): number => Math.pow(3, tier - 1);
const build = (cells: Uint8Array): number => {
  let sum = 0;
  for (const v of cells) if (v > 0 && v !== ROCK) sum += weight(v);
  return sum;
};
const foundOf = (cells: Uint8Array, found: number): number => {
  let f = found;
  for (const v of cells) if (v > 0 && v !== ROCK) f |= 1 << v;
  return f;
};

export interface Step {
  readonly state: State;
  readonly slid: SlideResult;
  /** Where the waiting shell came in, and what it was (null when nothing moved). */
  readonly spawned: { at: number; tier: number } | null;
}

/** A whole move: the slide, then the waiting shell coming in. No change, no spawn. */
export function step(s: State, dir: Dir, rng: Rng): Step {
  const slid = slide(s.cells, s.size, dir);
  if (!slid.moved) return { state: s, slid, spawned: null };
  const cells = slid.cells;
  const at = entryCell(cells, s.size, dir, slid.movedLines, rng);
  let spawned: Step['spawned'] = null;
  let { next, bag } = s;
  if (at >= 0) {
    cells[at] = s.next;
    spawned = { at, tier: s.next };
    const d = draw(s.bag, rng);
    next = d.tier;
    bag = d.bag;
  }
  const state: State = {
    ...s,
    cells,
    next,
    bag,
    found: foundOf(cells, s.found),
    pts: Math.max(s.pts, build(cells)),
  };
  return { state, slid, spawned };
}

export function canMove(s: State): boolean {
  return DIRS.some((d) => slide(s.cells, s.size, d).moved);
}

export interface Wash {
  readonly state: State;
  readonly cleared: number[];
}

/**
 * The wave: clears every shell of the two smallest tiers present, and keeps clearing the next
 * tier up until at least a third of the board is free. Takes nothing it does not have to.
 */
export function washState(s: State, rng: Rng): Wash {
  const cells = s.cells.slice();
  const shells = [...new Set(cells)].filter((t) => t > 0 && t !== ROCK).sort((a, b) => a - b);
  const total = cells.length;
  const need = Math.ceil(total / 3);
  const take = new Set(shells.slice(0, 2));
  const count = (): number => cells.filter((v) => take.has(v)).length;
  for (const t of shells.slice(2)) {
    if (count() >= need) break;
    take.add(t);
  }
  const cleared: number[] = [];
  for (const [i, v] of cells.entries()) {
    if (take.has(v)) {
      cells[i] = 0;
      cleared.push(i);
    }
  }
  let { next, bag } = s;
  if (cells.every((v) => v === 0 || v === ROCK)) {
    // The wave took everything: put two shells back so there is something to play with.
    for (let n = 0; n < 2; n++) {
      const empty = [...cells.entries()].filter(([, v]) => v === 0).map(([i]) => i);
      if (!empty.length) break;
      cells[rng.pick(empty)] = next;
      const d = draw(bag, rng);
      next = d.tier;
      bag = d.bag;
    }
  }
  return { state: { ...s, cells, next, bag, found: foundOf(cells, s.found) }, cleared };
}

function empties(cells: Uint8Array): number {
  let n = 0;
  for (const v of cells) if (v === 0) n++;
  return n;
}

/** What a thoughtful player tries to raise, from what is on screen. */
export function valueOf(s: State): number {
  const { cells, size } = s;
  let pairs = 0;
  let top = 0;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i] as number;
    if (v === 0 || v === ROCK) continue;
    top = Math.max(top, v);
    if (i % size < size - 1 && cells[i + 1] === v) pairs++;
    if (i + size < cells.length && cells[i + size] === v) pairs++;
  }
  return 2 * empties(cells) + pairs + 1.5 * top;
}

export function createModel(config: Config): GameModel<State, Dir> {
  const total = config.size * config.size;

  function generate(rng: Rng, tier: Tier): State {
    const cells = new Uint8Array(total);
    const free = (): number[] => [...cells.entries()].filter(([, v]) => v === 0).map(([i]) => i);
    // Rocks sit away from the corners, so no shell is ever walled in.
    const roomy = [...cells.keys()].filter(
      (i) => ![0, config.size - 1, total - config.size, total - 1].includes(i),
    );
    for (let n = 0; tier > 0 && n < config.rocks; n++) {
      const at = rng.pick(roomy.filter((i) => cells[i] === 0));
      cells[at] = ROCK;
    }
    let bag = freshBag(rng);
    let tierNow = tier;
    if (tierNow === 0) {
      // The tutorial: the top row of grains, no rocks. One swipe left or right joins them in
      // pairs, and the same place every time so it can be taught and tested with one gesture.
      for (let k = 0; k < config.size; k++) cells[k] = 1;
    } else {
      tierNow = 1;
      for (let n = 0; n < 3; n++) {
        const d = draw(bag, rng);
        bag = d.bag;
        cells[rng.pick(free())] = d.tier;
      }
    }
    const d = draw(bag, rng);
    return {
      size: config.size,
      cells,
      next: d.tier,
      bag: d.bag,
      found: foundOf(cells, 0),
      pts: build(cells),
      tier: tierNow,
      config,
    };
  }

  const moves = (s: State): readonly Dir[] => DIRS.filter((d) => slide(s.cells, s.size, d).moved);

  const hint = (s: State): Dir | null => {
    let pick: Dir | null = null;
    let top = -Infinity;
    for (const d of moves(s)) {
      const v = valueOf(step(s, d, createRng(7)).state);
      if (v > top) {
        top = v;
        pick = d;
      }
    }
    return pick;
  };

  return {
    maxTier: 1,
    endless: true,
    generate,
    moves,
    apply: (s, d, rng) => step(s, d, rng).state,
    status: (s): Status => (canMove(s) ? 'playing' : 'stuck'),
    wash: (s, rng) => washState(s, rng).state,
    value: valueOf,
    progress: (s) => s.pts,
    hint,
    nextTier: (current: Tier) => current,
    rote: (s, i) => {
      const legal = moves(s);
      const order: Dir[] =
        i % 2 ? ['down', 'left', 'right', 'up'] : ['left', 'down', 'right', 'up'];
      return order.find((d) => legal.includes(d)) ?? null;
    },
    skillsOn: (tier) => (tier <= 0 ? 1 : 2),
    invariants: (s) => {
      if (s.cells.length !== total) return 'wrong board size';
      let rocks = 0;
      for (const v of s.cells) {
        if (v === ROCK) rocks++;
        else if (v > PEARL) return 'a shell above the pearl';
      }
      if (rocks !== config.rocks && s.tier > 0) return 'a rock moved';
      if (s.next < 1 || s.next > 3) return 'the waiting shell is out of range';
      return null;
    },
    hash: (s) => `${[...s.cells].join('.')}|${s.next}|${s.bag.join('')}|${s.found}|${s.pts}`,
  };
}

export const model = createModel(SHIPPED);
