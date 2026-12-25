"""Typed, env-driven settings. Every knob is a CREST_* env var (or a line in .env locally)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CREST_", env_file=".env", extra="ignore")

    env: Literal["dev", "test", "prod"] = "dev"
    log_level: str = "info"

    # `container` or `native`; unset, it is detected. The app uses it to describe the device.
    deployment_type: Literal["container", "native"] | None = None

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

    # ---- accounts and sign-in (docs/auth.md) ---------------------------------------------------
    # How long a sign-in lasts without use. It slides: each visit pushes it out again.
    session_days: int = Field(default=90, ge=1, le=400)
    # First-run bootstrap: with no accounts yet and both set, the admin is made at startup. They
    # are ignored once any account exists.
    admin_username: str | None = None
    admin_password: str | None = None
    # One OIDC provider can be defined here instead of in the app (it then shows as locked). It
    # exists only when the issuer and the client id are both set. The lists are comma-separated.
    oidc_issuer: str | None = None
    oidc_client_id: str | None = None
    oidc_client_secret: str | None = None
    oidc_id: str = "sso"
    oidc_name: str = "SSO"
    oidc_scopes: str = "openid profile email groups"
    oidc_groups_claim: str | None = "groups"
    oidc_allowed_groups: str = ""
    oidc_admin_groups: str = ""
    oidc_auto_register: bool = True
    # Tests only: cheap Argon2 parameters. Never set this in production.
    password_hash_fast: bool = False

    @model_validator(mode="after")
    def _oidc_is_whole(self) -> "Settings":
        if bool(self.oidc_issuer) != bool(self.oidc_client_id):
            raise ValueError("CREST_OIDC_ISSUER and CREST_OIDC_CLIENT_ID must be set together")
        if bool(self.admin_username) != bool(self.admin_password):
            raise ValueError("CREST_ADMIN_USERNAME and CREST_ADMIN_PASSWORD must be set together")
        return self

    @property
    def oidc_env(self) -> bool:
        return bool(self.oidc_issuer and self.oidc_client_id)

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
