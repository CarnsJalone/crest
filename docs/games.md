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
  `src/api/crest/models/enums/game_id.py`: `current`, `tidepool`, `drift`, `cove`, `untangle`.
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

## The quality standard

A game is held to a written standard, and the standard is code. Every game exports a pure rules
`model` (`games/model.ts`: generate, moves, apply, status, wash, value, progress, hint, nextTier,
rote, skillsOn, invariants, hash; a deduction puzzle also a `solve` and `grade`) and a manifest in
`games/registry.ts` (`goal`, `seeIt`, `controls`, `skills`, `encodings`, `tutorial`). Registering a
game puts it under `test/client/app/games/contract.spec.ts` at once; its `test/client/app/games/quality/<id>.quality.spec.ts` (two lines,
`defineQualitySuite('<id>')`) puts it under the quality standard, and `test/client/app/games/quality.spec.ts` fails if it is missing.

- **Depth** (`quality/`): four bots play whole sessions on the bare model. A thoughtful player
  (greedy on `value`) must beat a random one and the game's own mindless habit (`rote`) by 1.5x, and
  planning ahead must beat one move at a time (one-sided Mann-Whitney, p < 0.01). Branching is
  2 to 60 and no more than three decisions in a row may be flat.
- **Fair and calm:** every board of every tier can be finished by reasoning alone; there is never a
  dead end; a board is dealt in under 50 ms; a five minute session never runs dry; thousands of
  random moves keep the invariants and replay exactly.
- **Easy to learn:** the first board takes three moves or fewer, and most first moves help; each of
  the first three boards adds at most one idea; difficulty rises and falls with how it goes and
  never drops below the first real board.
- **Feel and access:** every input is answered within one frame; targets are 44 px or more;
  nothing is told apart by color alone; no flashing; the copy never says score, lose, fail, hurry.
  Lint bans score-like names, storage, network, `Date` and `performance` in games.
- **Teaching:** the "?" button shows the goal, the picture to hold in mind and the controls, and
  "Show me" plays a ghost hand. The first time a game is played (`plays` = 0) it opens on a tutorial
  board with the ghost hand; after nine idle seconds it shows a good move, then stays quiet.

Thresholds are in `quality/thresholds.ts`. Never loosen one to make a game pass: change the game.
The `EXEMPT` table lists the few documented exceptions. `npm run games:report` prints the numbers
for every game (and a frozen copy of the old Tidepool, which must fail the depth checks, to show
the suite has teeth); `GAMES_ONLY=cove npm run games:report` measures one.

## The games

| id | What you do | Skills |
|---|---|---|
| `current` | Turn tiles so water reaches every channel; deduce, never guess. | turn, edges, pin, follow a clue |
| `tidepool` | Slide shells one step; two alike join; the next shell waits on the shore. | swipe, plan the entry |
| `drift` | Slide, turn and sink falling stones to fill a row. | slide, fill a row, plan |
| `cove` | Fit every stone into a rock pool exactly. | drag, turn, flip |
| `untangle` | Drag floats until no rope crosses another. | drag, clear every crossing |

## Size

Every game is its own lazy chunk (`<id>.game.ts`). `tools/check_budget.py` checks each game's
chunk plus the chunks it imports (not already in the first load) against **16 KB gzipped**, and that
no game is part of the first load. The service worker prefetches built chunks in the background after
install, so games also work offline.

## Adding a game

1. Add the id to `GameId` (permanent: it is an analytics key). Regenerate the OpenAPI spec and
   types (`crest openapi --write ../client/openapi.json`, `npm run api:types`).
2. A folder `src/client/src/app/games/<id>/` with `logic.ts` (exports the pure `model`),
   `render.ts`, `<id>.game.ts` (exports `createGame`, built on `kit/shell.ts`) and specs.
3. Add it, with its manifest, to `GAMES` in `games/registry.ts` (the build fails if you forget).
4. `test/client/app/games/contract.spec.ts` covers every registered game automatically (lifecycle, leaks,
   determinism, input, tutorial). For depth, fairness and onboarding add
   `test/client/app/games/quality/<id>.quality.spec.ts` (`defineQualitySuite('<id>')`) and run `npm run test:quality`. Add the game's own rules tests in `test/client/app/games/<id>/logic.spec.ts`.
5. Pilot it in the lab, ideally on a real phone, then add it to `test/e2e/games.spec.ts` and run `npm run e2e`.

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
`test/e2e/games.spec.ts` (a 4× CPU throttle with a frame-time bar; in the matrix run).

## Tests

- `test/client/app/games/contract.spec.ts`: every game through the whole lifecycle, in jsdom with a recording canvas.
- `test/client/app/games/quality/<id>.quality.spec.ts`: the standard above, on the bare models, one file per game so
  they run in parallel (`npm run test:quality`, not part of `npm test`).
  `test/client/app/games/quality.spec.ts` checks every game has one.
- `test/client/app/games/<id>/logic.spec.ts`: the rules.
- `test/client/app/games/stage/`, `test/client/app/features/wave/breaks/game-break.view.spec.ts`: the stage and the wave view.
- `test/api/test_games.py` (API): the config, the random pick and what a run stores.
- `test/e2e/games.spec.ts`: real games on the built app: play, Done, time up washing by itself
  (Playwright's clock), small phone fit, smoothness on a slow CPU.
