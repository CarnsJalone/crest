/**
 * The contract between the app and a game. Nothing under `games/` except `stage/` may import
 * Angular or rxjs, so a game chunk carries no framework code and its rules could move to WASM
 * later without touching the shell. Details: docs/games.md.
 */
import type { GameId } from '../core/api/models';

/** Colors read from the app's semantic tokens, so games follow the theme and pass contrast. */
export interface GamePalette {
  readonly bg: string;
  readonly surface: string;
  readonly raised: string;
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly lineStrong: string;
  readonly primary: string;
  readonly onPrimary: string;
  readonly primarySoft: string;
  readonly sand: string;
  readonly onSand: string;
  readonly coral: string;
  readonly focus: string;
}

export interface GameContext {
  /** A sized box. The game adds one canvas to it and removes it on destroy. */
  readonly host: HTMLElement;
  /** uint32. The same seed gives the same game: never use Math.random. */
  readonly seed: number;
  readonly reducedMotion: boolean;
  readonly palette: GamePalette;
  /** Say something to screen readers (a polite live region the stage owns). Use sparingly. */
  readonly announce: (text: string) => void;
}

/**
 * One game. The stage calls: mount → start → (pause ⇄ resume)* → stop → destroy.
 * destroy may come from any state, and twice. Every call after destroy is a no-op.
 */
export interface Game {
  /** Build the first board and draw it. No input until start. */
  mount(ctx: GameContext): void;
  start(): void;
  /** Freeze input and animation (tab hidden). Draw nothing while paused. */
  pause(): void;
  resume(): void;
  /**
   * Time is up or the person is done: take no more input, let the current move land, and
   * resolve when the board is still. The stage waits at most 600 ms, then washes anyway.
   */
  stop(): Promise<void>;
  /** Free everything: canvas, listeners, observers, frames, timers. */
  destroy(): void;
}

export type GameFactory = () => Game;

/** What the app knows about a game without loading it. */
export interface GameInfo {
  readonly title: string;
  /** One line, shown under the title while playing. */
  readonly howTo: string;
  readonly load: () => Promise<GameFactory>;
}

export type GameRegistry = Record<GameId, GameInfo>;
