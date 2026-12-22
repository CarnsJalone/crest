"""Alembic environment. Uses the app's engine factory so pragmas and the DB path match runtime."""

from alembic import context
from sqlalchemy import Connection

import crest.models  # noqa: F401  (registers every table on Base.metadata)
from crest.db import make_engine
from crest.models.base import Base
from crest.settings import get_settings

target_metadata = Base.metadata


def _configure(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        # SQLite can't ALTER most things in place; batch mode recreates the table instead.
        render_as_batch=True,
        compare_type=True,
    )


def _migrate(connection: Connection) -> None:
    """Run the migrations with foreign keys off, then prove nothing was left dangling.

    Batch mode recreates a table by dropping the old one, and with enforcement on that DROP
    cascades into every child table (a migration of `session` would wipe its events and
    check-backs). SQLite's own advice is: off for the migration, `foreign_key_check` after.
    Nothing has written yet, so the pragma still takes effect inside the caller's transaction.
    """
    sqlite = connection.dialect.name == "sqlite"
    if sqlite:
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        # Ignored inside a transaction that already wrote: then a table rebuild would cascade.
        if connection.exec_driver_sql("PRAGMA foreign_keys").scalar():
            raise RuntimeError("migrations need foreign keys off; start them on a fresh connection")
    try:
        _configure(connection)
        with context.begin_transaction():
            context.run_migrations()
        if sqlite and (broken := connection.exec_driver_sql("PRAGMA foreign_key_check").all()):
            raise RuntimeError(f"migration left dangling foreign keys: {broken[:5]}")
    finally:
        if sqlite:  # pooled connections are reused: db.py also re-enables it on every checkout
            connection.exec_driver_sql("PRAGMA foreign_keys=ON")


def run_migrations_online() -> None:
    # crest.migrate passes an open connection in; the alembic CLI does not.
    connection = context.config.attributes.get("connection")
    if connection is not None:
        _migrate(connection)
        return

    engine = make_engine(get_settings())
    with engine.connect() as conn:
        _migrate(conn)


if context.is_offline_mode():
    raise SystemExit("offline (SQL script) migrations are not supported")
run_migrations_online()
