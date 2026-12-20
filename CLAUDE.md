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
  even paraphrased. Those live only in `src/config/` (gitignored at the root and in `src/`,
  and dockerignored). Write example content from scratch. Run `python3 scripts/privacy_check.py` after staging, before every commit.
- Never deploy anything without asking.

## What crest is
A private, single-user web app for riding out cravings (urge surfing) and tracking every one. The
tone is warm and never shaming. The headline stat is "waves ridden", not a streak. Mobile is a hard
requirement. Design: [PLAN.md](PLAN.md). Brief: [PROMPT.md](PROMPT.md) (wins on conflict; flag it).
Status and commands: [README.md](README.md).

## Architecture direction
- API-first: HTML routes, `/api/v1` and (later) MCP are thin adapters over one service layer in
  `src/crest/services/`. No HTTP calls from the app to itself; no business logic in routes or templates.
- The config directory is the source of truth: `crest.yaml` plus one YAML file per **swell** (what
  makes a wave rise), **break** (one thing that helps) and **principle** (an idea to keep in mind);
  swell -> breaks -> principles. Validated by `crest/config/` against the generated
  `src/schema/*.schema.json`, synced into SQLite at startup (upsert by id, archive, never delete;
  links stored per config version). Regenerate schemas after changing `crest/config/model.py`; a
  test fails on drift. Layout and fields: README "The config".
- SQLite + SQLAlchemy 2 + Alembic. Migrations run at startup. One instance only.
- Layers: `repositories/` (SQL, return None) → `services/` (logic; each write method is one
  commit; raise `services.errors`) → `api/v1` (thin routes; errors map to 404/409/422). Services
  take `now`/`rng`; the app keeps them on `app.state` so tests can swap them.
- UI: JinjaX components in `src/crest/components/` (pages in `templates/`). Pass Python values as
  `:attr="expr"`; on component tags write Alpine bindings as `x-bind:x` / `@click`. Style only with
  the semantic token utilities (`bg-surface`, `text-ink`, ...); tokens live in
  `static/src/app.css` and `tests/test_design.py` enforces contrast. Every component appears in the
  `/dev/components` gallery (a test checks). CSS+JS first load stays under 100 KB gz (`tools/check_budget.py`).
- Build in milestone order (PLAN.md §9) and stop after each milestone with a short demo note.

## Repo facts
- Standalone repo since 2026-12-20. It was moved out of a monorepo whose Kubernetes deploy
  plan was dropped before anything was deployed. Hosting, login (the app has none) and production
  config storage are open (PLAN.md §10).
- PLAN.md, PROMPT.md and `.rnd/` (design briefs and implementation plans) are local-only
  (gitignored by the user's choice); they exist in the working copy but not on GitHub. Real name/email as commit author is fine; the privacy rule is about content.
- Tooling: uv (pinned Python 3.12) from `src/`. A copied `.venv` won't run on another machine;
  recreate it with `uv sync`.
