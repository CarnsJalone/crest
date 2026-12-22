"""Startup sequence shared by the web app and the CLI: migrate -> validate config -> sync."""

import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from crest.config.builtin import load_builtin
from crest.config.effective import AppItem, Mode, merge
from crest.config.loader import holds_config
from crest.config.sync import SyncResult, sync_config
from crest.config.validator import (
    ConfigBundle,
    ConfigIssue,
    ConfigValidationError,
    ItemSet,
    LoadedConfig,
    Severity,
    joined,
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
    builtin: ItemSet
    writes_enabled: bool
    file_crest: bool = True  # the loaded directory held a crest.yaml (else settings are the app's)
    file_paths: dict[tuple[str, str], str] = field(default_factory=dict)  # (kind, id) -> file

    @property
    def crest_origin(self) -> Literal["file", "app"]:
        """Who owns the settings: a loaded `crest.yaml`, else the app."""
        return "file" if self.file_bundle is not None and self.file_crest else "app"

    @property
    def using_examples(self) -> bool:
        return self.active_dir is not None and self.active_dir != self.config_dir


@dataclass(frozen=True)
class BootResult:
    config_dir: Path | None
    sync: SyncResult
    shape: ShapeContext


def resolve_config_dir(settings: Settings) -> Path:
    if holds_config(settings.config_dir):
        return settings.config_dir
    # Prod must never silently run on the example config.
    if settings.config_example_fallback and settings.env != "prod":
        log.warning(
            "config %s not found; using example %s",
            settings.config_dir,
            settings.config_example_dir,
        )
        return settings.config_example_dir
    raise ConfigNotFound(f"config not found: {settings.config_dir}")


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


def _adopt(
    session: Session, file_bundle: ConfigBundle | None, builtin: ItemSet, file_crest: bool = True
) -> None:
    """An item that now exists in the files or ships with crest is taken: the app copy goes."""
    file_ids = {
        "swell": {s.id for s in builtin.swells},
        "break": {b.id for b in builtin.breaks},
        "principle": {p.id for p in builtin.principles},
    }
    if file_bundle is not None:
        file_ids["swell"] |= {s.id for s in file_bundle.swells}
        file_ids["break"] |= {b.id for b in file_bundle.breaks}
        file_ids["principle"] |= {p.id for p in file_bundle.principles}
    for row in session.scalars(select(ConfigItem)).all():
        files_own_crest = row.kind == "crest" and file_bundle is not None and file_crest
        if files_own_crest or row.id in file_ids.get(row.kind, set()):
            log.info("adopted app item %s/%s from the config files or built-ins", row.kind, row.id)
            session.delete(row)
    # A link made in the app that a file now holds is redundant: the file has it, so the row goes.
    if file_bundle is not None:
        held = {
            *(
                (f"swell:{s.id}", f"break:{r.id}")
                for s in joined(file_bundle).swells
                for r in s.breaks
            ),
            *(
                (f"break:{b.id}", f"principle:{r.id}")
                for b in joined(file_bundle).breaks
                for r in b.principles
            ),
        }
        for row in session.scalars(select(ConfigItem).where(ConfigItem.kind == "link")).all():
            if (row.data.get("from"), row.data.get("to")) in held:
                log.info("adopted app link %s from the config files", row.id)
                session.delete(row)
    session.flush()


def boot(settings: Settings, engine: Engine, factory: sessionmaker[Session]) -> BootResult:
    """Raises ConfigValidationError / ConfigNotFound; callers decide how to fail."""
    upgrade_to_head(engine)
    mode, path = resolve_mode(settings)
    builtin = load_builtin()
    file_bundle: ConfigBundle | None = None
    loaded: LoadedConfig | None = None
    warnings: list[ConfigIssue] = []
    file_crest = False
    file_paths: dict[tuple[str, str], str] = {}
    if path is not None:
        # A directory may be only part of the config; the merged config is checked below.
        loaded = validate_dir(path, builtin, require_crest=False, require_swell=False)
        file_bundle, warnings, file_crest = loaded.bundle, loaded.warnings, loaded.has_crest
        file_paths = loaded.paths
    with session_scope(factory) as session:
        _adopt(session, file_bundle, builtin, file_crest)
        app = _app_items(session)
        merged = merge(file_bundle, app, require_swell=True, builtin=builtin, file_crest=file_crest)
        if merged.bundle is None or merged.errors:
            raise ConfigValidationError(merged.errors)
        for key, why in merged.set_aside.items():
            log.warning(
                "app item %s/%s set aside: %s", *key, "; ".join(i.message for i in why) or "invalid"
            )
        for note in merged.issues:
            if note.severity is Severity.WARNING and "is gone" in note.message:
                log.warning("app item %s: %s", note.where, note.message)
        effective = LoadedConfig(merged.bundle, merged.bundle.canonical_sha256(), warnings)
        if app:
            source = ConfigSource.EDITOR_EXPORT
        else:
            source = ConfigSource.FILE if file_bundle is not None else ConfigSource.BUILTIN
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
        builtin=builtin,
        writes_enabled=settings.editor_writes,
        file_crest=file_crest,
        file_paths=file_paths,
    )
    return BootResult(config_dir=path, sync=result, shape=shape)
