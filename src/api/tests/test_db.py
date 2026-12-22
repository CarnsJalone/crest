from datetime import UTC, datetime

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


def test_single_baseline() -> None:
    """Pre-launch the history is one revision; a second one means a real migration is due."""
    from alembic.script import ScriptDirectory

    from crest.migrate import alembic_config

    revisions = list(ScriptDirectory.from_config(alembic_config()).walk_revisions())
    assert len(revisions) == 1
    assert revisions[0].down_revision is None


def test_config_source_accepts_builtin(factory: sessionmaker[Session], engine: Engine) -> None:
    upgrade_to_head(engine)
    with factory() as session:
        session.add(
            ConfigVersion(
                sha256="b" * 64,
                source=ConfigSource.BUILTIN,
                loaded_at=datetime(2026, 1, 1, tzinfo=UTC),
                activated_at=datetime(2026, 1, 1, tzinfo=UTC),
            )
        )
        session.commit()


def test_unknown_revision_is_refused(engine: Engine) -> None:
    """A DB stamped by the old, pre-reset chain cannot be upgraded: say so instead of guessing."""
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
        conn.execute(text("INSERT INTO alembic_version VALUES ('a7c9e1b3d5f6')"))
    with pytest.raises(RuntimeError, match="Move"):
        upgrade_to_head(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == (
            "a7c9e1b3d5f6"
        )
        assert "swell" not in inspect(conn).get_table_names()
