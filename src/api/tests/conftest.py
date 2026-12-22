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
EXAMPLE = SRC / "examples" / "config"  # the demo that ships
FIXTURE = SRC / "tests" / "fixtures" / "config"  # the files the tests run on
GAMES_OVERLAY = SRC / "tests" / "fixtures" / "games"  # pinned game breaks, laid over FIXTURE


def games_config(dest: Path) -> Path:
    """The fixture config plus a swell `playful` offering a game break pinned to each game."""
    shutil.copytree(FIXTURE, dest)
    shutil.copytree(GAMES_OVERLAY, dest, dirs_exist_ok=True)
    return dest


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        env="test",
        database_path=tmp_path / "crest.db",
        config_dir=tmp_path / "no-config-here",  # missing: dev/test fall back to the example
        config_example_dir=FIXTURE,
        backup_dir=tmp_path / "backups",
        scheduler_enabled=False,  # tests call the dispatcher themselves
    )


@pytest.fixture
def config_dir(tmp_path: Path) -> Path:
    """A private, editable copy of the fixture config."""
    dest = tmp_path / "cfg"
    shutil.copytree(FIXTURE, dest)
    return dest


@pytest.fixture
def games_config_dir(tmp_path: Path) -> Path:
    return games_config(tmp_path / "games-cfg")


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
    """A session on a DB with the fixture config synced (files only, no built-ins)."""
    with session_scope(factory) as s:
        sync_config(s, validate_dir(FIXTURE))
    s = factory()
    yield s
    s.close()


# ---- the e2e device x theme matrix ---------------------------------------------------------

MATRIX_PARAMS = {"device", "theme"}


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--matrix",
        action="store_true",
        help="Run the full e2e device x theme matrix (manual, at milestones). Without it each "
        "matrix test runs once, on the first device and theme it lists.",
    )


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Without --matrix, keep one case per matrix test: the first one collected."""
    if config.getoption("--matrix"):
        return
    first: dict[str, dict[str, object]] = {}
    keep: list[pytest.Item] = []
    dropped: list[pytest.Item] = []
    for item in items:
        callspec = getattr(item, "callspec", None)
        params = {
            k: v for k, v in (callspec.params if callspec else {}).items() if k in MATRIX_PARAMS
        }
        if not params:
            keep.append(item)
            continue
        fn = item.nodeid.split("[", 1)[0]
        if first.setdefault(fn, params) == params:
            keep.append(item)
        else:
            dropped.append(item)
    if dropped:
        config.hook.pytest_deselected(items=dropped)
        items[:] = keep
