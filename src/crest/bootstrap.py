"""Startup sequence shared by the web app and the CLI: migrate -> validate flow -> sync."""

import logging
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from crest.db import session_scope
from crest.flow.sync import SyncResult, sync_flow
from crest.flow.validator import validate_file
from crest.migrate import upgrade_to_head
from crest.settings import Settings

log = logging.getLogger("crest.bootstrap")


class FlowNotFound(Exception):
    pass


@dataclass(frozen=True)
class BootResult:
    flow_path: Path
    sync: SyncResult


def resolve_flow_path(settings: Settings) -> Path:
    if settings.flow_path.is_file():
        return settings.flow_path
    # Prod must never silently run on the example flow.
    if settings.flow_example_fallback and settings.env != "prod":
        log.warning(
            "flow %s not found; using example %s", settings.flow_path, settings.flow_example_path
        )
        return settings.flow_example_path
    raise FlowNotFound(f"flow file not found: {settings.flow_path}")


def boot(settings: Settings, engine: Engine, factory: sessionmaker[Session]) -> BootResult:
    """Raises FlowValidationError / FlowNotFound; callers decide how to fail (exit vs. HTTP)."""
    upgrade_to_head(engine)
    path = resolve_flow_path(settings)
    loaded = validate_file(path)
    for warning in loaded.warnings:
        log.warning("flow %s", warning)
    with session_scope(factory) as session:
        result = sync_flow(session, loaded)
    log.info(
        "flow %s synced (version %s, %s, archived %s)",
        path,
        result.flow_version_id,
        "new" if result.created else "unchanged",
        result.archived,
    )
    return BootResult(flow_path=path, sync=result)
