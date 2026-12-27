"""Run Alembic migrations in-process (at startup and from the CLI).

In-process rather than a separate job: SQLite lives on a single-writer local volume held by the app.
"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, inspect, text

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def alembic_config() -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(MIGRATIONS_DIR))
    return cfg


def _refuse_unknown_revision(engine: Engine, cfg: Config) -> None:
    """A DB stamped by a revision this build doesn't have predates the flattened baseline."""
    if "alembic_version" not in inspect(engine).get_table_names():
        return
    with engine.connect() as conn:
        stamped = {r[0] for r in conn.execute(text("SELECT version_num FROM alembic_version"))}
    known = {r.revision for r in ScriptDirectory.from_config(cfg).walk_revisions()}
    if stamped - known:
        raise RuntimeError(
            "this database was made by a different version of crest, "
            "and this one cannot upgrade it. "
            "Nothing in it was changed: go back to the version that made it, or move "
            f"{engine.url.database} aside to start with an empty one."
        )


def upgrade_to_head(engine: Engine) -> None:
    cfg = alembic_config()
    _refuse_unknown_revision(engine, cfg)
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


def downgrade_to_base(engine: Engine) -> None:
    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.downgrade(cfg, "base")
