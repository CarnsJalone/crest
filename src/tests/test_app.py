from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from crest.bootstrap import FlowNotFound
from crest.flow.validator import FlowValidationError
from crest.main import create_app
from crest.settings import Settings
from tests.conftest import mutate


def test_health_and_ready_after_startup(settings: Settings) -> None:
    app = create_app(settings)
    with TestClient(app) as client:  # runs the lifespan (migrate + sync example flow)
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/ready").json() == {"status": "ready"}
        assert client.get("/metrics").status_code == 200
        assert client.get("/api/openapi.json").status_code == 200


def test_not_ready_before_startup(settings: Settings) -> None:
    client = TestClient(create_app(settings))  # no context manager: lifespan not run
    r = client.get("/ready")
    assert r.status_code == 503


def test_invalid_flow_refuses_to_start(
    settings: Settings, write_flow: Callable[[dict[str, Any]], Path], example_data: dict[str, Any]
) -> None:
    write_flow(mutate(example_data, lambda d: d["nodes"][0]["children"].append({"ref": "nope"})))
    with pytest.raises(FlowValidationError), TestClient(create_app(settings)):
        pass


def test_prod_never_falls_back_to_example(settings: Settings) -> None:
    prod = settings.model_copy(update={"env": "prod"})
    with pytest.raises(FlowNotFound), TestClient(create_app(prod)):
        pass
