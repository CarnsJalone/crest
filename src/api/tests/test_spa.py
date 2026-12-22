from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from crest.main import create_app
from crest.settings import Settings
from crest.web.spa import IMMUTABLE, REVALIDATE, SpaNotBuilt
from tests.conftest import SignedInClient


@pytest.fixture
def spa_dir(tmp_path: Path) -> Path:
    d = tmp_path / "spa"
    (d / "icons").mkdir(parents=True)
    (d / "index.html").write_text("<!doctype html><crest-root></crest-root>")
    (d / "main-KXKATQ24.js").write_text("console.log(1)")
    (d / "ngsw.json").write_text("{}")
    (d / "icons" / "icon.svg").write_text("<svg/>")
    (tmp_path / "secret.txt").write_text("outside the app")
    return d


@pytest.fixture
def client(settings: Settings, spa_dir: Path) -> Iterator[TestClient]:
    with SignedInClient(create_app(settings.model_copy(update={"spa_dir": spa_dir}))) as c:
        yield c


def test_deep_links_get_the_app_shell_and_never_cache(client: TestClient) -> None:
    for path in ("/reports", "/reports/patterns", "/history/anything"):
        r = client.get(path)
        assert r.status_code == 200 and "<crest-root>" in r.text, path
        assert r.headers["cache-control"] == REVALIDATE


def test_files_are_served_with_the_right_cache_policy(client: TestClient) -> None:
    hashed = client.get("/main-KXKATQ24.js")
    assert hashed.text == "console.log(1)" and hashed.headers["cache-control"] == IMMUTABLE
    for path in ("/ngsw.json", "/index.html", "/icons/icon.svg"):
        r = client.get(path)
        assert r.status_code == 200 and r.headers["cache-control"] == REVALIDATE, path
        assert "etag" in r.headers


def test_a_missing_asset_is_a_404_not_the_app_shell(client: TestClient) -> None:
    assert client.get("/main-ZZZZZZZZ.js").status_code == 404
    assert "<crest-root>" not in client.get("/nope.css").text


def test_unknown_api_routes_stay_json(client: TestClient) -> None:
    for path in ("/api/v1/nope", "/api/nope", "/api"):
        r = client.get(path)
        assert r.status_code == 404 and r.json()["code"] == "not_found", path


def test_path_traversal_cannot_leave_the_app_dir(client: TestClient) -> None:
    for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/icons/../../secret.txt"):
        assert "outside the app" not in client.get(path).text, path


def test_real_routes_win_over_the_catch_all(client: TestClient) -> None:
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/api/v1/profile").status_code == 200


def test_unbuilt_dev_explains_itself_and_prod_refuses_to_start(
    settings: Settings, tmp_path: Path
) -> None:
    empty = settings.model_copy(update={"spa_dir": tmp_path / "missing"})
    with SignedInClient(create_app(empty)) as c:
        r = c.get("/reports")
        assert r.status_code == 503 and "npm run build" in r.text
    prod = empty.model_copy(update={"env": "prod", "config_dir": settings.config_example_dir})
    with pytest.raises(SpaNotBuilt), SignedInClient(create_app(prod)):
        pass
