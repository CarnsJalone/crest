"""Engine and session factory. SQLite is tuned per connection (WAL, FKs, busy timeout)."""

import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from crest.settings import Settings


def _sqlite_pragmas(dbapi_conn: Any, _record: Any) -> None:
    cur = dbapi_conn.cursor()
    # WAL: readers don't block the writer, and it survives crash-consistent (Longhorn) snapshots.
    cur.execute("PRAGMA journal_mode=WAL")
    # SQLite ships with FK enforcement OFF; without this every FK in the models is decorative.
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA busy_timeout=5000")
    cur.execute("PRAGMA synchronous=NORMAL")
    cur.close()


def _enforce_foreign_keys(dbapi_conn: Any, _record: Any, _proxy: Any) -> None:
    # A migration switches enforcement off on its connection; never hand that back out.
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.close()


class DataNotWritable(Exception):
    """The database's folder can't be written: in a container, the /data mount is missing or
    belongs to someone else."""


def _ensure_writable(folder: Path) -> None:
    try:
        folder.mkdir(parents=True, exist_ok=True)
        # Actually writing is the only answer that holds across user namespaces and SELinux.
        with tempfile.TemporaryFile(dir=folder):
            pass
    except OSError as e:
        raise DataNotWritable(
            f"cannot write to {folder.as_posix()} ({e.strerror}). Mount a writable volume there, "
            "like `-v crest-data:/data`. For a host folder with rootless podman, also pass "
            "`--userns=keep-id:uid=999,gid=999`."
        ) from e


def make_engine(settings: Settings) -> Engine:
    _ensure_writable(settings.database_path.parent)
    engine = create_engine(
        settings.database_url,
        # FastAPI runs sync endpoints in a threadpool; the connection may cross threads.
        connect_args={"check_same_thread": False},
    )
    event.listen(engine, "connect", _sqlite_pragmas)
    event.listen(engine, "checkout", _enforce_foreign_keys)
    return engine


def make_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, expire_on_commit=False)


@contextmanager
def session_scope(factory: sessionmaker[Session]) -> Iterator[Session]:
    """One unit of work: commit on success, roll back on any error."""
    session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
