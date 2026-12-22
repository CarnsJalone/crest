# crest

Get over the crest of a craving, and track every wave. Design: [PLAN.md](PLAN.md). Build brief: [PROMPT.md](PROMPT.md).

## Status

| Milestone | State |
|---|---|
| M0 skeleton (settings, app factory, `/health` `/ready` `/metrics`, Dockerfile, lint/type/test) | done |
| M1 data layer (SQLAlchemy models, one Alembic baseline, SQLite pragmas) | done |
| M2 config (Pydantic models → `schema/*.schema.json`, validator, sync, `crest` CLI, example config) | done; reshaped into swells / breaks / principles (below) |
| M3 repositories, services + API v1 (`/api/v1`, OpenAPI at `/api/docs`) | done |
| M4 design system (tokens, shared components, gallery at `/dev/components`, dev only) | done |
| M5 core UI (swell → breaks → principles → close-out, slip path, PWA, mobile test matrix) | rebuilt in Angular (M6) |
| M6 Angular SPA replaces the Jinja UI, plus reports (spec `.rnd/04`) | built (API, flow, reports, Jinja removed); real-phone pass by the user pending |
| M7 Shape: make swells, breaks and principles in the app, preview the YAML, download it (spec `.rnd/06`) | built; validation pending |
| M8 Settings menu, break types, check-backs (spec `.rnd/07`, phases 1–5) | built; validation pending |
| M9–M10 (deploy, MCP) | not started |

CI is not set up yet (planned with deploy, M8). Hosting, login and production config storage are open
decisions: [PLAN.md §10](PLAN.md). Sign-in is built (below).

## Local development

```bash
cd src/api
uv sync                               # needs uv; it fetches Python 3.12 itself. Never copy a .venv between machines
cp .env.example .env                  # optional; defaults work
# put your personal config in config/ (gitignored + dockerignored); else dev uses examples/config
uv run crest validate config
uv run uvicorn crest.main:create_app --factory --reload
# http://127.0.0.1:8000/ready, /api/docs
```

To run it the way production does (one process, the built app, `CREST_ENV=prod`), use
`./.dev/prod-build.ps1` from the repo root (PowerShell; `-SkipBuild`, `-Port`, `-ListenAll`, `-CleanInstall`). It
compiles the client into `src/api/crest/spa/` and starts uvicorn. To try browser notifications, see
[Notifications](docs/notifications.md).

The web app is an Angular SPA in `src/client/` (Node 22+, `.nvmrc`). It only talks to `/api/v1`.

```bash
cd src/client   # from the repo root
npm ci
npm start            # ng serve on :4200, proxies /api to the API on :8000
npm run build        # production build -> src/api/crest/spa (FastAPI serves it; one deployable)
npm run lint && npm test
# After changing an API route or schema:
(cd ../api && uv run crest openapi --write ../client/openapi.json) && npm run api:types
```

`crest openapi --check ../client/openapi.json` (and a test) fails if the committed spec is stale;
`npm run api:check` fails if the generated TypeScript types are stale. Size budgets (gzipped; first load 110 KB, each game 16 KB):
`uv run python tools/check_budget.py`.

Checks (all must pass before a milestone is done):

```bash
# build the client first (cd ../client && npm run build); pytest includes the browser e2e (needs Chrome)
uv run ruff check . && uv run ruff format --check . && uv run pyright && uv run pytest
```

By default each e2e test that loops over devices and themes runs once, on the first device and theme
it lists. At a milestone, run the full device x theme matrix by hand (it takes several minutes):

```bash
uv run pytest tests/e2e --matrix
```

## The config

What guides the app is a folder of small YAML files, not one big file. Three kinds of thing:

