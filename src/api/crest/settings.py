"""Typed, env-driven settings. Every knob is a CREST_* env var (or a line in .env locally)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CREST_", env_file=".env", extra="ignore")

    env: Literal["dev", "test", "prod"] = "dev"
    log_level: str = "info"

    # SQLite file. The parent dir must be writable (the /data volume in the container).
    database_path: Path = Path("data/crest.db")

    # The personal config directory (crest.yaml + swells/ breaks/ principles/). Validated at
    # startup; an invalid config stops the app from starting.
    config_dir: Path = Path("config")
    # If the config dir is missing: dev falls back to the bundled example, prod refuses to start.
    config_example_fallback: bool = True
    config_example_dir: Path = Path("examples/config")

    # `auto`: file-driven when a config dir is found, else everything is made in the app (Shape).
    config_mode: Literal["auto", "files", "app"] = "auto"
    # Set false to make a file-driven deployment strictly read-only (Shape refuses every write).
    editor_writes: bool = True

    # The built Angular app (`npm run build` in client/ writes here; the image ships it).
    spa_dir: Path = Path(__file__).resolve().parent / "spa"

    # The background worker that sends check-backs to notification services.
    scheduler_enabled: bool = True
    scheduler_interval_seconds: int = Field(default=15, ge=1)
    # How long the app gets to show a check-back itself before anything is sent elsewhere.
    check_back_grace_seconds: int = Field(default=20, ge=0)
    # Where crest is reached from outside (like https://crest.example.org), so a notification can
    # link back to the right page. Without it, notifications carry no link. An https address is
    # also the contact browser push gives the push services (see `services/push.py::contact_for`).
    public_url: str | None = None

    # Browser push works with no setup. The contact the push services see comes from `public_url`;
    # set this only to override it with a `mailto:` address or an https URL (Safari refuses the
    # built-in fallback, so a Mac testing against localhost needs one). The key pair is made on
    # first use and kept in the database; set the private key (PEM) only to bring your own.
    vapid_subject: str | None = None
    vapid_private_key: str | None = None

    # Where nightly `VACUUM INTO` copies go, and how many to keep.
    backup_dir: Path = Path("data/backups")
    backup_keep: int = Field(default=14, ge=1)

    @field_validator("public_url")
    @classmethod
    def _clean_public_url(cls, value: str | None) -> str | None:
        value = (value or "").strip().rstrip("/")
        if not value:
            return None
        parts = urlsplit(value)
        try:
            parts.port  # noqa: B018  (reading it is what checks it)
            bad_port = False
        except ValueError:
            bad_port = True
        if (
            parts.scheme.lower() not in ("http", "https")
            or not parts.hostname
            or bad_port
            or "@" in parts.netloc  # a login would end up in links and in the push contact
            or parts.path
            or "?" in value  # also catches an empty query, which urlsplit hides
            or "#" in value
        ):
            raise ValueError(
                "CREST_PUBLIC_URL must look like https://crest.example.org "
                "(http or https, a host, an optional port, no login, no path)"
            )
        value = parts.scheme.lower() + value[len(parts.scheme) :]  # HTTPS:// is https://
        return value

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.database_path}"


@lru_cache
def get_settings() -> Settings:
    return Settings()
