import type { ShapeItem } from '../../../../../src/client/src/app/core/api/models';
import { curve, mapLinks } from '../../../../../src/client/src/app/features/shape/map';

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
const linked = (
  kind: ShapeItem['kind'],
  id: string,
  links: string[],
  joined: string[] = [],
): ShapeItem => ({ ...item(kind, id), links, joined });

describe('map links', () => {
  it('joins swells to breaks and breaks to principles', () => {
    const links = mapLinks(
      [linked('swell', 's', ['break:a', 'break:b'])],
      [linked('break', 'a', ['principle:p']), item('break', 'b')],
      [item('principle', 'p')],
    );
    expect(links).toEqual([
      { from: 'swell:s', to: 'break:a', joined: false },
      { from: 'swell:s', to: 'break:b', joined: false },
      { from: 'break:a', to: 'principle:p', joined: false },
    ]);
  });

  it('draws links added from the other end, marked as joined', () => {
    const links = mapLinks(
      [linked('swell', 's', ['break:a', 'break:mine'], ['break:mine'])],
      [item('break', 'a'), item('break', 'mine')],
      [],
    );
    expect(links.map((l) => [l.to, l.joined])).toEqual([
      ['break:a', false],
      ['break:mine', true],
    ]);
  });

  it('ignores what is in the stored data: the effective links are the truth', () => {
    const swell = item('swell', 's', { breaks: [{ id: 'a' }] }); // no links: set aside
    expect(mapLinks([swell], [item('break', 'a')], [])).toEqual([]);
  });

  it('drops references to things that are not there', () => {
    const links = mapLinks([linked('swell', 's', ['break:gone'])], [], []);
    expect(links).toEqual([]);
  });

  it('draws a curve that leaves and arrives horizontally', () => {
    expect(curve(0, 0, 100, 40)).toBe('M 0 0 C 50 0, 50 40, 100 40');
    expect(curve(0, 0, 10, 40)).toBe('M 0 0 C 24 0, -14 40, 10 40'); // never a tight kink
  });
});