- a **swell** is what is making the wave rise ("bored and restless", "late and can't switch off");
- a **break** is what a wave breaks on, like a reef or a jetty: one thing that helps ("take a short
  walk", "splash cold water on your face");
- a **principle** is an idea to keep in mind along the way ("urges pass").

You see the swells; each swell offers some breaks; each break can carry principles. A break can be
offered by several swells, and "I can't decide" (a random pick among a swell's breaks) is built into
every swell, so it is never written in YAML.

```
config/                      # CREST_CONFIG_DIR (default: config/). Personal: never committed.
  crest.yaml                 # who it is for + small global settings
  swells/      10.bored.swell.yaml          20.late-night.swell.yaml
  breaks/      10.short-walk.break.yaml     20.call-a-friend.break.yaml
  principles/  10.urges-pass.principle.yaml
```

A small example lives in [src/api/examples/config/](src/api/examples/config): a swell of its own
that lists built-in breaks, and a file that replaces a built-in break. Copy it to `src/api/config/`
and rewrite the words. If `config/` has no `crest.yaml`, dev and test fall back to the example; with
`CREST_ENV=prod` the app runs on the built-ins plus what you make in Shape (or refuses to start when
`CREST_CONFIG_MODE=files`).

**`crest.yaml` is optional.** A config dir counts as found when it holds `crest.yaml` or any of
`swells/`, `breaks/`, `principles/`. With `crest.yaml`, the settings (name, greetings, timers) come
from it and are locked in the app. Without it, the settings are the app's: edit them in Settings
and Shape. That way items can live in git while the personal settings stay in the database.

**Files and the app, side by side.** Ownership is per item. A file item is locked in the app; what
you make in Shape sits next to it and can link to it (an app break can join a file swell). The
files stand alone: a file may only point at other files and built-ins, never at an app item, so a
lost database never breaks them. App items fit around the files: if a file item an app item points
at goes away, that link is left out (it returns with the item); an app item that is invalid because
of that is *set aside* (not in use, shown as "Needs a fix" in Shape) instead of stopping startup.
Only errors in the files stop the app.

**Files.** `[N.]name.<kind>.yaml` inside the matching folder. The optional number sets display order
(lowest first; unnumbered files come after, by name). The `id` *inside* the file is the real key;
renaming a file changes nothing, but renaming an `id` makes a new item and starts its history over.
Anything else in those folders is an error (dotfiles are ignored). Unknown keys and duplicate keys
are errors too, so a typo fails loudly instead of vanishing.

```yaml
# crest.yaml
greetings: ["Hello there. Come on in."]        # one is picked at random; {name} is replaced
check_back_minutes: 15                      # how long a wave can sit open before "how did it go?"
break_minutes: 3                            # default timer for a break that sets no `minutes` of its own
```

```yaml
# swells/10.bored.swell.yaml
id: bored                   # lowercase-kebab, stable
name: Bored and restless
description: Nothing to do, and the urge is filling the gap.   # optional
icon: cloud                 # optional Lucide id (see src/client/src/app/shared/ui/icon/icon-set.ts); unknown falls back to a circle
intensity: true             # optional, default true. false = no 1-10 rating for this swell
breaks:                     # shown in this order; may be left out if breaks join it (below)
  - id: short-walk
```

Links can be written from either end. A break can name the swells it helps with, and a principle the
breaks it shows with, so something new can join a swell or break that is locked (in a file or built
in) without editing it. The links are the union of both ends: the swell's own `breaks` first, then
the breaks that name it in `swells`, in display order. A swell still needs at least one break once
the links are joined.

```yaml
# breaks/20.sit-outside.break.yaml
id: sit-outside
name: Sit outside for a few minutes
swells:                     # optional: swells this break joins
  - id: bored
```

A principle does the same with `breaks:` (only for `scope: break`; a `global` principle already
shows everywhere).

```yaml
# breaks/10.short-walk.break.yaml
id: short-walk
name: Take a short walk
description: Step outside for a few minutes. Leave your phone behind if you can.
type: background-task       # optional. guided-instructions (default) | background-task | game
minutes: 3                  # optional, any type: this break's timer (default: break_minutes)
start_label: Head out       # optional: the start button text (default: the type's own)
done_label: I'm back        # optional: the done button text, e.g. "I sent the text"
principles:                 # optional: shown on the break's page
  - id: change-the-scene
```

Every break is started (the start button locks you into it), timed, and ended with a Done button.
`minutes`, `start_label` and `done_label` work on every type. The start and done texts default to
what the type says (guided: Start / Done; background task: Start / I'm back). While it runs you can
add +1, +3, +5 or +10 minutes. After Done you re-rate the wave and pick one of three endings: I rode
it out, I'm still riding (the wave stays open and you pick another break; a wave keeps its breaks in
order, each with its own re-rating), or I slipped. Only "I rode it out" counts a wave as ridden.
`break_minutes` in `crest.yaml` (Settings › General in the app) is the default timer.

A break's `type` decides how it is done:

- `guided-instructions` (the default): read it and press Done, or give it `steps` (one at a time, each
  with an optional `seconds` timer). Steps only apply to this type.
- `background-task`: go do it away from the screen; the timer brings you back.
- `game`: a short game that fills the screen until the timer runs out, then a wave washes it away.
  The game is picked at random each time; `games: [current]` (a list of game ids) narrows the pool, or
  pins one. Only for this type. See [Games](docs/games.md).

```yaml
# breaks/60.box-breathing.break.yaml (a guided break with steps)
id: box-breathing
name: "Box breathing: in 4, hold 4, out 4, hold 4"
steps:
  - { text: Breathe in slowly through your nose., seconds: 4 }
  - { text: Hold it gently., seconds: 4 }
```

```yaml
# principles/30.change-the-scene.principle.yaml
id: change-the-scene
name: Change the scene
description: A new place or a new rhythm interrupts the loop.
scope: break                # break (default) = only with breaks that list it
                            # global = also behind "Remember why" on every swell and break page
```

**Built-in items**

Every install ships with a set of swells, breaks and principles (`src/api/crest/builtin/`, see its
README), so crest is useful with no config files at all. They sit underneath your own:

- your files come first, then what you make in Shape, then the built-ins;
- a file with the same `id` as a built-in **replaces** it; remove the file and the built-in returns;
- you can't make an item in Shape with a built-in's `id`, and built-ins are read-only;
- export leaves out built-ins that nothing replaces (they ship with crest).

**Checking and tooling**

- `uv run crest validate config` reports every problem at once, with file and field. Errors stop the
  app from starting; warnings (an unused break, a `global` principle also listed on a break, a
  filename that disagrees with its `id`) are only logged.
- The files have JSON Schemas in `schema/{crest,swell,break,principle}.schema.json`, generated from
  `crest/config/model.py` (`uv run crest schema --write schema`; a test and the Docker build fail
  if stale). Each example file starts with a `# yaml-language-server: $schema=...` line so editors
  that understand it (VS Code's YAML extension) give completion and inline errors.
- Startup syncs the config into SQLite: upsert by `id`, **archive (never delete)** what disappeared,
  and store the links between swells, breaks and principles per config version, so every past wave
  still shows the setup it was ridden with. Changing nothing changes nothing (same content hash).
- Over HTTP: `GET /api/v1/swells`, `/swells/{id}`, `/swells/{id}/random`, `/breaks/{id}`,
  `/principles?scope=global`, `POST /api/v1/sessions/{id}/breaks/{break}/start` (answers with the run and its
  `ends_at`; 409 `break_active` if one is running), `.../breaks/active/extend`, `.../breaks/active/finish`,
  `POST /api/v1/sessions/{id}/still-riding` ("I'm still riding": same wave, the rating goes on the break just finished), and `POST /api/v1/config/validate` to check a config
  without saving it. Check-back routes are in [Notifications](docs/notifications.md#api).

### Games

A game break is a small puzzle for your eyes and hands, played for the break's timer and ended by a
wave. Two ship with crest (Current and Tidepool), built into one "Play a quick game" break. They are
lazy-loaded, a few KB each, with no scores and no losing. How they work, how to add one and how to
test one on its own (the game lab): [docs/games.md](docs/games.md).

### Sign-in and accounts

crest has local accounts and optional OIDC providers (Authelia, Authentik, Keycloak and others).
The first visit makes the admin; each person's waves, reports and check-backs are private to them.
Name and time zone belong to the account (Settings › Account); a `profile:` block in `crest.yaml` is
deprecated and only warned about. Setup, roles, provider rules, recovery commands and the `CREST_*`
settings (`CREST_SESSION_DAYS`, `CREST_ADMIN_USERNAME`, `CREST_ADMIN_PASSWORD`, `CREST_OIDC_*`):
[docs/auth.md](docs/auth.md).

### Notifications

Check-backs ("how did it go?") reach you in the open app, as browser notifications, or through
Apprise (email, chat and more). How it works, setup and settings:
[docs/notifications.md](docs/notifications.md).

### Shape: editing in the app

`/settings/shape` (Settings › Shape; the old `/shape` link redirects) lets you add swells, breaks and principles without touching files.

- **Two kinds of item.** From your config files (locked, greyed out, read-only) and made in the app
  (stored in the database, live the moment they are saved). They are validated together, so a swell made in
  the app can use a break from your files. If the same id later appears in a file, the file wins.
- **Modes** (`CREST_CONFIG_MODE`, default `auto`): `files` when a config directory is found,
  otherwise `app`, where everything (name, greetings and all) is made in Shape. `CREST_EDITOR_WRITES=false`
  makes a file-driven deployment strictly read-only.
- **Add a break you already have.** "Add a break" (on the overview, on a swell page, or in a swell's
  form) opens one sheet: pick a break from yours, your files or the built-ins, or make a new one
  (a break's principles work the same way). Joining two locked items (a built-in break on a file
  swell) is stored as an *app link*, a `config_item` row of kind `link` with id `lnk-<16 hex>`; with
  an app item at either end the link is written into that item instead. App links add to the
  effective links, can be removed in the app (links written in files can't), and export folds them
  into the owner: `scope=all` puts them in its file, `scope=app` puts them in an app item when
  there is one, else replaces the owner's file (it says which) or writes a built-in as an override.
- **Bring it ashore.** The download is a zip of your whole config as YAML files (or, with
  `scope=app` / "Only what I made here", just the items made in the app, numbered to follow the
  files already there, and `crest.yaml` only if the app owns it). It comes with step-by-step
  directions worked out for this server (container or not, where the config folder is, git). The app
  never writes the config folder itself. After you copy the files in and restart, those items come
  from your files.
- API: `GET /api/v1/shape`, `POST|PUT|DELETE /shape/{kind}[/{id}]`, `POST /shape/{kind}/order`,
  `POST /shape/links` (`{from, to}` as `swell:<id>` / `break:<id>`) and `DELETE /shape/links?from=&to=`,
  `POST /shape/preview`, `GET /shape/export?scope=all|app` (JSON with `directions`) and
  `/shape/export.zip?scope=all|app`.

## Database changes

Edit the models in `crest/models/`, then:

```bash
CREST_DATABASE_PATH=/tmp/autogen.db uv run alembic revision --autogenerate -m "describe change"
```

Review the generated file. `tests/test_db.py::test_models_match_migrations` fails if you forget.
Migrations run automatically at startup (`crest migrate` runs them by hand).

## Image

```bash
docker build -t crest:$(grep -m1 '^version' src/api/pyproject.toml | cut -d'"' -f2) .   # context = repo root
```

The build compiles the Angular app first. It fails if the API types, a schema or the example config
is stale or invalid, or the first-load budget is exceeded. The image never contains the
personal config: mount the folder read-only at `/config` and a persistent volume at `/data`. In prod
(`CREST_ENV=prod`, the image default) a missing or invalid config stops startup.

## Privacy: what never goes in git

The personal config (`src/api/config/`) holds the user's name, the habit and personal lines. It is
gitignored (root and `src/api/`) and dockerignored. Only `src/api/config/` is ignored: `src/api/examples/config/`
and the `crest/config/` package are ordinary tracked code. Code, docs, examples and tests stay generic: write new
wording for examples rather than paraphrasing personal lines.

Before every commit, stage everything, then run:

```bash
python3 scripts/privacy_check.py
```

It reads every file under `src/api/config/` (and an optional,
also-ignored `src/api/config/denylist.txt`, one term per line, for words the config doesn't contain such
as the habit, hostname or username) and fails if any **staged content** contains the name, timezone
or its city, a capitalised name from the config, a personal value, or a 4-word run from one (also
across line breaks). It also fails if a
personal file is staged or a staged file has unstaged edits.
`--all` audits every file in git instead of only what the next commit changes. It also warns if your
git `user.name`/`user.email` contains personal text, because commit metadata is published too.
