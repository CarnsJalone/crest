/**
 * What Drift looks like, and what it must not look like. This is our own game; it keeps clear of
 * the one it resembles (a 1994 court case, Tetris v. Xio, held that look-and-feel can be
 * protected). So, on purpose:
 *  - the basin is 8 x 13, not 10 x 20;
 *  - twelve stones of three to five cells, not the seven four-cell pieces;
 *  - stones are rounded pebbles with their cells merged into one outline: no bevelled blocks and
 *    no per-cell squares in classic colours;
 *  - no ghost piece, no landing preview, no garbage rows;
 *  - no "-tris" or "-mino" names anywhere;
 *  - nothing plays when the basin fills: a wave washes it clean.
 */
import type { GamePalette } from '../contract';
import { drawGhost, type GhostFrame } from '../kit/ghost';
import { pebbles as drawPebbles, type PebbleCell } from '../kit/pebbles';
import { H, orientsOf, W } from './logic';

export interface Active {
  readonly stone: number;
  readonly o: number;
  readonly col: number;
  /** Row of the top edge; fractional while it falls. */
  readonly y: number;
}

export interface Lift {
  /** The basin as it was when the stone settled, with the full rows still in it. */
  readonly before: Uint8Array;
  readonly rows: readonly number[];
  /** 0..1 */
  readonly t: number;
}

export interface View {
  readonly w: number;
  readonly h: number;
  readonly palette: GamePalette;
  readonly grid: Uint8Array;
  readonly active: Active | null;
  readonly lift: Lift | null;
  /** 0..1 while the wave sweeps up the basin; -1 otherwise. */
  readonly wave: number;
  /** The stone waiting on the shore. */
  readonly next: number;
  readonly ghost: GhostFrame | null;
}

const PAD = 10;

export interface Layout {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
}

export function layout(w: number, h: number): Layout {
  const cell = Math.max(1, Math.min((w - PAD * 2) / W, (h - PAD * 2) / H));
  return { x: (w - cell * W) / 2, y: (h - cell * H) / 2, cell };
}

const tone = (p: GamePalette, stone: number): string =>
  [p.ink, p.primary, p.muted, p.coral][(stone - 1) % 4] as string;

function cellsOf(grid: Uint8Array): PebbleCell[] {
  const out: PebbleCell[] = [];
  return grid.reduce<PebbleCell[]>((acc, stone, i) => {
    if (stone) acc.push({ x: i % W, y: Math.floor(i / W), id: stone, color: '' });
    return acc;
  }, out);
}

/** Pebbles in the stone tones. */
function pebbles(
  ctx: CanvasRenderingContext2D,
  p: GamePalette,
  cells: readonly PebbleCell[],
  ox: number,
  oy: number,
  cell: number,
  alpha: number,
): void {
  drawPebbles(
    ctx,
    cells.map((c) => ({ ...c, color: tone(p, c.id) })),
    ox,
    oy,
    cell,
    alpha,
  );
}

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const p = v.palette;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);
  const l = layout(v.w, v.h);
  const bw = l.cell * W;
  const bh = l.cell * H;

  // The basin: water over sand.
  ctx.fillStyle = p.primarySoft;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function')
    ctx.roundRect(l.x - 5, l.y - 5, bw + 10, bh + 10, l.cell * 0.5);
  else ctx.rect(l.x - 5, l.y - 5, bw + 10, bh + 10);
  ctx.fill();
  ctx.fillStyle = p.sand;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(l.x, l.y + bh - l.cell * 0.35, bw, l.cell * 0.35);
  ctx.globalAlpha = 1;

  // Settled stones. While rows lift, the old basin shows with the full rows rippling away.
  if (v.lift) {
    const t = v.lift.t;
    const cells = cellsOf(v.lift.before);
    const keep = cells.filter((c) => !v.lift?.rows.includes(c.y));
    pebbles(ctx, p, keep, l.x, l.y, l.cell, 1);
    for (const y of v.lift.rows) {
      const row = cells.filter((c) => c.y === y);
      const sway = Math.sin(t * Math.PI * 2) * l.cell * 0.25;
      pebbles(ctx, p, row, l.x + sway, l.y, l.cell, 1 - t);
    }
  } else {
    pebbles(ctx, p, cellsOf(v.grid), l.x, l.y, l.cell, 1);
  }

  if (v.active) {
    const o = orientsOf(v.active.stone)[v.active.o];
    if (o) {
      const cells = o.cells.map(([x, y]) => ({
        x: x + v.active!.col,
        y: y,
        id: v.active!.stone,
        color: '',
      }));
      pebbles(ctx, p, cells, l.x, l.y + v.active.y * l.cell, l.cell, 1);
    }
  }

  if (v.wave >= 0) {
    const band = bh * 0.3;
    const top = l.y + bh - v.wave * (bh + band);
    ctx.save();
    ctx.beginPath();
    ctx.rect(l.x - 6, l.y - 6, bw + 12, bh + 12);
    ctx.clip();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = p.primarySoft;
    ctx.fillRect(l.x - 6, top, bw + 12, band);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = p.primary;
    ctx.fillRect(l.x - 6, top, bw + 12, Math.max(2, band * 0.06));
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // The coming stone waits on the shore, top right (beside the basin when there is room).
  const nx = l.x + bw + 12;
  const roomRight = v.w - nx >= l.cell * 3;
  const pc = Math.min(l.cell * 0.7, (roomRight ? v.w - nx - 4 : l.cell * 3) / 4);
  const no = orientsOf(v.next)[0];
  if (no) {
    const ox = roomRight ? nx : l.x + bw - pc * 4 - 4;
    const oy = roomRight ? l.y : l.y + 4;
    ctx.fillStyle = p.surface;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function')
      ctx.roundRect(ox - 4, oy - 4, pc * 4 + 8, pc * 4 + 8, 10);
    else ctx.rect(ox - 4, oy - 4, pc * 4 + 8, pc * 4 + 8);
    ctx.fill();
    ctx.globalAlpha = 1;
    const cells = no.cells.map(([x, y]) => ({ x, y, id: v.next, color: '' }));
    pebbles(ctx, p, cells, ox + (pc * 4 - no.w * pc) / 2, oy + (pc * 4 - no.h * pc) / 2, pc, 1);
  }

  if (v.ghost) drawGhost(ctx, v.ghost, p, l.cell * 0.9);
}
