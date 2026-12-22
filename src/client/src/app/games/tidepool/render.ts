import type { GamePalette } from '../contract';
import { drawGhost, type GhostFrame } from '../kit/ghost';
import { PEARL, ROCK } from './logic';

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
  readonly size: number;
  /** Cells that are rocks. */
  readonly cells: Uint8Array;
  readonly sprites: readonly Sprite[];
  readonly rings: readonly Ring[];
  /** 0..1 while the wave sweeps up the board; -1 otherwise. */
  readonly wave: number;
  /** The shell waiting on the shore. */
  readonly next: number;
  /** Bit t set: tier t has been found this session. */
  readonly found: number;
  /** Shelf pops, by tier: 0..1 through the pop. */
  readonly pops: ReadonlyMap<number, number>;
  /** How far the board is nudged (px), when a swipe moved nothing. */
  readonly nudge: { readonly x: number; readonly y: number };
  readonly ghost: GhostFrame | null;
}

const PAD = 12;
/** Above the board: the shore strip. Below: the shelf. In tiles. */
const SHORE = 1;
const SHELF = 0.8;
const GAP = 0.12;

export interface Layout {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly shoreY: number;
  readonly shelfY: number;
}

export function layout(w: number, h: number, size: number): Layout {
  const rows = size + SHORE + SHELF + GAP * 2;
  const cell = Math.max(1, Math.min((w - PAD * 2) / size, (h - PAD * 2) / rows));
  const top = (h - cell * rows) / 2;
  const x = (w - cell * size) / 2;
  const y = top + cell * (SHORE + GAP);
  return { x, y, cell, shoreY: top, shelfY: y + cell * (size + GAP) };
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

/** A rock: angular and grey, never mistaken for a rounded shell. */
function drawRock(
  ctx: CanvasRenderingContext2D,
  p: GamePalette,
  cx: number,
  cy: number,
  cell: number,
  seed: number,
): void {
  const r = cell * 0.4;
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + seed;
    const rr = r * (0.82 + 0.18 * Math.sin(seed * 5 + k * 2.3));
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = p.lineStrong;
  ctx.fill();
  ctx.lineWidth = Math.max(2, cell * 0.04);
  ctx.strokeStyle = p.line;
  ctx.stroke();
}

export function drawBoard(ctx: CanvasRenderingContext2D, v: View): void {
  const p = v.palette;
  const l = layout(v.w, v.h, v.size);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, v.w, v.h);

  const span = l.cell * v.size;
  ctx.save();
  ctx.translate(v.nudge.x, v.nudge.y);

  // The shore: the next shell waits at the water's edge. (No arrow: where it lands is up to you.)
  ctx.fillStyle = p.sand;
  box(ctx, l.x - 6, l.shoreY, span + 12, l.cell * SHORE, 14);
  ctx.fill();
  ctx.strokeStyle = p.primarySoft;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const x = l.x + (span * i) / 24;
    const y = l.shoreY + l.cell * SHORE * 0.86 + Math.sin(i * 1.1) * l.cell * 0.04;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  drawShell(ctx, p, l.x + span / 2, l.shoreY + l.cell * 0.46, l.cell * 0.9, {
    tier: v.next,
    scale: 1,
    alpha: 1,
  });

  ctx.fillStyle = p.sand;
  box(ctx, l.x - 6, l.y - 6, span + 12, span + 12, 14);
  ctx.fill();
  const gap = l.cell * 0.05;
  ctx.fillStyle = p.raised;
  for (let i = 0; i < v.size * v.size; i++) {
    const x = l.x + (i % v.size) * l.cell + gap;
    const y = l.y + Math.floor(i / v.size) * l.cell + gap;
    box(ctx, x, y, l.cell - gap * 2, l.cell - gap * 2, 8);
    ctx.fill();
  }
  for (let i = 0; i < v.cells.length; i++) {
    if (v.cells[i] !== ROCK) continue;
    drawRock(
      ctx,
      p,
      l.x + (i % v.size) * l.cell + l.cell / 2,
      l.y + Math.floor(i / v.size) * l.cell + l.cell / 2,
      l.cell,
      i * 1.7,
    );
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

  // The shelf: a slot for each kind of shell, filled the first time one is found this session.
  const slot = span / PEARL;
  for (let t = 1; t <= PEARL; t++) {
    const sx = l.x + (t - 0.5) * slot;
    const sy = l.shelfY + l.cell * SHELF * 0.5;
    if (v.found & (1 << t)) {
      const pop = v.pops.get(t);
      const scale = pop === undefined ? 1 : 1 + 0.35 * Math.sin(Math.PI * pop);
      drawShell(ctx, p, sx, sy, slot * 1.5, { tier: t, scale, alpha: 1 });
    } else {
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.strokeStyle = p.line;
      ctx.beginPath();
      ctx.arc(sx, sy, slot * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  if (v.ghost) drawGhost(ctx, v.ghost, p, l.cell * 0.32);
}
