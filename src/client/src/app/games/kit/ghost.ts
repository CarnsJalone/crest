import type { GamePalette } from '../contract';

export type Pt = readonly [number, number];

/** What the ghost hand acts out, in CSS pixels on the canvas. */
export type GhostGesture =
  | { readonly kind: 'tap'; readonly at: Pt }
  | { readonly kind: 'press'; readonly at: Pt }
  | { readonly kind: 'swipe'; readonly from: Pt; readonly to: Pt }
  | { readonly kind: 'drag'; readonly from: Pt; readonly to: Pt };

export interface GhostFrame {
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
  /** Pressed in (drawn a little smaller). */
  readonly down: boolean;
  /** 0..1 around the fingertip while a press is held. */
  readonly ring: number;
  /** Where a swipe or drag began, to draw the path (reduced motion draws it all at once). */
  readonly from: Pt | null;
  /** Reduced motion: a still mark, with an arrow for a swipe or drag. */
  readonly still: boolean;
}

/** The ghost hand plays for this long (ms), then goes. Reduced motion shows a still mark longer. */
export const GHOST_MS = 1400;
export const GHOST_STILL_MS = 2200;

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The ghost hand `t` ms into its gesture; null when it is over. A pure function, so it is tested. */
export function ghostFrame(g: GhostGesture, t: number, reduced: boolean): GhostFrame | null {
  if (t < 0) return null;
  if (reduced) {
    if (t >= GHOST_STILL_MS) return null;
    const to = g.kind === 'swipe' || g.kind === 'drag' ? g.to : g.at;
    const from = g.kind === 'swipe' || g.kind === 'drag' ? g.from : null;
    return { x: to[0], y: to[1], alpha: 1, down: false, ring: 0, from, still: true };
  }
  if (t >= GHOST_MS) return null;
  const fade = Math.min(clamp01(t / 200), clamp01((GHOST_MS - t) / 400));
  if (g.kind === 'tap') {
    const down = t > 300 && t < 520;
    return { x: g.at[0], y: g.at[1], alpha: fade, down, ring: 0, from: null, still: false };
  }
  if (g.kind === 'press') {
    const held = clamp01((t - 300) / 800);
    return {
      x: g.at[0],
      y: g.at[1],
      alpha: fade,
      down: t > 300,
      ring: held,
      from: null,
      still: false,
    };
  }
  const p = clamp01((t - 300) / 700);
  const e = 1 - Math.pow(1 - p, 3);
  return {
    x: mix(g.from[0], g.to[0], e),
    y: mix(g.from[1], g.to[1], e),
    alpha: fade,
    down: g.kind === 'drag' && t > 250,
    ring: 0,
    from: g.from,
    still: false,
  };
}

/** Draw the fingertip. `r` is its radius in px (about a third of a tile). */
export function drawGhost(
  ctx: CanvasRenderingContext2D,
  f: GhostFrame,
  p: GamePalette,
  r: number,
): void {
  ctx.save();
  if (f.from && f.still) {
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = p.primary;
    ctx.lineWidth = Math.max(3, r * 0.3);
    ctx.setLineDash([r * 0.6, r * 0.5]);
    ctx.beginPath();
    ctx.moveTo(f.from[0], f.from[1]);
    ctx.lineTo(f.x, f.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const a = Math.atan2(f.y - f.from[1], f.x - f.from[0]);
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x - Math.cos(a - 0.5) * r, f.y - Math.sin(a - 0.5) * r);
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x - Math.cos(a + 0.5) * r, f.y - Math.sin(a + 0.5) * r);
    ctx.stroke();
  }
  ctx.globalAlpha = f.alpha * 0.4;
  ctx.fillStyle = p.primary;
  ctx.beginPath();
  ctx.arc(f.x, f.y, f.down ? r * 0.82 : r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = f.alpha;
  ctx.lineWidth = 3;
  ctx.strokeStyle = p.surface;
  ctx.stroke();
  if (f.ring > 0) {
    ctx.strokeStyle = p.primary;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(f.x, f.y, r * 1.35, -Math.PI / 2, -Math.PI / 2 + f.ring * Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
