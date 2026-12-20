import type { ShapeItem } from '../../core/api/models';

export interface Link {
  from: string; // `kind:id`
  to: string;
}

const refs = (item: ShapeItem, key: string): string[] =>
  ((item.data[key] as { id: string }[] | undefined) ?? []).map((r) => r.id);

/** swell -> break and break -> principle, as `kind:id` pairs. Unknown targets are dropped. */
export function mapLinks(
  swells: ShapeItem[],
  breaks: ShapeItem[],
  principles: ShapeItem[],
): Link[] {
  const known = new Set([...breaks, ...principles].map((i) => `${i.kind}:${i.id}`));
  const links: Link[] = [];
  for (const s of swells)
    for (const b of refs(s, 'breaks')) links.push({ from: `swell:${s.id}`, to: `break:${b}` });
  for (const b of breaks)
    for (const p of refs(b, 'principles'))
      links.push({ from: `break:${b.id}`, to: `principle:${p}` });
  return links.filter((l) => known.has(l.to));
}

/** A smooth S-curve from the right edge of one card to the left edge of the next column's card. */
export function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
