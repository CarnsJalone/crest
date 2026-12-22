# Games

A game break is a short puzzle that fills the screen for the break's timer. When time is up (or
you press "I'm done") a wave washes over it, and the app moves on to "How's the wave now?". Games
are built to be small, fast to load, and calm: no scores, streaks, levels or rewards, and no losing
(a full or stuck board is washed clear and play goes on).

## Using them

- The built-in **Play a quick game** break offers a different game each time (never the one you
  played last, when there is a choice). It is offered on a few swells; add it to others in Shape.
- Make your own game break in Shape ("Play a game"), or in a config file:

  ```yaml
  id: puzzle-time
  name: A puzzle
  type: game
  games: [tidepool]   # optional: the games to pick from; none = any; one = always that one
  minutes: 3
  ```

- `games` only applies to `type: game`. Ids are the `GameId` enum in
  `src/api/crest/models/enums/game_id.py`: `current`, `tidepool`.
- The run keeps which game it picked (`break_run.game`, also on the `break_started` event), so a
  reload brings the same board back (the board's seed comes from the run id).

## The contract

Games are plain TypeScript on a 2D canvas, behind `src/client/src/app/games/contract.ts`:

```
mount(ctx) → start() → (pause() ⇄ resume())* → stop() → destroy()
```

- `mount` builds and draws the first board; no input until `start`.
- `pause` / `resume`: the tab is hidden / back. Draw nothing while paused.
- `stop()` takes no more input, lets the current move land, and resolves when the board is still.
  The stage waits at most 600 ms, then washes anyway.
- `destroy` may come from any state and twice, and frees everything.

Rules every game follows (lint enforces most):

- **No Angular, no rxjs** outside `games/stage/`. A game chunk carries no framework.
- **Frames, timers, input and resizing only through `games/kit/`.** That is what makes leaks
  countable (`kit/debug.ts`). Games may not call `requestAnimationFrame`, `setTimeout`,
  `addEventListener`, `ResizeObserver` or `Math.random`.
- `logic.ts` is pure (no `window`, `document`, ...), so the rules are tested without a screen.
- **Seeded randomness only** (`kit/rng.ts`): the same seed is the same game.
- **Draw only when something changes.** The kit loop sleeps when a frame returns false.
- Colors come from `ctx.palette` (the app's theme tokens); canvas resolution is capped at 2×.
- Honor `ctx.reducedMotion`: durations go to 0.
- Tell tiers or states apart by shape and size, not by color alone.

`games/stage/game-stage.component.ts` is the one Angular adapter: it loads the game (2.5 s limit),
mounts it, starts and pauses it, and runs the ending (stop → wash → destroy). A wave and the lab
use the same stage. If a game cannot load or throws, the break page falls back to its own timer and
Done button: a wave is never lost to a broken game.

## Size

Every game is its own lazy chunk (`<id>.game.ts`). `tools/check_budget.py` checks each game's
chunk plus the chunks it imports (not already in the first load) against **16 KB gzipped**, and that
no game is part of the first load. The service worker prefetches built chunks in the background after
install, so games also work offline.

## Adding a game

1. Add the id to `GameId` (permanent: it is an analytics key). Regenerate the OpenAPI spec and
   types (`crest openapi --write ../client/openapi.json`, `npm run api:types`).
2. A folder `src/client/src/app/games/<id>/` with `logic.ts`, `render.ts`, `<id>.game.ts` (exports
   `createGame`) and specs.
3. Add it to `GAMES` in `games/registry.ts` (the build fails if you forget).
4. `games/contract.spec.ts` covers every registered game automatically (lifecycle, leaks,
   determinism, input, reduced motion). Add the game's own rules tests next to `logic.ts`.
5. Pilot it in the lab, ideally on a real phone, then run the e2e tests.

## The game lab

`ng serve`, then `/dev/games` (dev builds only). It plays any game on the real stage with no wave,
no API calls and nothing saved: choose a game, seed and timer, a phone-sized frame, and a reduced
motion override; Start, Pause, Resume, Time's up, Restart (same seed) and New board. It shows chunk
load and mount times, frame times (p50, p95, max, slow frames), long tasks, the canvas size and
memory, the kit's leak counters (all back to their start values after Restart or the wash), and a
log with any errors. `?game=current&seed=42&t=60` opens a setup directly (`t` is seconds, `0` for
none).

To try it on a phone: `ng serve --host 0.0.0.0`, then open `http://<your-computer>:4200/dev/games`
on the phone. Dev builds are slower than production; the prod build is measured by
`tests/e2e/test_games.py` (a 4× CPU throttle with a frame-time bar).

## Tests

- `games/contract.spec.ts`: every game through the whole lifecycle, in jsdom with a recording canvas.
- `games/<id>/logic.spec.ts`: the rules.
- `games/stage/`, `features/wave/breaks/game-break.view.spec.ts`: the stage and the wave view.
- `tests/test_games.py` (API): the config, the random pick and what a run stores.
- `tests/e2e/test_games.py`: real games on the built app: play, Done, time up washing by itself
  (Playwright's clock), small phone fit, smoothness on a slow CPU.
