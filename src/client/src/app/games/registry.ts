import type { GameRegistry } from './contract';

/**
 * Every game, each its own lazy chunk (`<id>.game.ts`). A `Record<GameId, ...>`, so the build
 * fails when the API's `GameId` has a game this list lacks.
 */
export const GAMES: GameRegistry = {
  current: {
    title: 'Current',
    howTo: 'Tap a tile to turn it. Join every channel to the spring.',
    load: () => import('./current/current.game').then((m) => m.createGame),
  },
  tidepool: {
    title: 'Tidepool',
    howTo: 'Swipe to slide the shells. Two alike become one bigger.',
    load: () => import('./tidepool/tidepool.game').then((m) => m.createGame),
  },
};
