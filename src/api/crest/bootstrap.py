"""Startup sequence shared by the web app and the CLI: migrate -> validate config -> sync."""

import logging
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from api.crest.config.sync import SyncResult, sync_config
from api.crest.config.validator import validate_dir
from api.crest.db import session_scope
from api.crest.migrate import upgrade_to_head
from api.crest.settings import Settings

log = logging.getLogger("crest.bootstrap")


class ConfigNotFound(Exception):
    pass


@dataclass(frozen=True)
class BootResult:
    config_dir: Path
    sync: SyncResult


def resolve_config_dir(settings: Settings) -> Path:
    if (settings.config_dir / "crest.yaml").is_file():
        return settings.config_dir
    # Prod must never silently run on the example config.
    if settings.config_example_fallback and settings.env != "prod":
        log.warning(
            "config %s not found; using example %s",
            settings.config_dir,
            settings.config_example_dir,
        )
        return settings.config_example_dir
    raise ConfigNotFound(f"config not found: {settings.config_dir}/crest.yaml")


def boot(settings: Settings, engine: Engine, factory: sessionmaker[Session]) -> BootResult:
    """Raises ConfigValidationError / ConfigNotFound; callers decide how to fail."""
    upgrade_to_head(engine)
    path = resolve_config_dir(settings)
    loaded = validate_dir(path)
    for warning in loaded.warnings:
        log.warning("config %s", warning)
    with session_scope(factory) as session:
        result = sync_config(session, loaded)
    log.info(
        "config %s synced (version %s, %s, archived %s)",
        path,
        result.config_version_id,
        "new" if result.created else "unchanged",
        result.archived,
    )
    return BootResult(config_dir=path, sync=result)
