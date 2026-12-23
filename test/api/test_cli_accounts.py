"""The command line is the way back in when nobody can sign in."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from crest.cli import app
from crest.main import create_app
from crest.settings import Settings, get_settings

runner = CliRunner()


@pytest.fixture
def cli(settings: Settings, monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv("CREST_DATABASE_PATH", str(settings.database_path))
    get_settings.cache_clear()
    yield lambda *args, **kw: runner.invoke(app, list(args), **kw)
    get_settings.cache_clear()


def test_create_list_and_sign_in(cli, settings: Settings) -> None:
    r = cli("users", "create", "sam", "--admin", "--password-stdin", input="correct horse\n")
    assert r.exit_code == 0, r.output
    assert "made sam (admin)" in r.output
    out = cli("users", "list").output
    assert out.startswith("sam\t") and "admin" in out
    with TestClient(create_app(settings)) as c:
        r = c.post("/api/v1/auth/login", json={"username": "sam", "password": "correct horse"})
        assert r.status_code == 200 and r.json()["role"] == "admin"


def test_the_password_can_be_typed_twice(cli) -> None:
    r = cli("users", "create", "jo", input="correct horse\ncorrect horse\n")
    assert r.exit_code == 0, r.output


def test_reset_password_signs_the_person_out(cli, settings: Settings) -> None:
    cli("users", "create", "sam", "--admin", "--password-stdin", input="correct horse\n")
    with TestClient(create_app(settings)) as c:
        c.post("/api/v1/auth/login", json={"username": "sam", "password": "correct horse"})
        assert c.get("/api/v1/auth/me").status_code == 200
        r = cli("users", "reset-password", "sam", "--password-stdin", input="another good one\n")
        assert r.exit_code == 0, r.output
        assert c.get("/api/v1/auth/me").status_code == 401
        ok = c.post("/api/v1/auth/login", json={"username": "sam", "password": "another good one"})
        assert ok.status_code == 200


def test_mistakes_are_said_plainly(cli) -> None:
    r = cli("users", "reset-password", "ghost", "--password-stdin", input="correct horse\n")
    assert r.exit_code == 1 and "no account named 'ghost'" in r.output
    r = cli("users", "create", "x", "--password-stdin", input="correct horse\n")
    assert r.exit_code == 1 and "username" in r.output
    r = cli("users", "create", "jo", "--password-stdin", input="short\n")
    assert r.exit_code == 1 and "at least 8" in r.output


def test_local_login_comes_back_on(cli, settings: Settings) -> None:
    assert cli("auth", "local-login", "off").exit_code == 1  # no provider to use instead
    assert cli("auth", "local-login", "maybe").exit_code == 2
    r = cli("auth", "local-login", "on")
    assert r.exit_code == 0 and "on" in r.output
