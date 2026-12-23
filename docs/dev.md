# Developing crest

The short version is in the [README](../README.md#run-it-locally). This page has the commands.

## Run it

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
`./.dev/prod-build.sh` (bash) or `./.dev/prod-build.ps1` from the repo root (PowerShell; `-SkipBuild`,
`-Port`, `-ListenAll`, `-CleanInstall`). It compiles the client into `src/api/crest/spa/` and starts
uvicorn. To try browser notifications, see [notifications](notifications.md).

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

On Windows, run `npm test` from PowerShell (or a Git Bash cwd with a `C:` drive-letter path): Git
Bash's lowercase `/c/...` path makes vitest fail every file with "failed to find the runner".

`crest openapi --check ../client/openapi.json` (and a test) fails if the committed spec is stale;
`npm run api:check` fails if the generated TypeScript types are stale. Size budgets (gzipped; first
load 110 KB, each game 16 KB): `uv run python tools/check_budget.py`.

## Checks

All of these must pass before a change is done:

```bash
# build the client first (cd ../client && npm run build); pytest includes the browser e2e (needs Chrome)
uv run ruff check . && uv run ruff format --check . && uv run pyright && uv run pytest
```

By default each e2e test that loops over devices and themes runs once, on the first device and theme
it lists. At a milestone, run the full device x theme matrix by hand (it takes several minutes):

```bash
uv run pytest tests/e2e --matrix
```

## Database changes

Edit the models in `crest/models/`, then:

```bash
CREST_DATABASE_PATH=/tmp/autogen.db uv run alembic revision --autogenerate -m "describe change"
```

Review the generated file. `tests/test_db.py::test_models_match_migrations` fails if you forget.
Migrations run automatically at startup (`crest migrate` runs them by hand).

## Schemas

After changing `crest/config/model.py`, regenerate the JSON Schemas (`uv run crest schema --write schema`).
A test fails if they drift. See [config.md](config.md).

## Privacy: what never goes in git

The personal config (`src/api/config/`) holds the user's name, the habit and personal lines. It is
gitignored (root and `src/api/`) and dockerignored. Only `src/api/config/` is ignored:
`src/api/examples/config/` and the `crest/config/` package are ordinary tracked code. Code, docs,
examples and tests stay generic: write new wording for examples rather than paraphrasing personal
lines.

Before every commit, stage everything, then run:

```bash
python3 scripts/privacy_check.py
```

It reads every file under `src/api/config/` (and an optional, also-ignored
`src/api/config/denylist.txt`, one term per line, for words the config doesn't contain such as the
habit, hostname or username) and fails if any **staged content** contains the name, timezone or its
city, a capitalised name from the config, a personal value, or a 4-word run from one (also across
line breaks). It also fails if a personal file is staged or a staged file has unstaged edits.
`--all` audits every file in git instead of only what the next commit changes. It also warns if
your git `user.name`/`user.email` contains personal text, because commit metadata is published too.
