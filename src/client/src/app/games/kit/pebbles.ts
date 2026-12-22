/** One cell of a pebble: where, which stone it belongs to, and its fill. */
export interface PebbleCell {
  readonly x: number;
  readonly y: number;
  /** Cells of the same id that touch are merged into one outline. */
  readonly id: number;
  readonly color: string;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/**
 * Stones drawn as smooth pebbles: every cell rounded, with the gap between touching cells of the
 * same stone bridged so the outline reads as one shape (never a row of little squares).
 */
export function pebbles(
  ctx: CanvasRenderingContext2D,
  cells: readonly PebbleCell[],
  ox: number,
  oy: number,
  cell: number,
  alpha = 1,
): void {
  const at = new Map(cells.map((c) => [`${c.x},${c.y}`, c.id]));
  const inset = Math.max(1, cell * 0.06);
  const r = cell * 0.34;
  const body = cell - inset * 2;
  ctx.globalAlpha = alpha;
  for (const c of cells) {
    ctx.fillStyle = c.color;
    const x = ox + c.x * cell;
    const y = oy + c.y * cell;
    roundedRect(ctx, x + inset, y + inset, body, body, r);
    ctx.fill();
    if (at.get(`${c.x + 1},${c.y}`) === c.id) ctx.fillRect(x + cell - r, y + inset, r * 2, body);
    if (at.get(`${c.x},${c.y + 1}`) === c.id) ctx.fillRect(x + inset, y + cell - r, body, r * 2);
  }
  ctx.globalAlpha = 1;
}
