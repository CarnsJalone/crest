# crest

Get over the crest of a craving, and track every wave. Design: [PLAN.md](PLAN.md). Build brief: [PROMPT.md](PROMPT.md).

## Status

| Milestone | State |
|---|---|
| M0 skeleton (settings, app factory, `/health` `/ready` `/metrics`, Dockerfile, lint/type/test) | done |
| M1 data layer (SQLAlchemy models, Alembic baseline, SQLite pragmas) | done |
| M2 flow (Pydantic model → `schema/flow.schema.json`, validator, sync, `crest` CLI, example flow) | done |
| M3 repositories, services + API v1 (`/api/v1`, OpenAPI at `/api/docs`) | done |
| M4 design system + JinjaX components (gallery at `/dev/components`, dev only) | done |
| M5–M9 (core UI, insights, editor, deploy, MCP) | not started |

CI is not set up yet (planned with deploy, M8). Hosting, login and production flow storage are open
decisions: [PLAN.md §10](PLAN.md).

## Local development

```bash
cd src
uv sync                               # needs uv; it fetches Python 3.12 itself. Never copy a .venv between machines
cp .env.example .env                  # optional; defaults work
# put your personal flow at config/flow.json (gitignored + dockerignored); else dev uses the example
uv run crest validate config/flow.json
uv run python tools/tailwind.py build   # CSS (pinned Tailwind CLI, downloaded once to .tools/); `watch` while editing
uv run uvicorn crest.main:create_app --factory --reload
# http://127.0.0.1:8000/ready, /api/docs
```

Checks (all must pass before a milestone is done):

```bash
uv run ruff check . && uv run ruff format --check . && uv run pyright && uv run pytest
```

## The flow file

- `schema/flow.schema.json` is **generated** from `crest/flow/model.py`. After changing the model:
  `uv run crest schema --write schema/flow.schema.json` (a test and the Docker build fail if stale).
- `crest validate <file>` checks the schema plus cross-references (unique ids, refs resolve, no
  cycles, depth ≤ 4, known rules and `{name}` placeholders), reporting every problem with a JSON pointer.
- Startup syncs the flow into SQLite: upsert by id, archive (never delete) what disappeared, and store
  structure per file version so history survives edits. An invalid flow stops the app from starting.
- `ref` reuses any action or group in another place; put reusable steps in `shared_actions`.

## Database changes

Edit the models in `crest/models/`, then:

```bash
CREST_DATABASE_PATH=/tmp/autogen.db uv run alembic revision --autogenerate -m "describe change"
```

Review the generated file. `tests/test_db.py::test_models_match_migrations` fails if you forget.
Migrations run automatically at startup (`crest migrate` runs them by hand).

## Image

```bash
docker build -t crest:$(grep -m1 '^version' src/pyproject.toml | cut -d'"' -f2) src
```

The build fails if the schema is stale or the example flow is invalid. The image never contains the
personal flow: mount it read-only at `/config/flow.json` and a persistent volume at `/data`. In prod
(`CREST_ENV=prod`, the image default) a missing or invalid flow stops startup.

## Privacy: what never goes in git

The personal flow (`src/config/flow.json`) holds the user's name, the habit and personal lines. It is
gitignored (root and `src/`) and dockerignored. Code, docs, examples and tests stay generic: write new
wording for examples rather than paraphrasing personal lines.

Before every commit, stage everything, then run:

```bash
python3 scripts/privacy_check.py
```

It reads the personal flow (and an optional, also-ignored `src/config/denylist.txt`, one term per line,
for words the flow doesn't contain such as the habit, hostname or username) and fails if any **staged
content** contains the name, timezone or its city, a capitalised name from the flow, a personal line,
or a 4-word run from one (also across line breaks). It also fails if a
personal file is staged or a staged file has unstaged edits.
`--all` audits every file in git instead of only what the next commit changes. It also warns if your
git `user.name`/`user.email` contains personal text, because commit metadata is published too.
