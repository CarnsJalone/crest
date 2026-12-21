"""Persist a validated config into the DB. Idempotent: syncing the same files twice changes nothing.

- swells / breaks / principles: upserted by slug; ones missing from the files are archived (never
  deleted), and ones that come back are un-archived.
- links (swell->breaks, break->principles) and greetings: written once per distinct config
  (config_version), keeping history.
- the profile row is overwritten.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from crest import models as m
from crest.config.model import DEFAULT_BACKGROUND_MINUTES, Break, Principle, Swell
from crest.config.validator import ConfigBundle, LoadedConfig
from crest.models.enums import BreakType, ConfigSource, EventTypeCode, PrincipleScope


@dataclass(frozen=True)
class SyncResult:
    config_version_id: int
    created: bool
    archived: dict[str, int]


def _archive_missing[T: (m.Swell, m.Break, m.Principle)](
    session: Session, model: type[T], keep: set[str], now: datetime
) -> int:
    result = session.execute(
        update(model)
        .where(model.id.not_in(keep), model.archived_at.is_(None))
        .values(archived_at=now)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount  # type: ignore[attr-defined]


def _upsert_swells(session: Session, items: list[Swell]) -> None:
    for i, it in enumerate(items):
        row = session.get(m.Swell, it.id) or m.Swell(id=it.id)
        row.name, row.description, row.icon = it.name, it.description, it.icon
        row.intensity_enabled, row.position, row.archived_at = it.intensity, i, None
        session.add(row)


def _upsert_breaks(session: Session, items: list[Break]) -> None:
    for i, it in enumerate(items):
        row = session.get(m.Break, it.id) or m.Break(id=it.id)
        row.name, row.description, row.icon = it.name, it.description, it.icon
        row.type = it.type
        row.settings = _break_settings(it)
        row.position, row.archived_at = i, None
        session.add(row)


def _break_settings(it: Break) -> dict[str, Any] | None:
    """The type's own fields, as the app reads them back (a background task always has minutes)."""
    if it.type is BreakType.GUIDED_INSTRUCTIONS:
        return {"steps": [s.model_dump(mode="json") for s in it.steps]} if it.steps else None
    if it.type is BreakType.BACKGROUND_TASK:
        return {"minutes": it.minutes or DEFAULT_BACKGROUND_MINUTES}
    return None


def _upsert_principles(session: Session, items: list[Principle]) -> None:
    for i, it in enumerate(items):
        row = session.get(m.Principle, it.id) or m.Principle(id=it.id)
        row.name, row.description, row.scope = it.name, it.description, PrincipleScope(it.scope)
        row.position, row.archived_at = i, None
        session.add(row)


def _write_links(session: Session, bundle: ConfigBundle, version_id: int) -> None:
    for swell in bundle.swells:
        for i, ref in enumerate(swell.breaks):
            session.add(
                m.SwellBreak(
                    config_version_id=version_id, swell_id=swell.id, break_id=ref.id, position=i
                )
            )
    for brk in bundle.breaks:
        for i, ref in enumerate(brk.principles):
            session.add(
                m.BreakPrinciple(
                    config_version_id=version_id, break_id=brk.id, principle_id=ref.id, position=i
                )
            )
    for i, text in enumerate(bundle.crest.greetings):
        session.add(m.Greeting(config_version_id=version_id, position=i, text=text))


def ensure_event_types(session: Session) -> None:
    """The event_type lookup mirrors EventTypeCode; add any new codes (never remove old ones)."""
    have = set(session.scalars(select(m.EventType.code)))
    for code in EventTypeCode:
        if code.value not in have:
            session.add(m.EventType(code=code.value))


def sync_config(
    session: Session,
    loaded: LoadedConfig,
    source: ConfigSource = ConfigSource.FILE,
    now: datetime | None = None,
) -> SyncResult:
    now = now or m.utcnow()
    bundle = loaded.bundle

    version = session.scalar(select(m.ConfigVersion).where(m.ConfigVersion.sha256 == loaded.sha256))
    created = version is None
    if version is None:
        version = m.ConfigVersion(sha256=loaded.sha256, source=source, loaded_at=now)
        session.add(version)
    version.activated_at = now
    session.flush()

    profile = session.get(m.Profile, 1) or m.Profile(id=1)
    profile.name, profile.timezone = bundle.crest.profile.name, bundle.crest.profile.timezone
    profile.check_back_minutes = bundle.crest.check_back_minutes
    session.add(profile)

    _upsert_swells(session, bundle.swells)
    _upsert_breaks(session, bundle.breaks)
    _upsert_principles(session, bundle.principles)
    session.flush()

    archived = {
        "swells": _archive_missing(session, m.Swell, {s.id for s in bundle.swells}, now),
        "breaks": _archive_missing(session, m.Break, {b.id for b in bundle.breaks}, now),
        "principles": _archive_missing(
            session, m.Principle, {p.id for p in bundle.principles}, now
        ),
    }
    if created:
        _write_links(session, bundle, version.id)
    ensure_event_types(session)
    session.flush()
    return SyncResult(config_version_id=version.id, created=created, archived=archived)
