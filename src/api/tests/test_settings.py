import pytest
from pydantic import ValidationError

from crest.settings import Settings


def make(**env: str) -> Settings:
    return Settings(_env_file=None, **env)  # type: ignore[arg-type]


def test_the_public_url_is_read_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CREST_PUBLIC_URL", "https://crest.example.org")
    assert Settings(_env_file=None).public_url == "https://crest.example.org"  # type: ignore[call-arg]


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        ("https://crest.example.org/", "https://crest.example.org"),
        ("  https://crest.example.org  ", "https://crest.example.org"),
        ("http://localhost:8000", "http://localhost:8000"),
        ("HTTPS://Crest.Example.org", "https://Crest.Example.org"),
        ("", None),
        ("   ", None),
    ],
)
def test_the_public_url_is_tidied(given: str, expected: str | None) -> None:
    assert make(public_url=given).public_url == expected


@pytest.mark.parametrize(
    "bad",
    [
        "ftp://crest.example.org",
        "crest.example.org",
        "https://crest.example.org/app",
        "https://crest.example.org?x=1",
        "https://crest.example.org#top",
        "https://",
        "https://crest.example.org:abc",
        "https://crest.example.org:99999",
        "https://user:secret@crest.example.org",
        "https://user@crest.example.org",
        "https://crest.example.org?",
        "https://crest.example.org#",
    ],
)
def test_a_malformed_public_url_stops_startup(bad: str) -> None:
    with pytest.raises(ValidationError, match="CREST_PUBLIC_URL"):
        make(public_url=bad)


def test_auth_defaults() -> None:
    s = make()
    assert s.session_days == 90
    assert s.oidc_env is False
    assert s.admin_username is None


def test_oidc_env_needs_issuer_and_client_together() -> None:
    with pytest.raises(ValueError, match="set together"):
        make(oidc_issuer="https://auth.example.org")
    ok = make(oidc_issuer="https://auth.example.org", oidc_client_id="crest")
    assert ok.oidc_env is True


def test_bootstrap_admin_needs_both() -> None:
    with pytest.raises(ValueError, match="set together"):
        make(admin_username="sam")
