from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from crest.bootstrap import ConfigNotFound
from crest.config.validator import ConfigValidationError
from crest.main import create_app
from crest.settings import Settings
from tests.conftest import SignedInClient, patch


def test_health_and_ready_after_startup(settings: Settings) -> None:
    app = create_app(settings)
    with TestClient(app) as client:  # runs the lifespan (migrate + sync example config)
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/ready").json() == {"status": "ready"}
        metrics = client.get("/metrics")
        assert metrics.status_code == 200
        assert metrics.headers["content-type"].startswith("text/plain")  # not the SPA fallback
        assert client.get("/api/openapi.json").status_code == 200


def test_not_ready_before_startup(settings: Settings) -> None:
    client = TestClient(create_app(settings))  # no context manager: lifespan not run
    r = client.get("/ready")
    assert r.status_code == 503


def test_invalid_config_refuses_to_start(settings: Settings, config_dir: Path) -> None:
    patch(config_dir / "swells/10.bored.swell.yaml", lambda d: d["breaks"].append({"id": "nope"}))
    bad = settings.model_copy(update={"config_dir": config_dir})
    with pytest.raises(ConfigValidationError), TestClient(create_app(bad)):
        pass


def test_prod_never_falls_back_to_example(settings: Settings) -> None:
    prod = settings.model_copy(update={"env": "prod", "config_mode": "files"})
    with pytest.raises(ConfigNotFound), TestClient(create_app(prod)):
        pass


def test_personal_config_wins_over_the_example(settings: Settings, config_dir: Path) -> None:
    patch(config_dir / "crest.yaml", lambda d: d.update(check_back_minutes=33))
    mine = settings.model_copy(update={"config_dir": config_dir})
    with SignedInClient(create_app(mine)) as client:
        assert client.get("/api/v1/profile").json()["check_back_minutes"] == 33
