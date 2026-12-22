import type { GamePalette } from '../contract';
import { drawGhost, type GhostFrame } from '../kit/ghost';
import { pebbles, type PebbleCell } from '../kit/pebbles';
import { cellsOfStone, occupancy, sizeOf, type State, type Stone } from './logic';

export interface Slot {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Layout {
  /** Pool cell size, px. */
  readonly cell: number;
  /** The shelf draws stones at this fraction of a pool cell. */
  readonly shelf: number;
  readonly px: number;
  readonly py: number;
  readonly slots: readonly Slot[];
}

const PAD = 12;
const MAX_CELL = 64;
const SHELF = 0.55;

/** Pool above, stones on the shore below, the whole thing centred and as large as it can be. */
export function layout(w: number, h: number, s: State): Layout {
  const dims = s.stones.map((st) => {
    const { w: bw, h: bh } = sizeOf(st.base);
    return Math.max(bw, bh);
  });
  const fit = (cell: number): { slots: Slot[]; shelfH: number } => {
    const sc = cell * SHELF;
    const slots: Slot[] = [];
    let x = 0;
    let y = 0;
    let rowH = 0;
    const room = w - PAD * 2;
    dims.forEach((md) => {
      const size = (md + 0.6) * sc;
      if (x > 0 && x + size > room) {
        x = 0;
        y += rowH;
        rowH = 0;
      }
      slots.push({ x, y, w: size, h: size });
      x += size;
      rowH = Math.max(rowH, size);
    });
    return { slots, shelfH: y + rowH };
  };
  let cell = Math.min(MAX_CELL, (w - PAD * 2) / s.w);
  let f = fit(cell);
  for (let i = 0; i < 60 && s.h * cell + cell * 0.7 + f.shelfH > h - PAD * 2; i++) {
    cell *= 0.96;
    f = fit(cell);
  }
  const total = s.h * cell + cell * 0.7 + f.shelfH;
  const top = (h - total) / 2;
  const widest = f.slots.reduce((m, sl) => Math.max(m, sl.x + sl.w), 0);
  const left = (w - widest) / 2;
  const shelfTop = top + s.h * cell + cell * 0.7;
  return {
    cell,
    shelf: SHELF,
    px: (w - s.w * cell) / 2,
    py: top,
    slots: f.slots.map((sl) => ({ x: left + sl.x, y: shelfTop + sl.y, w: sl.w, h: sl.h })),
  };
}

/** Where a stone on the shore is drawn: centred in its slot, at shelf scale. */
export function shelfRect(
  l: Layout,
  st: Stone,
  i: number,
): { x: number; y: number; w: number; h: number } {
  const sl = l.slots[i] as Slot;
  const { w, h } = sizeOf(cellsOfStone(st));
  const sc = l.cell * l.shelf;
  return { x: sl.x + (sl.w - w * sc) / 2, y: sl.y + (sl.h - h * sc) / 2, w: w * sc, h: h * sc };
}

/** The stone under a point: one on the pool first, then one on the shore (a thumb's reach). */
export function stoneAt(
  l: Layout,
  s: State,
  x: number,
  y: number,
): { i: number; placed: boolean } | null {
  const gx = Math.floor((x - l.px) / l.cell);
  const gy = Math.floor((y - l.py) / l.cell);
  if (gx >= 0 && gy >= 0 && gx < s.w && gy < s.h) {
    const o = occupancy(s)[gy * s.w + gx];
    if (o !== undefined && o >= 0) return { i: o, placed: true };
  }
  let pick: { i: number; placed: boolean } | null = null;
  let top = Infinity;
  s.stones.forEach((st, i) => {
    if (st.at >= 0) return;
    const r = shelfRect(l, st, i);
    const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
    const d = Math.hypot(dx, dy);
    if (d <= 18 && d < top) {
      top = d;
      pick = { i, placed: false };
    }
  });
  return pick;
}

export interface Carry {
  readonly i: number;
  /** Top-left of the stone, px. */
  readonly x: number;
  readonly y: number;
}

export interface View {
  readonly w: number;
  readonly h: number;
  readonly palette: GamePalette;
  readonly state: State;
  readonly carry: Carry | null;
  /** The cell the keyboard is holding a stone over, and whether it fits there. */
  readonly cursor: {
    readonly i: number;
    readonly x: number;
    readonly y: number;
    readonly ok: boolean;
  } | null;
  /** The stone the keyboard is on. */
  readonly focus: number | null;
  /** A stone that would not go: it wiggles (0..1). */
  readonly wiggle: { readonly i: number; readonly t: number } | null;
  /** 0..1 as the pool fills with water; -1 otherwise. */
  readonly fill: number;
  /** 0..1 as the next pool arrives. */
  readonly arrive: number;
  readonly ghost: GhostFrame | null;
}

export const tone = (p: GamePalette, i: number): string =>
  [p.primary, p.coral, p.muted, p.ink][i % 4] as string;

const cellsFor = (st: Stone, i: number, p: GamePalette): PebbleCell[] =>
  cellsOfStone(st).map(([x, y]) => ({ x, y, id: i, color: tone(p, i) }));

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const p = v.palette;
  const s = v.state;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);
  const l = layout(v.w, v.h, s);
  ctx.save();
  ctx.globalAlpha = 0.4 + 0.6 * v.arrive;
  ctx.translate(0, (1 - v.arrive) * 20);

  // The pool: a bed of cells.
  s.pool.forEach((on, i) => {
    if (!on) return;
    const x = l.px + (i % s.w) * l.cell;
    const y = l.py + Math.floor(i / s.w) * l.cell;
    ctx.fillStyle = p.sand;
    ctx.strokeStyle = p.lineStrong;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function')
      ctx.roundRect(x + 1.5, y + 1.5, l.cell - 3, l.cell - 3, l.cell * 0.18);
    else ctx.rect(x + 1.5, y + 1.5, l.cell - 3, l.cell - 3);
    ctx.fill();
    ctx.stroke();
  });

  const shake = (i: number): number =>
    v.wiggle && v.wiggle.i === i ? Math.sin(v.wiggle.t * Math.PI * 4) * 4 * (1 - v.wiggle.t) : 0;

  // Stones set in the pool.
  s.stones.forEach((st, i) => {
    if (st.at < 0 || (v.carry && v.carry.i === i)) return;
    pebbles(
      ctx,
      cellsFor(st, i, p),
      l.px + (st.at % s.w) * l.cell + shake(i),
      l.py + Math.floor(st.at / s.w) * l.cell,
      l.cell,
    );
  });

  // Stones on the shore.
  s.stones.forEach((st, i) => {
    if (st.at >= 0 || (v.carry && v.carry.i === i)) return;
    const r = shelfRect(l, st, i);
    pebbles(ctx, cellsFor(st, i, p), r.x + shake(i), r.y, l.cell * l.shelf);
    if (v.focus === i) {
      const sl = l.slots[i] as Slot;
      ctx.strokeStyle = p.focus;
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(sl.x, sl.y, sl.w, sl.h, 10);
      else ctx.rect(sl.x, sl.y, sl.w, sl.h);
      ctx.stroke();
    }
  });

  // Held by the keyboard: an outline over the pool, solid when it fits and dashed when it does not.
  if (v.cursor) {
    const st = s.stones[v.cursor.i] as Stone;
    ctx.strokeStyle = v.cursor.ok ? p.focus : p.coral;
    ctx.lineWidth = 3;
    ctx.setLineDash(v.cursor.ok ? [] : [6, 5]);
    for (const [cx, cy] of cellsOfStone(st)) {
      ctx.strokeRect(
        l.px + (v.cursor.x + cx) * l.cell + 3,
        l.py + (v.cursor.y + cy) * l.cell + 3,
        l.cell - 6,
        l.cell - 6,
      );
    }
    ctx.setLineDash([]);
  }

  if (v.carry) {
    const st = s.stones[v.carry.i] as Stone;
    pebbles(ctx, cellsFor(st, v.carry.i, p), v.carry.x, v.carry.y, l.cell, 0.92);
  }

  // The pool fills with water from its edges.
  if (v.fill >= 0) {
    ctx.fillStyle = p.primarySoft;
    ctx.globalAlpha = 0.6 * v.fill;
    s.pool.forEach((on, i) => {
      if (on)
        ctx.fillRect(
          l.px + (i % s.w) * l.cell,
          l.py + Math.floor(i / s.w) * l.cell,
          l.cell,
          l.cell,
        );
    });
  }
  ctx.restore();
  if (v.ghost) drawGhost(ctx, v.ghost, p, l.cell * 0.4);
}
