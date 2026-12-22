import type { GamePalette } from '../contract';
import { fitSquare } from '../kit/geom';
import { easeOutCubic } from '../kit/tween';
import { E, N, S, W, type Board } from './logic';

export const TURN_MS = 120;

export interface Layout {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
}

export interface View {
  readonly board: Board;
  readonly w: number;
  readonly h: number;
  readonly palette: GamePalette;
  readonly reached: Uint8Array;
  /** The game clock (ms) at which each tile's water shows; Infinity while dry. */
  readonly litAt: Float64Array;
  readonly clock: number;
  /** Tiles being turned, by the clock time the turn began. */
  readonly turning: ReadonlyMap<number, number>;
  readonly focus: number;
  readonly showFocus: boolean;
  /** How far the whole board is slid sideways (px), for the hand-over to the next board. */
  readonly offsetX: number;
  /** 0..1 while the solved ripple spreads from the spring; -1 otherwise. */
  readonly ripple: number;
}

const PAD = 12;

export function layout(w: number, h: number, size: number): Layout {
  const sq = fitSquare(w, h, PAD);
  const cell = Math.max(1, Math.floor(sq.size / size));
  return { x: sq.x + (sq.size - cell * size) / 2, y: sq.y + (sq.size - cell * size) / 2, cell };
}

/** The tile under a point, or -1. */
export function hit(l: Layout, size: number, px: number, py: number): number {
  const c = Math.floor((px - l.x) / l.cell);
  const r = Math.floor((py - l.y) / l.cell);
  return c < 0 || r < 0 || c >= size || r >= size ? -1 : r * size + c;
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

const ARMS: readonly [number, number, number][] = [
  [N, 0, -1],
  [E, 1, 0],
  [S, 0, 1],
  [W, -1, 0],
];

function channel(ctx: CanvasRenderingContext2D, mask: number, half: number): void {
  // Arms end flush at the tile edge (butt caps) so neighbours join seamlessly; a round hub
  // rounds the bends and the dead ends.
  ctx.lineCap = 'butt';
  ctx.beginPath();
  for (const [bit, dx, dy] of ARMS) {
    if (!(mask & bit)) continue;
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * half, dy * half);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill();
}

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const { board, palette: p } = v;
  const l = layout(v.w, v.h, board.size);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);

  ctx.save();
  ctx.translate(v.offsetX, 0);
  const span = l.cell * board.size;
  ctx.fillStyle = p.sand;
  box(ctx, l.x - 6, l.y - 6, span + 12, span + 12, 14);
  ctx.fill();

  const gap = l.cell * 0.06;
  for (let i = 0; i < board.tiles.length; i++) {
    const cx = l.x + (i % board.size) * l.cell + l.cell / 2;
    const cy = l.y + Math.floor(i / board.size) * l.cell + l.cell / 2;
    ctx.fillStyle = p.raised;
    box(ctx, cx - l.cell / 2 + gap, cy - l.cell / 2 + gap, l.cell - gap * 2, l.cell - gap * 2, 8);
    ctx.fill();

    const started = v.turning.get(i);
    const t = started === undefined ? 1 : (v.clock - started) / TURN_MS;
    const lit = v.reached[i] === 1 && v.clock >= (v.litAt[i] ?? Infinity);
    ctx.save();
    ctx.translate(cx, cy);
    if (t < 1) ctx.rotate(-(1 - easeOutCubic(t)) * (Math.PI / 2));
    const mask = board.tiles[i] ?? 0;
    ctx.lineWidth = l.cell * 0.26;
    ctx.strokeStyle = lit ? p.primary : p.lineStrong;
    channel(ctx, mask, l.cell / 2);
    if (lit) {
      ctx.lineWidth = l.cell * 0.1;
      ctx.strokeStyle = p.primarySoft;
      channel(ctx, mask, l.cell / 2);
    }
    ctx.restore();
  }

  const sx = l.x + (board.spring % board.size) * l.cell + l.cell / 2;
  const sy = l.y + Math.floor(board.spring / board.size) * l.cell + l.cell / 2;
  ctx.beginPath();
  ctx.arc(sx, sy, l.cell * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = p.primary;
  ctx.fill();
  ctx.lineWidth = l.cell * 0.07;
  ctx.strokeStyle = p.surface;
  ctx.stroke();

  if (v.showFocus) {
    const fx = l.x + (v.focus % board.size) * l.cell;
    const fy = l.y + Math.floor(v.focus / board.size) * l.cell;
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.focus;
    box(ctx, fx + gap, fy + gap, l.cell - gap * 2, l.cell - gap * 2, 8);
    ctx.stroke();
  }

  if (v.ripple >= 0) {
    ctx.globalAlpha = Math.max(0, 1 - v.ripple);
    ctx.lineWidth = 4;
    ctx.strokeStyle = p.primary;
    ctx.beginPath();
    ctx.arc(sx, sy, v.ripple * span, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
