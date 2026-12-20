import copy
import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from crest.db import make_engine, make_session_factory
from crest.migrate import upgrade_to_head
from crest.settings import Settings

SRC = Path(__file__).resolve().parent.parent
EXAMPLE = SRC / "examples" / "flow.example.json"


@pytest.fixture
def example_data() -> dict[str, Any]:
    return json.loads(EXAMPLE.read_text())


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        env="test",
        database_path=tmp_path / "crest.db",
        flow_path=tmp_path / "flow.json",
        flow_example_path=EXAMPLE,
        backup_dir=tmp_path / "backups",
    )


@pytest.fixture
def engine(settings: Settings) -> Iterator[Engine]:
    eng = make_engine(settings)
    yield eng
    eng.dispose()


@pytest.fixture
def factory(engine: Engine) -> sessionmaker[Session]:
    upgrade_to_head(engine)
    return make_session_factory(engine)


@pytest.fixture
def write_flow(settings: Settings) -> Callable[[dict[str, Any]], Path]:
    def _write(data: dict[str, Any]) -> Path:
        settings.flow_path.write_text(json.dumps(data))
        return settings.flow_path

    return _write


def mutate(data: dict[str, Any], fn: Callable[[dict[str, Any]], Any]) -> dict[str, Any]:
    out = copy.deepcopy(data)
    fn(out)
    return out
