"""Alembic environment. Uses the app's engine factory so pragmas and the DB path match runtime."""

from alembic import context
from sqlalchemy import Connection

import api.crest.models  # noqa: F401  (registers every table on Base.metadata)
from api.crest.db import make_engine
from api.crest.models.base import Base
from api.crest.settings import get_settings

target_metadata = Base.metadata


def _configure(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        # SQLite can't ALTER most things in place; batch mode recreates the table instead.
        render_as_batch=True,
        compare_type=True,
    )


def run_migrations_online() -> None:
    # crest.migrate passes an open connection in; the alembic CLI does not.
    connection = context.config.attributes.get("connection")
    if connection is not None:
        _configure(connection)
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = make_engine(get_settings())
    with engine.connect() as conn:
        _configure(conn)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    raise SystemExit("offline (SQL script) migrations are not supported")
run_migrations_online()
