"""Startup sequence shared by the web app and the CLI: migrate -> validate config -> sync."""

import logging
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from crest.config.effective import AppItem, Mode, merge
from crest.config.sync import SyncResult, sync_config
from crest.config.validator import (
    ConfigBundle,
    ConfigIssue,
    ConfigValidationError,
    LoadedConfig,
    validate_dir,
)
from crest.db import session_scope
from crest.migrate import upgrade_to_head
from crest.models.config_item import ConfigItem
from crest.models.enums.config_source import ConfigSource
from crest.settings import Settings

log = logging.getLogger("crest.bootstrap")


class ConfigNotFound(Exception):
    pass


@dataclass(frozen=True)
class ShapeContext:
    """What the editor (Shape) needs to know about how this server got its config."""

    mode: Mode
    config_dir: Path  # the configured directory (where files belong), loaded or not
    active_dir: Path | None  # the directory actually loaded (the example in dev), if any
    file_bundle: ConfigBundle | None
    writes_enabled: bool

    @property
    def using_examples(self) -> bool:
        return self.active_dir is not None and self.active_dir != self.config_dir


@dataclass(frozen=True)
class BootResult:
    config_dir: Path | None
    sync: SyncResult
    shape: ShapeContext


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


def resolve_mode(settings: Settings) -> tuple[Mode, Path | None]:
    """`files` (a config directory drives the app) or `app` (everything is made in Shape)."""
    if settings.config_mode == "app":
        return "app", None
    try:
        return "files", resolve_config_dir(settings)
    except ConfigNotFound:
        if settings.config_mode == "files":
            raise
        log.warning(
            "no config files at %s: running with what is made in the app", settings.config_dir
        )
        return "app", None


def _app_items(session: Session) -> list[AppItem]:
    rows = session.scalars(select(ConfigItem).order_by(ConfigItem.kind, ConfigItem.position))
    return [AppItem(r.kind, r.id, r.position, r.data) for r in rows]


def _adopt(session: Session, file_bundle: ConfigBundle) -> None:
    """An item that now exists in the files was shipped: the file wins, the app copy goes."""
    file_ids = {
        "swell": {s.id for s in file_bundle.swells},
        "break": {b.id for b in file_bundle.breaks},
        "principle": {p.id for p in file_bundle.principles},
    }
    for row in session.scalars(select(ConfigItem)).all():
        if row.kind == "crest" or row.id in file_ids.get(row.kind, set()):
            log.info("adopted app item %s/%s from the config files", row.kind, row.id)
            session.delete(row)
    session.flush()


def boot(settings: Settings, engine: Engine, factory: sessionmaker[Session]) -> BootResult:
    """Raises ConfigValidationError / ConfigNotFound; callers decide how to fail."""
    upgrade_to_head(engine)
    mode, path = resolve_mode(settings)
    file_bundle: ConfigBundle | None = None
    loaded: LoadedConfig | None = None
    warnings: list[ConfigIssue] = []
    if path is not None:
        loaded = validate_dir(path)
        file_bundle, warnings = loaded.bundle, loaded.warnings
    with session_scope(factory) as session:
        if file_bundle is not None:
            _adopt(session, file_bundle)
        app = _app_items(session)
        if loaded is not None and not app:
            effective, source = loaded, ConfigSource.FILE  # nothing merged: exactly the files
        else:
            merged = merge(file_bundle, app, require_swell=mode == "files")
            if merged.bundle is None or merged.errors:
                raise ConfigValidationError(merged.errors)
            effective = LoadedConfig(merged.bundle, merged.bundle.canonical_sha256(), warnings)
            source = ConfigSource.EDITOR_EXPORT if app else ConfigSource.FILE
        for warning in effective.warnings:
            log.warning("config %s", warning)
        result = sync_config(session, effective, source)
    log.info(
        "config %s (%s mode) synced (version %s, %s, archived %s)",
        path or "(made in the app)",
        mode,
        result.config_version_id,
        "new" if result.created else "unchanged",
        result.archived,
    )
    shape = ShapeContext(
        mode=mode,
        config_dir=settings.config_dir,
        active_dir=path,
        file_bundle=file_bundle,
        writes_enabled=settings.editor_writes,
    )
    return BootResult(config_dir=path, sync=result, shape=shape)
