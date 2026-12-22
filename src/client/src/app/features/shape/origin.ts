import type { ShapeItem } from '../../core/api/models';

/** Only items made in the app can be changed here; files and what ships with crest cannot. */
export const isReadOnly = (i: Pick<ShapeItem, 'origin'>): boolean => i.origin !== 'app';

export const lockText = (i: Pick<ShapeItem, 'origin'>): string =>
  i.origin === 'builtin' ? 'Built into crest' : 'From your config files';
