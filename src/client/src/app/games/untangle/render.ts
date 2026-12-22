import type { GamePalette } from '../contract';
import { drawGhost, type GhostFrame } from '../kit/ghost';
import { crossings, type Edge, type Pt } from './logic';

export interface View {
  readonly w: number;
  readonly h: number;
  readonly palette: GamePalette;
  readonly pts: readonly Pt[];
  readonly edges: readonly Edge[];
  /** The float held right now (drag or key), if any. */
  readonly held: number | null;
  /** The float the keyboard is on, if the keyboard has been used. */
  readonly focus: number | null;
  /** 0..1 through the settle after the net is free (ropes go taut); -1 otherwise. */
  readonly settle: number;
  /** 0..1 as the next net slides in; 1 when it is there. */
  readonly arrive: number;
  readonly ghost: GhostFrame | null;
}

const PAD = 16;
/** A float is drawn this big, but hit from further off (a thumb is not a pin). */
export const FLOAT_R = 10;
export const HIT_R = 22;

export interface Board {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export function board(w: number, h: number): Board {
  const size = Math.max(1, Math.min(w, h) - PAD * 2);
  return { x: (w - size) / 2, y: (h - size) / 2, size };
}

export const toScreen = (b: Board, p: Pt): Pt => [b.x + p[0] * b.size, b.y + p[1] * b.size];
export const fromScreen = (b: Board, x: number, y: number): Pt => [
  (x - b.x) / b.size,
  (y - b.y) / b.size,
];

/** The float under (x, y), within the hit radius; the nearest wins. */
export function floatAt(b: Board, pts: readonly Pt[], x: number, y: number): number | null {
  let pick: number | null = null;
  let top = HIT_R;
  pts.forEach((p, i) => {
    const [sx, sy] = toScreen(b, p);
    const d = Math.hypot(sx - x, sy - y);
    if (d <= top) {
      top = d;
      pick = i;
    }
  });
  return pick;
}

/** The float nearest to `from` in a direction (a quarter turn either side), for the keyboard. */
export function neighbour(
  b: Board,
  pts: readonly Pt[],
  from: number,
  dx: number,
  dy: number,
): number {
  const [fx, fy] = toScreen(b, pts[from] as Pt);
  let pick = from;
  let top = Infinity;
  pts.forEach((p, i) => {
    if (i === from) return;
    const [sx, sy] = toScreen(b, p);
    const ax = sx - fx;
    const ay = sy - fy;
    const along = ax * dx + ay * dy;
    if (along <= 0) return;
    const side = Math.abs(ax * dy - ay * dx);
    const d = along + side * 1.5;
    if (d < top) {
      top = d;
      pick = i;
    }
  });
  return pick;
}

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const p = v.palette;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);
  const b = board(v.w, v.h);
  const slide = (1 - v.arrive) * 24;
  ctx.save();
  ctx.translate(0, slide);
  ctx.globalAlpha = 0.4 + 0.6 * v.arrive;

  // The water.
  ctx.fillStyle = p.primarySoft;
  ctx.globalAlpha *= 0.55;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function')
    ctx.roundRect(b.x - 6, b.y - 6, b.size + 12, b.size + 12, 20);
  else ctx.rect(b.x - 6, b.y - 6, b.size + 12, b.size + 12);
  ctx.fill();
  ctx.globalAlpha = 0.4 + 0.6 * v.arrive;

  // Ropes: a crossing rope is dashed coral, a clear one solid ink (pattern, not colour alone).
  const bad = new Set<number>();
  for (const [i, j] of crossings(v.pts, v.edges)) {
    bad.add(i);
    bad.add(j);
  }
  v.edges.forEach(([a, c], i) => {
    const [x1, y1] = toScreen(b, v.pts[a] as Pt);
    const [x2, y2] = toScreen(b, v.pts[c] as Pt);
    const tangled = bad.has(i);
    ctx.strokeStyle = tangled ? p.coral : p.ink;
    ctx.lineWidth = tangled ? 3 : 2.5 + (v.settle >= 0 ? 1.5 * Math.sin(Math.PI * v.settle) : 0);
    ctx.setLineDash(tangled ? [9, 7] : []);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Floats.
  v.pts.forEach((pt, i) => {
    const [x, y] = toScreen(b, pt);
    const grow = i === v.held ? 1.35 : v.settle >= 0 ? 1 + 0.15 * Math.sin(Math.PI * v.settle) : 1;
    ctx.fillStyle = p.surface;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, FLOAT_R * grow, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = i === v.held ? p.primary : p.coral;
    ctx.beginPath();
    ctx.arc(x, y, FLOAT_R * grow * 0.45, 0, Math.PI * 2);
    ctx.fill();
    if (i === v.focus) {
      ctx.strokeStyle = p.focus;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, HIT_R * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  ctx.restore();
  if (v.ghost) drawGhost(ctx, v.ghost, p, FLOAT_R * 1.8);
}
