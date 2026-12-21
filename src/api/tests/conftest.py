import shutil
from collections.abc import Callable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
import yaml
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from crest.config.sync import sync_config
from crest.config.validator import validate_dir
from crest.db import make_engine, make_session_factory, session_scope
from crest.migrate import upgrade_to_head
from crest.settings import Settings

SRC = Path(__file__).resolve().parent.parent
EXAMPLE = SRC / "examples" / "config"


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        env="test",
        database_path=tmp_path / "crest.db",
        config_dir=tmp_path / "no-config-here",  # missing: dev/test fall back to the example
        config_example_dir=EXAMPLE,
        backup_dir=tmp_path / "backups",
        scheduler_enabled=False,  # tests call the dispatcher themselves
    )


@pytest.fixture
def config_dir(tmp_path: Path) -> Path:
    """A private, editable copy of the example config."""
    dest = tmp_path / "cfg"
    shutil.copytree(EXAMPLE, dest)
    return dest


def put(
    root: Path, kind: str, item_id: str, data: dict[str, Any], prefix: int | None = None
) -> Path:
    """Write one item file (kind: swell | break | principle) into a config dir."""
    folder = root / f"{kind}s"
    folder.mkdir(exist_ok=True)
    name = f"{prefix}." if prefix is not None else ""
    path = folder / f"{name}{item_id}.{kind}.yaml"
    path.write_text(yaml.safe_dump({"id": item_id, **data}, sort_keys=False))
    return path


def patch(path: Path, fn: Callable[[dict[str, Any]], Any]) -> None:
    """Load a YAML file, mutate the dict, write it back."""
    data = yaml.safe_load(path.read_text())
    fn(data)
    path.write_text(yaml.safe_dump(data, sort_keys=False))


@pytest.fixture
def engine(settings: Settings) -> Iterator[Engine]:
    eng = make_engine(settings)
    yield eng
    eng.dispose()


@pytest.fixture
def factory(engine: Engine) -> sessionmaker[Session]:
    upgrade_to_head(engine)
    return make_session_factory(engine)


class FakeClock:
    """Deterministic, advanceable UTC clock for services (`now` callables)."""

    def __init__(self, start: datetime | None = None):
        self.t = start or datetime(2026, 3, 2, 12, 0, tzinfo=UTC)  # a Monday, noon UTC

    def __call__(self) -> datetime:
        return self.t

    def advance(self, **kw: float) -> datetime:
        self.t += timedelta(**kw)
        return self.t


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def db(factory: sessionmaker[Session]) -> Iterator[Session]:
    """A session on a DB with the example config synced."""
    with session_scope(factory) as s:
        sync_config(s, validate_dir(EXAMPLE))
    s = factory()
    yield s
    s.close()
