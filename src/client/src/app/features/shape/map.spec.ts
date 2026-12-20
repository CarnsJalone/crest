import type { ShapeItem } from '../../core/api/models';
import { curve, mapLinks } from './map';

const item = (
  kind: ShapeItem['kind'],
  id: string,
  data: Record<string, unknown> = {},
): ShapeItem => ({
  kind,
  id,
  origin: 'file',
  position: 0,
  data: { id, name: id, ...data },
});

describe('map links', () => {
  it('joins swells to breaks and breaks to principles', () => {
    const links = mapLinks(
      [item('swell', 's', { breaks: [{ id: 'a' }, { id: 'b' }] })],
      [item('break', 'a', { principles: [{ id: 'p' }] }), item('break', 'b')],
      [item('principle', 'p')],
    );
    expect(links).toEqual([
      { from: 'swell:s', to: 'break:a' },
      { from: 'swell:s', to: 'break:b' },
      { from: 'break:a', to: 'principle:p' },
    ]);
  });

  it('drops references to things that are not there', () => {
    const links = mapLinks([item('swell', 's', { breaks: [{ id: 'gone' }] })], [], []);
    expect(links).toEqual([]);
  });

  it('draws a curve that leaves and arrives horizontally', () => {
    expect(curve(0, 0, 100, 40)).toBe('M 0 0 C 50 0, 50 40, 100 40');
    expect(curve(0, 0, 10, 40)).toBe('M 0 0 C 24 0, -14 40, 10 40'); // never a tight kink
  });
});
