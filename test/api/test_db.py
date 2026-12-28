import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from crest import migrate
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


def test_a_new_database_starts_with_local_sign_in_on(engine: Engine) -> None:
    upgrade_to_head(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT id, local_login FROM auth_settings")).all() == [(1, 1)]


def test_break_run_constraints(engine: Engine) -> None:
    upgrade_to_head(engine)
    now, later = "2026-01-01 10:00:00", "2026-01-01 10:05:00"
    run = (
        "INSERT INTO break_run (id, session_id, break_id, position, swell_id, started_at, "
        "ends_at, extended_minutes, finished_at, result) "
        "VALUES (:id, 'w', 'b', :pos, 's', :now, :later, 0, :done, :result)"
    )
    finished = dict(id="r0", pos=1, now=now, later=later, done=later, result="done")
    unfinished = dict(id="r1", pos=2, now=now, later=later, done=None, result=None)
    with engine.begin() as conn:
        for statement in (
            "INSERT INTO config_version (id, sha256, source, loaded_at, activated_at) "
            "VALUES (1, 'x', 'file', :now, :now)",
            "INSERT INTO swell (id, name, intensity_enabled, position) VALUES ('s', 'S', 1, 1)",
            "INSERT INTO brk (id, name, position) VALUES ('b', 'B', 1)",
            "INSERT INTO session (id, started_at, entry, config_version_id, is_test) "
            "VALUES ('w', :now, 'craving', 1, 0)",
        ):
            conn.execute(text(statement), {"now": now})
        conn.execute(text(run), finished)
        conn.execute(text(run), unfinished)
        assert conn.execute(text("SELECT DISTINCT pick FROM break_run")).scalar_one() == "chosen"

    def refused(statement: str, **params: object) -> None:
        with engine.begin() as conn, pytest.raises(IntegrityError):
            conn.execute(text(statement), params)

    refused(run, **unfinished | dict(id="r2", pos=3))  # one unfinished run per wave
    refused(run, **finished | dict(id="r2", pos=0))
    refused("UPDATE break_run SET intensity_before = 11 WHERE id = 'r0'")
    refused("UPDATE break_run SET pick = 'other' WHERE id = 'r0'")
    with engine.begin() as conn:  # a capsize run may have no swell yet
        conn.execute(text("UPDATE break_run SET swell_id = NULL WHERE id = 'r0'"))


REBUILD_SESSION = """
from alembic import op

revision = "rebuild_session"
down_revision = {head!r}


def upgrade() -> None:
    with op.batch_alter_table("session", recreate="always"):
        pass
"""


def test_rebuilding_a_table_keeps_its_child_rows(
    engine: Engine, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Batch mode drops the old table: with foreign keys on, that would cascade to its children."""
    upgrade_to_head(engine)
    with engine.begin() as conn:
        head = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        for statement in (
            "INSERT INTO config_version (id, sha256, source, loaded_at, activated_at) "
            "VALUES (1, 'x', 'file', :now, :now)",
            "INSERT INTO session (id, started_at, entry, config_version_id, is_test) "
            "VALUES ('w', :now, 'craving', 1, 0)",
            "INSERT INTO event_type (id, code) VALUES (1, 'break_viewed')",
            "INSERT INTO session_event (session_id, event_type_id, ts) VALUES ('w', 1, :now)",
            "INSERT INTO check_back (id, session_id, reason, due_at, created_at, status, snoozes) "
            "VALUES ('c', 'w', 'wave_open', :now, :now, 'pending', 0)",
        ):
            conn.execute(text(statement), {"now": "2026-01-01 10:00:00"})

    migrations = tmp_path / "migrations"
    shutil.copytree(migrate.MIGRATIONS_DIR, migrations)
    (migrations / "versions" / "rebuild_session.py").write_text(REBUILD_SESSION.format(head=head))
    monkeypatch.setattr(migrate, "MIGRATIONS_DIR", migrations)
    upgrade_to_head(engine)

    with engine.connect() as conn:
        stamp = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert stamp == "rebuild_session"
        for table in ("session", "session_event", "check_back"):
            assert conn.execute(text(f"SELECT count(*) FROM {table}")).scalar_one() == 1, table


def _move(engine: Engine, revision: str, *, down: bool = False) -> None:
    cfg = migrate.alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        (command.downgrade if down else command.upgrade)(cfg, revision)


def _rows(engine: Engine, table: str, columns: str) -> list[tuple]:
    with engine.connect() as conn:
        return [tuple(r) for r in conn.execute(text(f"SELECT {columns} FROM {table} ORDER BY 1"))]


BEFORE_REPORTS = "f6b2c8d4a139"
RUN_COLUMNS = (
    "id, session_id, break_id, position, swell_id, started_at, ends_at, extended_minutes, "
    "finished_at, result, intensity_before, pick, intensity_after, game"
)
SENT_COLUMNS = "id, check_back_id, channel, target_id, ts, ok, status_code, error"


def test_the_reports_revision_keeps_every_row_both_ways(engine: Engine) -> None:
    _move(engine, BEFORE_REPORTS)
    now, later = "2026-01-01 10:00:00.000000", "2026-01-01 10:05:00.000000"
    with engine.begin() as conn:
        for statement in (
            "INSERT INTO config_version (id, sha256, source, loaded_at, activated_at) "
            "VALUES (1, 'x', 'file', :now, :now)",
            "INSERT INTO swell (id, name, intensity_enabled, position) VALUES ('s', 'S', 1, 1)",
            "INSERT INTO brk (id, name, position) VALUES ('b', 'B', 1)",
            "INSERT INTO user_account (id, username, display_name, role, timezone, disabled, "
            "created_at, updated_at) VALUES ('u', 'jo', 'Jo', 'member', 'UTC', 0, :now, :now)",
            "INSERT INTO session (id, started_at, entry, config_version_id, is_test, user_id) "
            "VALUES ('w', :now, 'craving', 1, 0, 'u')",
            "INSERT INTO break_run (id, session_id, break_id, position, swell_id, started_at, "
            "ends_at, extended_minutes, finished_at, result, intensity_before, pick, "
            "intensity_after) VALUES ('r1', 'w', 'b', 1, 's', :now, :later, 2, :later, 'done', "
            "7, 'capsize', 3)",
            "INSERT INTO break_run (id, session_id, break_id, position, started_at, ends_at, "
            "extended_minutes, pick) VALUES ('r2', 'w', 'b', 2, :now, :later, 0, 'chosen')",
            "INSERT INTO check_back (id, session_id, reason, break_run_id, due_at, created_at, "
            "status, snoozes) VALUES ('c', 'w', 'wave_open', 'r1', :now, :now, 'pending', 0)",
            "INSERT INTO notification_delivery (id, check_back_id, channel, target_id, ts, ok, "
            "status_code) VALUES (1, 'c', 'apprise', 't', :now, 1, 200)",
        ):
            conn.execute(text(statement), {"now": now, "later": later})
    runs = _rows(engine, "break_run", RUN_COLUMNS)
    sent = _rows(engine, "notification_delivery", SENT_COLUMNS)

    upgrade_to_head(engine)
    assert _rows(engine, "break_run", RUN_COLUMNS) == runs
    assert _rows(engine, "notification_delivery", SENT_COLUMNS) == sent
    assert _rows(engine, "check_back", "id, break_run_id") == [("c", "r1")]
    with engine.connect() as conn:
        assert conn.execute(text("PRAGMA foreign_key_check")).all() == []
        index = conn.execute(
            text("SELECT sql FROM sqlite_master WHERE name = 'uq_break_run_active'")
        ).scalar_one()
        assert "WHERE finished_at IS NULL" in index  # a rebuild must not make it total

    with engine.begin() as conn:  # the new rows a downgrade has to deal with
        conn.execute(text("UPDATE break_run SET pick = 'planned' WHERE id = 'r2'"))
        conn.execute(
            text(
                "INSERT INTO wave_plan (id, user_id, due_at, created_at, status) "
                "VALUES ('p', 'u', :now, :now, 'pending')"
            ),
            {"now": now},
        )
        conn.execute(
            text(
                "INSERT INTO notification_delivery (id, plan_id, channel, target_id, ts, ok) "
                "VALUES (2, 'p', 'apprise', 't', :now, 1)"
            ),
            {"now": now},
        )
    for bad in (
        "INSERT INTO notification_delivery (id, channel, target_id, ts, ok) "
        "VALUES (3, 'apprise', 't', '2026-01-01', 1)",
        "UPDATE notification_delivery SET plan_id = 'p' WHERE id = 1",
        "INSERT INTO wave_plan (id, user_id, due_at, created_at, status) "
        "VALUES ('q', 'u', '2026-01-01', '2026-01-01', 'pending')",  # one pending each
    ):
        with engine.begin() as conn, pytest.raises(IntegrityError):
            conn.execute(text(bad))

    _move(engine, BEFORE_REPORTS, down=True)
    assert _rows(engine, "break_run", "id, pick") == [("r1", "capsize"), ("r2", "capsize")]
    assert _rows(engine, "notification_delivery", SENT_COLUMNS) == sent
    assert {"wave_plan", "report_settings"} & set(inspect(engine).get_table_names()) == set()
    with engine.connect() as conn:
        assert conn.execute(text("PRAGMA foreign_key_check")).all() == []
    upgrade_to_head(engine)
    assert len(_rows(engine, "break_run", "id")) == 2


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
    """A DB stamped by a revision older than the baseline is refused, untouched."""
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
        conn.execute(text("INSERT INTO alembic_version VALUES ('a7c9e1b3d5f6')"))
    with pytest.raises(RuntimeError, match="cannot upgrade it"):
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
