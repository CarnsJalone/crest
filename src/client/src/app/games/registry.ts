import type { GameRegistry } from './contract';
import type { AnyModel } from './model';

const asAny = (m: unknown): AnyModel => m as AnyModel;

/**
 * Every game, each its own lazy chunk (`<id>.game.ts`). A `Record<GameId, ...>`, so the build
 * fails when the API's `GameId` has a game this list lacks. The text is plain, warm and short;
 * `games/quality.spec.ts` holds every entry to the standard (docs/games.md).
 */
export const GAMES: GameRegistry = {
  current: {
    title: 'Current',
    goal: 'Turn tiles so water reaches every channel.',
    seeIt: 'Picture the path from the spring before you turn.',
    controls: {
      touch: 'Tap to turn. Hold to pin a tile you are sure of.',
      keys: 'Arrows to move, Space to turn, L to pin.',
    },
    skills: [
      'Turn a tile',
      'Edges only fit one way',
      'Pin what you are sure of',
      'Follow one clue to the next',
    ],
    encodings: [
      { what: 'Water on a tile', by: ['pattern', 'color'] },
      { what: 'A pinned tile', by: ['shape', 'position'] },
      { what: 'A reef wall', by: ['shape', 'position'] },
      { what: 'Water spilling out', by: ['shape', 'position'] },
    ],
    // The first board: one tile, right of the spring, is a turn away from done.
    tutorial: { keys: ['right', 'select'], touch: [{ tap: [0.81, 0.5] }] },
    load: () => import('./current/current.game').then((m) => m.createGame),
    model: () => import('./current/logic').then((m) => asAny(m.model)),
  },
  tidepool: {
    title: 'Tidepool',
    goal: 'Swipe to slide. Two alike join into a bigger one.',
    seeIt: 'Watch the next shell, and picture where your swipe will land it.',
    controls: {
      touch: 'Swipe anywhere on the board.',
      keys: 'Arrow keys, or W A S D.',
    },
    skills: ['Swipe: two alike join', 'The next shell comes in where you swipe from'],
    encodings: [
      { what: 'Each kind of shell', by: ['shape', 'size'] },
      { what: 'A rock', by: ['shape', 'pattern'] },
      { what: 'The waiting shell', by: ['position', 'size'] },
    ],
    // The first board: the top row is all grains; one swipe left joins them in pairs.
    tutorial: { keys: ['left'], touch: [{ swipe: 'left' }] },
    load: () => import('./tidepool/tidepool.game').then((m) => m.createGame),
    model: () => import('./tidepool/logic').then((m) => asAny(m.model)),
  },
  drift: {
    title: 'Drift',
    goal: 'Slide, turn and sink the stones to fill a whole row.',
    seeIt: 'Picture where the stone will rest before you let it go.',
    controls: {
      touch: 'Drag sideways to slide. Tap to turn. Swipe down to sink.',
      keys: 'Left and right slide, Up turns, Down sinks.',
    },
    skills: ['Slide and sink', 'Fill a row to lift it', 'Plan for the coming stone'],
    encodings: [
      { what: 'Each kind of stone', by: ['shape', 'size'] },
      { what: 'The coming stone', by: ['position', 'shape'] },
    ],
    // The first board: a bar of four, one column left of the gap in the bottom row.
    tutorial: {
      keys: ['right', 'down'],
      touch: [
        {
          drag: [
            [0.5, 0.4],
            [0.57, 0.4],
          ],
        },
        { swipe: 'down' },
      ],
    },
    realtime: true,
    load: () => import('./drift/drift.game').then((m) => m.createGame),
    model: () => import('./drift/logic').then((m) => asAny(m.model)),
  },
  cove: {
    title: 'Cove',
    goal: 'Fit every stone into the rock pool until it is full.',
    seeIt: 'Turn each stone in your head to find where it fits.',
    controls: {
      touch: 'Drag a stone in. Tap to turn. Hold to flip.',
      keys: 'Left and right pick, R turns, F flips, Space sets.',
    },
    skills: ['Drag a stone in', 'Tap to turn', 'Hold to flip'],
    encodings: [
      { what: 'Each stone', by: ['shape', 'color'] },
      { what: 'A stone that will not fit', by: ['motion', 'pattern'] },
    ],
    // The first board: one stone is in; the other goes in as it lies.
    tutorial: {
      keys: ['select', 'select'],
      touch: [
        {
          drag: [
            [0.5, 0.78],
            [0.5, 0.47],
          ],
        },
      ],
    },
    load: () => import('./cove/cove.game').then((m) => m.createGame),
    model: () => import('./cove/logic').then((m) => asAny(m.model)),
  },
  untangle: {
    title: 'Untangle',
    goal: 'Drag the floats until no rope crosses another.',
    seeIt: 'A dashed rope crosses another. Clear every dashed one.',
    controls: {
      touch: 'Drag a float to a new spot.',
      keys: 'Arrows pick a float, Space lifts it and sets it down.',
    },
    skills: ['Drag a float', 'Clear every crossing'],
    encodings: [
      { what: 'A rope that crosses', by: ['pattern', 'color'] },
      { what: 'The float you hold', by: ['size', 'color'] },
    ],
    // The first board: two ropes cross in a plus; one float, moved left, frees them.
    tutorial: {
      keys: ['select', 'left', 'left', 'left', 'left', 'select'],
      touch: [
        {
          drag: [
            [0.59, 0.5],
            [0.41, 0.5],
          ],
        },
      ],
    },
    load: () => import('./untangle/untangle.game').then((m) => m.createGame),
    model: () => import('./untangle/logic').then((m) => asAny(m.model)),
  },
};
