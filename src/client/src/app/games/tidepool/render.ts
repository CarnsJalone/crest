import type { GamePalette } from '../contract';
import { fitSquare } from '../kit/geom';
import { PEARL, SIZE } from './logic';

export interface Sprite {
  /** Centre, in cells (so 0.5, 0.5 is the middle of the first cell). */
  readonly x: number;
  readonly y: number;
  readonly tier: number;
  readonly scale: number;
  readonly alpha: number;
}

export interface Ring {
  readonly x: number;
  readonly y: number;
  /** 0..1 */
  readonly t: number;
}

export interface View {
  readonly w: number;
  readonly h: number;
  readonly palette: GamePalette;
  readonly sprites: readonly Sprite[];
  readonly rings: readonly Ring[];
  /** 0..1 while the wave sweeps up the board; -1 otherwise. */
  readonly wave: number;
}

const PAD = 12;

export function layout(w: number, h: number): { x: number; y: number; cell: number } {
  const sq = fitSquare(w, h, PAD);
  return { x: sq.x, y: sq.y, cell: sq.size / SIZE };
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/**
 * A shell, told apart by size AND shape (never by color alone): grains and pebbles are plain,
 * then a fan whose ridges grow with the tier, then the glowing pearl.
 */
export function drawShell(
  ctx: CanvasRenderingContext2D,
  p: GamePalette,
  cx: number,
  cy: number,
  cell: number,
  s: Pick<Sprite, 'tier' | 'scale' | 'alpha'>,
): void {
  const r = cell * (0.12 + 0.04 * s.tier) * s.scale;
  ctx.globalAlpha = s.alpha;
  if (s.tier >= PEARL) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.globalAlpha = s.alpha * 0.28;
    ctx.fillStyle = p.primary;
    ctx.fill();
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = p.surface;
    ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.strokeStyle = p.primary;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = p.primarySoft;
    ctx.fill();
  } else if (s.tier <= 2) {
    ctx.beginPath();
    if (s.tier === 1) ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else ctx.ellipse(cx, cy, r * 1.25, r * 0.85, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = p.muted;
    ctx.fill();
  } else {
    const hinge = cy + r * 0.6;
    ctx.beginPath();
    ctx.moveTo(cx, hinge);
    ctx.arc(cx, hinge, r * 1.05, Math.PI * 1.08, Math.PI * 1.92);
    ctx.closePath();
    ctx.fillStyle = s.tier <= 4 ? p.ink : s.tier <= 6 ? p.primary : p.coral;
    ctx.fill();
    // Ridges: one more per tier.
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.strokeStyle = p.raised;
    const n = s.tier;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (1.14 + (0.72 * (i + 0.5)) / n);
      ctx.beginPath();
      ctx.moveTo(cx, hinge);
      ctx.lineTo(cx + Math.cos(a) * r, hinge + Math.sin(a) * r);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const p = v.palette;
  const l = layout(v.w, v.h);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);

  const span = l.cell * SIZE;
  ctx.fillStyle = p.sand;
  box(ctx, l.x - 6, l.y - 6, span + 12, span + 12, 14);
  ctx.fill();
  const gap = l.cell * 0.05;
  ctx.fillStyle = p.raised;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const x = l.x + (i % SIZE) * l.cell + gap;
    const y = l.y + Math.floor(i / SIZE) * l.cell + gap;
    box(ctx, x, y, l.cell - gap * 2, l.cell - gap * 2, 8);
    ctx.fill();
  }

  for (const s of v.sprites) drawShell(ctx, p, l.x + s.x * l.cell, l.y + s.y * l.cell, l.cell, s);

  for (const ring of v.rings) {
    ctx.globalAlpha = Math.max(0, 1 - ring.t);
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.primary;
    ctx.beginPath();
    ctx.arc(l.x + ring.x * l.cell, l.y + ring.y * l.cell, l.cell * (0.25 + ring.t * 0.45), 0, 6.3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (v.wave >= 0) {
    const band = span * 0.3;
    const top = l.y + span - v.wave * (span + band);
    ctx.save();
    ctx.beginPath();
    ctx.rect(l.x - 6, l.y - 6, span + 12, span + 12);
    ctx.clip();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = p.primarySoft;
    ctx.fillRect(l.x - 6, top, span + 12, band);
    ctx.fillStyle = p.primary;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(l.x - 6, top, span + 12, Math.max(2, band * 0.06));
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
