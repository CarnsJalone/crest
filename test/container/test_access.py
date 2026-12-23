"""A dev who has just started the image can reach it and use it."""

import json
import re
import time

import pytest
from conftest import ADMIN, Containers
from podman import Client, Container, podman

# The same probe docs/docker-compose.md tells podman users to pass.
HEALTH_CMD = (
    "python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')\""
)


@pytest.mark.parametrize("path", ["/health", "/ready", "/api/docs"])
def test_answers(ready: Container, path: str) -> None:
    assert ready.client().get(path).status == 200


def test_serves_the_app_on_any_of_its_pages(ready: Container) -> None:
    client = ready.client()
    home = client.get("/")
    deep = client.get("/reports")
    assert home.status == deep.status == 200
    assert home.headers.get_content_type() == "text/html"
    assert deep.body == home.body

    assets = re.findall(r'(?:src|href)="/?([^":]+\.(?:js|css))"', home.text)
    assert assets, home.text
    for asset in assets:
        reply = client.get(f"/{asset}")
        assert reply.status == 200, asset
        assert reply.headers.get_content_type() != "text/html", asset


def test_needs_a_sign_in(ready: Container) -> None:
    assert ready.client().get("/api/v1/swells").status == 401


def test_first_run(crest: Containers) -> None:
    box = crest()
    client = box.client()
    assert client.get("/api/v1/auth/status").json()["setup_required"] is True
    made = client.post("/api/v1/auth/setup", ADMIN)
    assert made.status == 201, made.text

    again = Client(box.url())
    signed_in = again.post("/api/v1/auth/login", ADMIN)
    assert signed_in.status == 200, signed_in.text
    swells = again.get("/api/v1/swells")
    assert swells.status == 200 and swells.json()["swells"], swells.text


def test_stops_cleanly(crest: Containers) -> None:
    box = crest()
    started = time.monotonic()
    assert box.stop(grace=10) == 0, box.logs()
    assert time.monotonic() - started < 10  # it took the SIGTERM, not the SIGKILL


def test_reports_the_version_it_is_labelled_with(ready: Container, image: str) -> None:
    labels = json.loads(
        podman("image", "inspect", "--format", "{{json .Labels}}", image).stdout or "null"
    )
    label = (labels or {}).get("org.opencontainers.image.version")
    if not label:
        pytest.skip("no version label: a local build")
    assert ready.client().get("/api/openapi.json").json()["info"]["version"] == label


def test_health_cmd_reports_healthy(crest: Containers) -> None:
    box = crest(args=["--health-cmd", HEALTH_CMD])
    podman("healthcheck", "run", box.name)
    assert box.inspect("{{.State.Health.Status}}") == "healthy"
