import type { ShapeItem } from '../../core/api/models';

export interface Link {
  from: string; // `kind:id`
  to: string;
  /** Written from the other end (a break naming its swell), so drawn dashed. */
  joined: boolean;
}

/**
 * swell -> break and break -> principle, as `kind:id` pairs, from each item's effective `links`
 * (so links added from the other end are drawn too). Unknown targets are dropped.
 */
export function mapLinks(
  swells: ShapeItem[],
  breaks: ShapeItem[],
  principles: ShapeItem[],
): Link[] {
  const known = new Set([...breaks, ...principles].map((i) => `${i.kind}:${i.id}`));
  const links: Link[] = [];
  for (const item of [...swells, ...breaks]) {
    const added = new Set(item.joined ?? []);
    for (const to of item.links ?? [])
      links.push({ from: `${item.kind}:${item.id}`, to, joined: added.has(to) });
  }
  return links.filter((l) => known.has(l.to));
}

/** A smooth S-curve from the right edge of one card to the left edge of the next column's card. */
export function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
