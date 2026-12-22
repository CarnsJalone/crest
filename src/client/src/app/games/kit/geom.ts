export interface Square {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The biggest square that fits a `w` × `h` box with `pad` around it, centred. */
export function fitSquare(w: number, h: number, pad: number): Square {
  const size = Math.max(1, Math.min(w, h) - pad * 2);
  return { x: (w - size) / 2, y: (h - size) / 2, size };
}
