# Crest

## This file is the project's SOUL.md
It is the only `CLAUDE.md` for this repo. It sets the broad architectural direction, and it improves itself.
- At the end of EVERY prompt, and whenever a change happens, re-read this file and improve it: add new project-level knowledge, condense wordy entries, delete what is no longer true or relevant.
- Add broad, project-level knowledge only, not new workload specifics.
- Only improve what is worth improving; no churn for its own sake. Tell the user what changed.
- Never weaken or remove a "Hard rule" without the user's explicit approval.

## Hard rules
- **Never commit or push** unless the user asks for it in that same request.
- **A change is "done" only after a separate agent validates it.** Your own checks are not enough.
- **Keep every change source-controlled**, except personal data, which never enters git.
- **Privacy:** committed files (code, docs, examples, tests, commit messages) never contain the user's
  name, the specific habit, the production hostname/domain, or any line from the personal config, not
  even paraphrased. Those live only in `src/api/config/` (gitignored at the root and in `src/api/`,
  and dockerignored). Write example content from scratch. Run `python3 scripts/privacy_check.py` after staging, before every commit.
- Never deploy anything without asking.

## What crest is
A private web app for riding out cravings (urge surfing) and tracking every one, for a few people who each keep a private journal. The
tone is warm and never shaming. The headline stat is "waves ridden", not a streak. Mobile is a hard
requirement.
**Language:** ocean/wave/surf themed. Use a theme word wherever the meaning survives (a craving is a
wave, its cause a swell, a helper a break, getting through it riding it out, the editor is Shape).
A **break** is always the surf sense: the reef, point, sandbar or jetty a wave breaks on. It never
means a pause or rest; definitions, help text and wordplay follow that.
Action buttons stay plain ("Save", "Download") when a theme word would hide what happens.
Design: [PLAN.md](PLAN.md). Brief: [PROMPT.md](PROMPT.md) (wins on conflict; flag it).
Status and commands: [README.md](README.md). Notifications (check-backs, push, Apprise, their settings): [docs/notifications.md](docs/notifications.md); keep notification details there, not in the README.

## Architecture direction
- API-first: `/api/v1` and (later) MCP are thin adapters over one service layer in
  `src/api/crest/services/`. No HTTP calls from the app to itself; no business logic in routes.
- The config directory is the source of truth for file items: `crest.yaml` plus one YAML file per **swell** (what
  makes a wave rise), **break** (one thing that helps) and **principle** (an idea to keep in mind);
  swell -> breaks -> principles. Validated by `crest/config/` against the generated
  `src/api/schema/*.schema.json`, synced into SQLite at startup (upsert by id, archive, never delete;
  links stored per config version). Regenerate schemas after changing `crest/config/model.py`; a
  test fails on drift. Layout and fields: README "The config".
  **Built-ins** ship in `crest/builtin/` (same file format, no `crest.yaml`; loaded by
  `crest/config/builtin.py`) as the bottom layer: files > built-ins > app items, shown files, app
  items, then built-ins. They are synced at every startup (never seeded by a migration, which the
  sync would archive), read-only, left out of export, and replaced by a file with the same id. Ids are
  permanent analytics keys. Tests run on `test/api/fixtures/config`, not `examples/config`.
  **Shape** (`/shape`, `services/shape.py`) makes items in the app: they live in `config_item`, are merged
  with the files at startup (the file wins on an id clash; the app copy is dropped), validated together,
  and synced as a new config version on every write. File items are read-only in the API and UI; the
  app never writes the config dir (export is a download; `scope=app` exports only app items). Spec: `.rnd/06`, `.rnd/11`.
  **Files and the app side by side** (`.rnd/11`): ownership is per item. Links can be written from either
  end (`Break.swells`, `Principle.breaks`; `validator.joined()` folds them, sync stores the joined links),
  so an app break can join a locked file swell. Files stand alone (they never reference app items);
  app items fit around the files (`effective.merge`): refs to gone ids are left out and an invalid app
  item is set aside, never stopping startup; only the item being saved is strict. `crest.yaml` is optional
  in a config dir; without it the settings are the app's (`items.crest.origin` decides the lock, not `mode`).
  One "Add a break/principle" sheet (`.rnd/12`) picks an existing item or makes one; a link between two locked
  items is a `config_item` row of kind `link` (`ShapeService.link`), and export folds it into an owner file.
