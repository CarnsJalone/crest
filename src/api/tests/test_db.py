from datetime import datetime

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from crest.migrate import downgrade_to_base, upgrade_to_head
from crest.models.base import Base
from crest.models.config_version import ConfigVersion
from crest.models.enums.config_source import ConfigSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.urge_session import UrgeSession


def test_upgrade_downgrade_roundtrip(engine: Engine) -> None:
    upgrade_to_head(engine)
    assert {"swell", "brk", "principle", "session", "session_event"} <= set(
        inspect(engine).get_table_names()
    )
    downgrade_to_base(engine)
    assert set(inspect(engine).get_table_names()) <= {"alembic_version"}
    upgrade_to_head(engine)
    assert "swell" in inspect(engine).get_table_names()


def test_models_match_migrations(engine: Engine) -> None:
    """Fails when a model changed without a new Alembic revision."""
    upgrade_to_head(engine)
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        diff = compare_metadata(ctx, Base.metadata)
    assert diff == [], f"run: uv run alembic revision --autogenerate -m '...'\n{diff}"


def test_sqlite_pragmas(engine: Engine) -> None:
    with engine.connect() as conn:
        assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1
        assert conn.execute(text("PRAGMA journal_mode")).scalar() == "wal"


def _version(session: Session) -> ConfigVersion:
    v = ConfigVersion(sha256="0" * 64, source=ConfigSource.FILE)
    session.add(v)
    session.flush()
    return v


def test_foreign_keys_enforced(factory: sessionmaker[Session]) -> None:
    with factory() as session:
        session.add(UrgeSession(entry=SessionEntry.CRAVING, config_version_id=999, swell_id="nope"))
        with pytest.raises(IntegrityError):
            session.flush()


def test_intensity_check_constraint(factory: sessionmaker[Session]) -> None:
    with factory() as session:
        v = _version(session)
        session.add(
            UrgeSession(entry=SessionEntry.CRAVING, config_version_id=v.id, intensity_start=11)
        )
        with pytest.raises(IntegrityError):
            session.flush()


def test_enum_check_constraint(factory: sessionmaker[Session], engine: Engine) -> None:
    with factory() as session:
        v = _version(session)
        session.commit()
        vid = v.id
    with engine.begin() as conn, pytest.raises(IntegrityError):
        conn.execute(
            text(
                "INSERT INTO session (id, started_at, entry, config_version_id, is_test) "
                "VALUES ('x', '2026-01-01', 'bogus', :v, 0)"
            ),
            {"v": vid},
        )


def test_datetimes_roundtrip_as_utc(factory: sessionmaker[Session]) -> None:
    with factory() as session:
        v = _version(session)
        s = UrgeSession(entry=SessionEntry.OK_CHECKIN, config_version_id=v.id)
        session.add(s)
        session.commit()
        sid = s.id
    with factory() as session:
        got = session.get(UrgeSession, sid)
        assert got is not None
        assert isinstance(got.started_at, datetime)
        assert got.started_at.utcoffset() is not None
        assert got.started_at.utcoffset().total_seconds() == 0  # type: ignore[union-attr]


def test_naive_datetime_rejected(factory: sessionmaker[Session]) -> None:
    with factory() as session:
        v = _version(session)
        session.add(
            UrgeSession(
                entry=SessionEntry.OK_CHECKIN,
                config_version_id=v.id,
                started_at=datetime(2026, 1, 1),
            )
        )
        with pytest.raises(Exception, match="naive datetime"):
            session.flush()


def test_break_flow_migration_keeps_existing_rows(engine: Engine) -> None:
    """Upgrade from the previous head with a session and a check-back already in the DB."""
    from alembic import command

    from crest.migrate import alembic_config

    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "e5a7c9b1d3f4")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO config_version (id, sha256, source, loaded_at, activated_at) "
                "VALUES (1, 'x', 'file', '2026-01-01', '2026-01-01')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO profile (id, name, timezone, check_back_minutes) "
                "VALUES (1, 'a', 'UTC', 15)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO session (id, started_at, entry, is_test, config_version_id) "
                "VALUES ('s1', '2026-01-01', 'craving', 0, 1)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO check_back "
                "(id, session_id, reason, due_at, created_at, status, snoozes) "
                "VALUES ('c1', 's1', 'wave_open', '2026-01-01', '2026-01-01', 'pending', 0)"
            )
        )
    upgrade_to_head(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT break_minutes FROM profile")).scalar_one() == 3
        assert conn.execute(text("SELECT continued_from_id FROM session")).scalar_one() is None
        assert conn.execute(text("SELECT break_run_id FROM check_back")).scalar_one() is None
