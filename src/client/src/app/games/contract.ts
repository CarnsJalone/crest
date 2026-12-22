/**
 * The contract between the app and a game. Nothing under `games/` except `stage/` may import
 * Angular or rxjs, so a game chunk carries no framework code and its rules could move to WASM
 * later without touching the shell. Details: docs/games.md.
 */
import type { GameId } from '../core/api/models';
import type { Direction, KeyAction } from './kit/input';
import type { GameModel, Status } from './model';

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
  /** Earlier runs of this game this person started. 0 opens the tutorial board. */
  readonly plays: number;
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
  /** Show the ghost hand acting out a good next move, once. No-op when there is none. */
  hint(): void;
  /** What the lab and the tests read. Never drawn, never stored. */
  inspect(): GameInspect;
  /** Free everything: canvas, listeners, observers, frames, timers. */
  destroy(): void;
}

/** One step the game took, in the order it took them: enough to replay the game on its model. */
export type LogEntry =
  | { readonly k: 'move'; readonly m: unknown }
  | { readonly k: 'wash' }
  | { readonly k: 'next'; readonly tier: number };

export interface GameInspect {
  readonly tier: number;
  readonly value: number;
  /** The smallest thing the person must hit, in CSS px, as laid out right now. */
  readonly minTargetPx: number;
  readonly status: Status;
  /** `model.hash` of the current state. */
  readonly hash: string;
  readonly log: readonly LogEntry[];
}

export type GameFactory = () => Game;

export type Channel = 'shape' | 'size' | 'pattern' | 'motion' | 'position' | 'color';

/** A gesture on the board, in board-relative points (0..1 of the canvas box). */
export type Gesture =
  | { readonly tap: readonly [number, number] }
  | { readonly press: readonly [number, number] }
  | { readonly swipe: Direction }
  | { readonly drag: readonly [readonly [number, number], readonly [number, number]] };

/** What the app knows about a game without loading it. Text is plain, warm and short. */
export interface GameInfo {
  readonly title: string;
  /** What you are trying to do. One sentence, at most 60 characters. */
  readonly goal: string;
  /** How to see it in your head. One sentence, at most 70 characters. */
  readonly seeIt: string;
  /** Controls, one line each, at most 60 characters. */
  readonly controls: { readonly touch: string; readonly keys: string };
  /** The ideas it teaches, in the order its first boards bring them in (1 to 4). */
  readonly skills: readonly string[];
  /** Each state the person must tell apart, and the channels that show it (two or more each). */
  readonly encodings: readonly { readonly what: string; readonly by: readonly Channel[] }[];
  /** The first board, finished by keys alone and by touch alone (the e2e tests play these). */
  readonly tutorial: { readonly keys: readonly KeyAction[]; readonly touch: readonly Gesture[] };
  /** The game moves by itself (gravity), so its loop never sleeps while it runs. */
  readonly realtime?: boolean;
  readonly load: () => Promise<GameFactory>;
  /** The rules without the screen: bots and solvers play this (games/quality). */
  readonly model: () => Promise<GameModel<unknown, unknown>>;
}

export type GameRegistry = Record<GameId, GameInfo>;