- SQLite + SQLAlchemy 2 + Alembic (history starts at one `baseline`, last flattened 2026-12-27, then normal
  linear revisions; a DB stamped by an older revision is refused. A flatten keeps the head's revision id, so up-to-date DBs carry on). Migrations run at startup, with foreign keys off
  (`migrations/env.py`; batch mode drops tables, which would otherwise cascade-delete child rows). One instance only.
- Layers: `repositories/` (SQL, return None) → `services/` (logic; each write method is one
  commit; raise `services.errors`) → `api/v1` (thin routes; errors map to 404/409/422). Services
  take `now`/`rng`; the app keeps them on `app.state` so tests can swap them.
- **One model per file** (user rule, keeps code modular and SOLID): every SQLAlchemy model gets its own
  module in `crest/models/` (`urge_session.py`, `check_back.py`, ...) and every enum its own module
  in `crest/models/enums/`; Pydantic schemas likewise where a class stands alone (a tiny private
  helper may sit beside the one class that uses it). No barrel modules of definitions:
  `models/__init__.py` only imports the model modules so `Base.metadata` is complete; code
  imports each class from its own module. Applies to every new or touched model.
- UI: an Angular SPA in `src/client/` (M6, spec `.rnd/04`; the old JinjaX/htmx/Alpine UI is gone). It talks only to `/api/v1`, using types generated from OpenAPI (`crest openapi` → `src/client/openapi.json` → `npm run api:types`; both are drift-checked). Signals, standalone,
  OnPush, zoneless; feature stores and presentational `shared/ui` components; no chart library (the few
  drawings are our own SVG and CSS). The prod build is served by FastAPI from `src/api/crest/spa/`, so there is one image. Style only with
  the semantic token utilities (`bg-surface`, `text-ink`, ...); `test/api/test_design.py` enforces contrast.
  Menus: `NAV_GROUPS` (`layout/nav.ts`) is the one list behind the side menu, the phone bar (first group), its
  More sheet and the hubs. Menu icons are our own, prefixed `nav-` so none clashes with a pickable icon.
  Pages outside the craving flow and Reports use the settings kit (`.rnd/20`): `PAGE_SETTINGS` (`page-settings`,
  wide; call `useWideFooter()`), `crest-page-header`, `crest-section` panels of `crest-row` and the other row
  components, `crest-save-row`, and `<crest-sheet [kit]="true">` for pop-ups. One row per setting, never a box
  in a box; wide/narrow follows the panel width (`@container`).
  Every UI component appears in the dev gallery. The initial CSS+JS stays under 110 KB gz (`src/api/tools/check_budget.py`; keep it lean, so new features load as lazy chunks, e.g. the check-back prompt mounts itself after first paint). Route-level stores read route params from the guard, not at construction.
- **All tests live in `test/`**, outside the packages: `api/` (pytest, run from `src/api/`; imports are
  `from api.…`), `client/` (vitest specs and their helpers, mirroring `src/client/src/`), `e2e/` and
  `container/` (the published image under podman: `run.sh --<tag>`). Commands still run from `src/api/` and `src/client/`. `test/node_modules` is a link to the client's, made by its
  `postinstall` (`tools/link-test-modules.mjs`). No test files under `src/`.
- **Tests are fast on purpose** (`.rnd/17`, how-to in `docs/dev.md`): API tests (`uv run pytest`) run on all cores
  from a pre-migrated database and use no browser. UI tests are vitest/jsdom (`npm test`) or Playwright Test in
  `test/e2e/` against a real crest (`npm run build` first; one server per worker, a new account per test,
  a private server for anything that changes the shared library). e2e never sleeps or waits for network idle
  (lint-enforced), runs with reduced motion unless a test is about motion, and fails on any console error. Keep each
  run fast: a slow test is a bug, and so is a flaky one (no retries).
  CI uses Playwright's headless Chromium, not Chrome: reproduce CI with `CREST_E2E_CHROMIUM=1`. The config
  turns font hinting off so both set text to the same widths; measured-layout tests depend on it.
- **Support** (`.rnd/22`, `docs/support.md`): per-user trusted contacts, texted through `sms:` links (the server
  sends nothing). A `trusted-contact` break is offered per user by `ConfigService(user_id=...)`, not by swell
  links, and replaces `call-a-friend` while ready; contact data never goes into events, logs, stats or exports.
  Returning notes (`.rnd/23`) are per-user rows (`next_time_note`, one per wave), returned by swell and kept
  out of events, logs, stats and exports; the ridden page saves them on leave (`canDeactivate`).
  Device (OS, browser) and deployment detection live in `src/client/src/app/core/platform/`.
- **Reports** (`.rnd/23.reports`): four tabs (Overview, What helps, Patterns, History) over
  `/api/v1/reports/*` (`services/reports.py`), no date range; each card says one thing in a sentence, then
  shows it. Two per-person tables: `report_settings` (days-since-slip count, the break suggested first)
  and `wave_plan` (one planned check-in per account, `/api/v1/plans/*`; same card and channels as
  check-backs, but not one: it exists before a wave, and stays out of events, logs, stats and exports).
- Break types are a strategy: `crest/breaks/` on the API, `features/wave/breaks/` in the app (one
  view per `BreakType`). Check-backs ("how did it go?") are server-owned rows; every channel that
  asks reads them. Outbound channels are integrations: `crest/integrations/` (one strategy per kind,
  secrets redacted in the API) fed by `services/notify.py` and the in-process worker `scheduler.py`;
  browser push (`integrations/webpush.py`, `services/push.py`, VAPID) is a built-in target that needs no setup (its contact comes from `CREST_PUBLIC_URL`, `services/push.py::contact_for`); the app shows a check-back first, the worker sends only what is still unseen. Spec: `.rnd/07` (push contact; it resumes after `.rnd/06`).
- Break flow (specs `.rnd/08`, then `.rnd/09`, current): every break is started, timed and locked (`break_run` row,
  one unfinished per wave), can be extended, ends with a configurable Done label, then a re-rate
  and three endings (rode it out / still riding = the same wave stays open and you pick another break /
  slipped). A wave holds many break runs, ordered by `position`, each keeping its swell and re-rate.
  The timer defaults to `break_minutes` in `crest.yaml` (Settings › General); a break's `minutes` overrides it.
  A run has a `pick`: `chosen`, or `capsize` (Home's "I'm about to capsize": random, started at once; may
  have no swell yet; swapping one leaves a `skipped` run that counts nowhere), or `planned` (started from
  a planned check-in). Any pick but `chosen` asks its questions afterwards, at `/s/:sid/after`, not
  `/close` (`BreakPick.asks_after`). Intensity before and after are per run (spec `.rnd/21`).
  Where a wave resumes is decided in one place, `features/wave/wave-path.ts`.
- **Games** (`.rnd/13`, details in `docs/games.md`): a game break (`type: game`) plays a TypeScript Canvas 2D
  game behind `src/client/src/app/games/contract.ts` (`mount, start, pause, resume, stop, destroy`). The API's
  `GameId` enum is the catalog and `GAMES` mirrors it; the server picks the game per run (`break_run.game`).
  One lazy chunk per game, under a 16 KB gz budget in `check_budget.py`. Only `games/kit/` may touch frames,
  timers, input, resize or randomness, and only `games/stage/` may import Angular (lint-enforced). When time is
  up the stage stops the game and a wave washes it away. No scores, streaks or losing. `/dev/games` is the lab.
  Every game exports a pure `GameModel` (`games/model.ts`) and a manifest; `test/client/app/games/quality/<id>.quality.spec.ts` (`npm run test:quality`, separate from `npm test`, one file per game) holds it to a mechanized
  depth/fairness/onboarding standard (bots vs a rote habit, solver, adaptivity). Never loosen `quality/thresholds.ts` to pass: change the game.
- **Accounts** (`.rnd/14`, `docs/auth.md`): local accounts (Argon2id) plus OIDC providers (`joserfc` + `requests`,
  `crest/auth/oidc/`), opaque cookie sessions (only the hash is stored). `/api/v1` has three routers: `public`,
  `members` (dependency `current_user`, the one seam for future API tokens) and `admins` (`require_admin`);
  `test/api/test_access.py` checks every route in the OpenAPI document, so a new route must land in the right one.
  Each user has a private journal: repositories and services take a required `user_id` (`None` only for the
  background dispatcher) and another user's id is a 404. Admins shape the one shared library. Name and
  timezone live on the account (the `crest.yaml` `profile` is deprecated: warned, never required). Providers
  are `integration` rows (`category="auth"`); one may come from `CREST_OIDC_*` (locked). Client: `AuthStore`
  is loaded by the app initializer, `authGuard`/`adminGuard`/`guestGuard` gate routes, nav items carry
  `adminOnly`, and a 401 anywhere sends the person to `/login?next=`. Browser tests get a new account per test
  (`test/e2e/fixtures`); API tests use `SignedInClient` / `owner_of(db)`.
- Build in milestone order (PLAN.md §9) and stop after each milestone with a short demo note.
  The full browser device x theme matrix with screenshot diffs (`npm run e2e:matrix`, `docs/dev.md`) runs only by hand, at a
  milestone; everyday `npm run e2e` runs the default projects (CI too).

## Repo facts
- A dev server started with `--reload` applies a new migration to the local database as soon as the file
  appears, even half-written work. Check for a running one before adding a migration, and say so.
- Standalone repo since 2026-12-20. It was moved out of a monorepo whose Kubernetes deploy
  plan was dropped before anything was deployed. Hosting and production config storage are
  open (PLAN.md §10); sign-in is built.
- PLAN.md, PROMPT.md and `.rnd/` (design briefs and implementation plans) are local-only
  (gitignored by the user's choice); they exist in the working copy but not on GitHub. `.rnd/NN.*.md` are numbered; the highest-numbered plan is the current spec (a later plan can be a detour; it says which plan resumes after it). Research behind a plan lives in `.rnd/research/` (`reports/<title>.md`, notes in `research_notes/<title>/`). Opus writes a plan; Sonnet implements it, with code and tests together, then runs every gate. Real name/email as commit author is fine; the privacy rule is about content.
- Repo is public. CI/release live in `.github/`: `ci.yml` (api, client, image build) gates `release.yml`,
  which releases every push to `main`: it takes the next patch after the newest `vX.Y.Z` tag, writes it into every
  package file with `.dev/version_bump.py`, pushes the amd64 image to `ghcr.io/carnsjalone/crest`, then pushes the tag and
  cuts a GitHub Release. **Never bump a patch version or create a tag by hand.** `main` takes only pull requests, so the bump commit
  is reachable from the tag alone and `src/version.json` on `main` lags (expected). For a minor or major, run
  `version_bump.py --minor|--major` on the branch; the merge releases that version. A new versioned file goes in its `TARGETS`. MIT licensed (`LICENSE`; holder is "Crest contributors" to keep the privacy rule).
- Designs live in `.design/` (FigCraft, `crest.figcraft`; committed, dockerignored; see `.design/README.md`).
  It is the one global design file: pages Cover, Foundations, Components (a section per `shared/ui` component),
  Mobile (393×852), Core Loop (the Home entry flows, phone then desktop, joined by arrows), Desktop (1440×1024), Logo and Scratch. Edit it through the `figcraft` MCP server and save
  with `save_file`. The open window only lets agents into the folders it was launched with, so start it from the
  repo root: `flatpak run ai.storyteller.figcraft --automation-read-root "$PWD" --automation-write-root "$PWD"
  "$PWD/.design/crest.figcraft"`, with Preferences › AI agents on (that dialog has no folder setting). Menu
  parts and icons are in the `layout/sidebar` section on Components.
  Every page outside the craving flow and Reports is built from the `layout/settings` section there: tabs, page header, then
  sections of one panel with one row per thing (label left, control right; never a box in a box). Its rules documents are the spec.
  Reports (`Reports …` frames on Mobile and Desktop) is built from `layout/reports`; the rules beside it are its spec.
  **Every design is a pair: light on the left, its dark twin beside it** (never dark in a separate row), named
  `… / Light` and `… / Dark` for screens. Colour with `Theme` variables so the twin is just the frame's mode;
  logo art is the exception (on dark: foam lettering, white one-colour wave, per `logo/GUIDELINES.md`). Its
  `Theme` variables mirror `src/client/src/styles/tokens.css`, which stays the source of truth: change both together.
  The logo is a cresting-wave illustration (the user's artwork, vectorised) used as the c of the "crest" wordmark: the c
  sits at Lora's x-height on the baseline, "rest" is Lora Bold outlined. Masters, web icons and the guide live in
  `.design/logo/` (`GUIDELINES.md`), built by `.design/logo/source/wave_kit.py`.
- Cross-platform (Windows, macOS, Linux) is required. Don't rely on OS-provided data: Windows has no
  tz database, so `tzdata` is a runtime dependency for `zoneinfo`. Use `pathlib`, never hardcode `/`.
- `.dev/prod-build.ps1` (Windows) and `.dev/prod-build.sh` (bash; keep the two in step) build the client and run the API in prod mode (the real worker, with the app-shell cache). `ng serve` also serves a push-only worker (`ngsw-config.dev.json`, no caching, so live reload stays fresh), so push can be tried in dev. User-facing setup steps live in the app (Integrations › Notifications › Setup and troubleshooting), not only in the README.
- Windows quirk: run `npm test` from PowerShell (or a Git Bash cwd with a `C:` drive-letter path); Git Bash's lowercase `/c/...` path makes vitest fail every file with "failed to find the runner".
- Tooling: uv (pinned Python 3.12) from `src/api/`; Node 22+ and npm from `src/client/`. A copied `.venv` or
  `node_modules` won't run on another machine; recreate with `uv sync` / `npm ci`. The Dockerfile is at
  the repo root and builds from the root (it compiles the Angular app first).
- `Settings` reads `.env` from the working directory, and a local `src/api/.env` may exist: anything that spawns
  a test server must run it from a temp dir and set every `CREST_*` it needs.
