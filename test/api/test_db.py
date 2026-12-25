from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from crest.main import create_app
from crest.migrate import downgrade_to_base, upgrade_to_head
from crest.models.base import Base
from crest.models.config_version import ConfigVersion
from crest.models.enums.config_source import ConfigSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.urge_session import UrgeSession
from crest.settings import Settings

pytestmark = pytest.mark.empty_db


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


def test_one_linear_history() -> None:
    """One baseline (no parent), then a straight line of revisions with a single head."""
    from alembic.script import ScriptDirectory

    from crest.migrate import alembic_config

    script = ScriptDirectory.from_config(alembic_config())
    revisions = list(script.walk_revisions())
    assert sum(1 for r in revisions if r.down_revision is None) == 1
    assert all(isinstance(r.down_revision, str | None) for r in revisions)
    assert len(script.get_heads()) == 1


def test_a_baseline_database_upgrades_and_gains_the_game_column(engine: Engine) -> None:
    from alembic import command

    from crest.migrate import alembic_config

    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "9c2d46c674a5")
    assert "game" not in {c["name"] for c in inspect(engine).get_columns("break_run")}
    upgrade_to_head(engine)
    assert "game" in {c["name"] for c in inspect(engine).get_columns("break_run")}


def test_upgrading_to_capsize_keeps_every_break_run(engine: Engine) -> None:
    from alembic import command

    from crest.migrate import alembic_config

    cfg = alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "c7e3a91b5d24")
    now, later = "2026-01-01 10:00:00", "2026-01-01 10:05:00"
    run = (
        "INSERT INTO break_run (id, session_id, break_id, position, swell_id, started_at, "
        "ends_at, extended_minutes, finished_at, result) "
        "VALUES (:id, 'w', 'b', :pos, 's', :now, :later, 0, :done, :result)"
    )
    with engine.begin() as conn:
        for statement in (
            "INSERT INTO config_version (id, sha256, source, loaded_at, activated_at) "
            "VALUES (1, 'x', 'file', :now, :now)",
            "INSERT INTO swell (id, name, intensity_enabled, position) VALUES ('s', 'S', 1, 1)",
            "INSERT INTO brk (id, name, position) VALUES ('b', 'B', 1)",
            "INSERT INTO session (id, started_at, entry, config_version_id, is_test) "
            "VALUES ('w', :now, 'craving', 1, 0)",
            "INSERT INTO event_type (id, code) VALUES (1, 'break_viewed')",
            "INSERT INTO session_event (session_id, event_type_id, ts, break_id) "
            "VALUES ('w', 1, :now, 'b')",
        ):
            conn.execute(text(statement), {"now": now})
        for i, (done, result) in enumerate(((later, "done"), (later, "stopped"), (None, None))):
            conn.execute(
                text(run),
                dict(id=f"r{i}", pos=i + 1, now=now, later=later, done=done, result=result),
            )
        conn.execute(
            text(
                "INSERT INTO check_back (id, session_id, break_run_id, reason, due_at, "
                "created_at, status, snoozes) "
                "VALUES ('c', 'w', 'r2', 'break_timer', :now, :now, 'pending', 0)"
            ),
            {"now": now},
        )

    upgrade_to_head(engine)

    with engine.connect() as conn:
        rows = conn.execute(text("SELECT id, pick, intensity_before FROM break_run ORDER BY id"))
        assert rows.all() == [
            ("r0", "chosen", None),
            ("r1", "chosen", None),
            ("r2", "chosen", None),
        ]
        assert conn.execute(text("SELECT count(*) FROM session_event")).scalar_one() == 1
        assert conn.execute(text("SELECT break_run_id FROM check_back")).scalar_one() == "r2"

    def refused(statement: str, **params: object) -> None:
        with engine.begin() as conn, pytest.raises(IntegrityError):
            conn.execute(text(statement), params)

    unfinished = dict(id="r3", pos=4, now=now, later=later, done=None, result=None)
    refused(run, **unfinished)  # still one unfinished run per wave
    refused(run, **unfinished | dict(pos=0, done=later, result="done"))
    refused("UPDATE break_run SET intensity_before = 11 WHERE id = 'r0'")
    refused("UPDATE break_run SET pick = 'other' WHERE id = 'r0'")
    with engine.begin() as conn:
        conn.execute(text("UPDATE break_run SET swell_id = NULL WHERE id = 'r0'"))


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


def test_an_unwritable_data_folder_is_explained(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    blocker = tmp_path / "data"
    blocker.write_text("a file where the folder should be")  # unwritable on every OS
    settings = Settings(_env_file=None, env="test", database_path=blocker / "crest.db")  # type: ignore[call-arg]
    with pytest.raises(SystemExit) as stopped:
        create_app(settings)
    assert stopped.value.code == 1
    assert "writable volume" in caplog.text and blocker.as_posix() in caplog.text
