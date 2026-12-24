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
# API (src/api): lint, types, and the tests, which run in parallel and use no browser
uv run ruff check . ../../test && uv run ruff format --check . ../../test && uv run pyright && uv run pytest

# Client (src/client)
npm run lint && npm run api:check && npm run e2e:types
npm test                # unit and component tests (vitest, jsdom): about 20 s
npm run test:quality    # the games' quality standard, one file per game, in parallel: about 30 s
npm run build && npm run e2e   # real browser tests of the built app (below): about 1 minute
```

`uv run pytest` runs on all cores (`-n auto`). Use `-n0` to debug one test (pdb, `-x`). Each test's
database starts as a copy of one that is migrated once; mark a test `empty_db` to migrate it from
nothing.

## Versions and releases

**You never bump the version for a normal change.** Every merge to `main` is released as the next
patch: the release workflow picks the version from the newest `vX.Y.Z` tag, writes it into every
package file (`.dev/version_bump.py`), runs CI, pushes the image to ghcr.io, and creates the tag
and the GitHub Release. Don't create tags by hand.

`main` only takes pull requests, so the workflow does not commit the bump there. It is one commit
on top of `main` that only the tag points to: the image and the tag have the right version, while
`src/version.json` on `main` stays behind. That is expected; the tags are what counts.

For a **minor or major** release, choose it on your branch and commit the result; the merge
releases exactly that version, and patches carry on from it:

```bash
git fetch --tags
python .dev/version_bump.py --minor          # or --major: edits the files only
python .dev/version_bump.py --minor --push   # or, from a clean main: commit, tag and push
```

If a release fails, use **Re-run failed jobs** on its run, or let the next merge carry the changes.
If that is refused because something newer has been released since, use **Re-run all jobs**: it
picks a new version, or does nothing when the commit is already in the latest release.

## Browser tests

`test/e2e/` holds Playwright Test (TypeScript) tests of the built app against a real crest.
They need `npm run build` first (the run says so if it is missing or stale) and Chrome
(`CREST_E2E_CHROMIUM=1` uses Playwright's own Chromium after `npx playwright install chromium`).

- Each worker starts its own crest on a free port, in a temp dir, with its own database; it never
  reads `src/api/.env` or your `CREST_*` variables. Each test gets a new account on it
  (`role` is `admin` unless a test says otherwise), so tests do not share waves.
- A test that changes the shared library, restarts the server, or needs no account yet takes a
  server of its own: `test.use({ own: { kind: 'app' } })`. See `test/e2e/fixtures/`.
- Animations are off (`reducedMotion`) unless a test is about motion. Never sleep or wait for the
  network to go quiet: wait for what the test expects (lint enforces it). Use `page.clock` for time.
- Tags choose where a test runs. Untagged: once, on a Pixel 7 in light. `@layout`: also on a 320 px
  phone and a desktop in dark. `@pinned`: the test picks its own device (`support/devices.ts`).
  `@matrix`: every device and theme in the matrix. `@slow`: matrix run only.
- A console error or page error fails a test. A test that expects one (a deliberate 404 or 409) sets
  `strictErrors: false`.

```bash
npm run e2e                  # everyday: about 1 minute
npm run e2e:matrix           # by hand, at a milestone: 7 devices x light/dark, screenshot diffs
npm run e2e:matrix -- --update-snapshots   # after an intended visual change
npm run e2e:ui               # Playwright's UI mode, to watch and debug
```

Screenshot baselines are per platform (`test/e2e/__screenshots__/<platform>/`), so run the matrix on
your own OS, and a new platform starts by writing its own with `--update-snapshots`. A failing
test leaves a screenshot in `test-results/` (set `CREST_E2E_TRACE=on` for a trace).

## Container tests

`test/container/` checks that the published image is reachable and configurable for someone who pulls
it. It needs podman and uv; plain `uv run pytest` does not run these.

```bash
./test/container/run.sh --0.2.2               # pull that tag from ghcr.io and test it (--latest works)
./test/container/run.sh --0.2.2 -k config     # extra arguments go to pytest
./test/container/run.sh --0.2.2 -n0 -k stops  # one test, without parallel workers
```

`run.sh` reads the image name from your git `origin`; set `CREST_IMAGE` (no tag) to test another. It
always pulls. To test a local build before a release:

```bash
podman build -t crest:dev .                   # from the repo root
cd src/api && uv run pytest ../../test/container --image crest:dev -n 4 -rxX
```

Each test starts its own container on a random local port and removes what it made, by name; a
failure prints that container's logs.

Releases up to 0.2.2 have three **known gaps**: with no `/data` mount, or one that is not writable,
they end in a traceback, and an upper-case `CREST_LOG_LEVEL` stops startup. Those tests are `xfail`
on those versions only; on a newer release or a local build they must pass.

## Database changes

Edit the models in `crest/models/`, then:

```bash
CREST_DATABASE_PATH=/tmp/autogen.db uv run alembic revision --autogenerate -m "describe change"
```

Review the generated file. `test/api/test_db.py::test_models_match_migrations` fails if you forget.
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
