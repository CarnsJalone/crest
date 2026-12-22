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

from crest.config import model as cfg
from crest.config.validator import ConfigBundle, LoadedConfig, joined
from crest.models.base import utcnow
from crest.models.break_ import Break
from crest.models.break_principle import BreakPrinciple
from crest.models.config_version import ConfigVersion
from crest.models.enums.config_source import ConfigSource
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.principle_scope import PrincipleScope
from crest.models.event_type import EventType
from crest.models.greeting import Greeting
from crest.models.principle import Principle
from crest.models.profile import Profile
from crest.models.swell import Swell
from crest.models.swell_break import SwellBreak


@dataclass(frozen=True)
class SyncResult:
    config_version_id: int
    created: bool
    archived: dict[str, int]


def _archive_missing[T: (Swell, Break, Principle)](
    session: Session, model: type[T], keep: set[str], now: datetime
) -> int:
    result = session.execute(
        update(model)
        .where(model.id.not_in(keep), model.archived_at.is_(None))
        .values(archived_at=now)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount  # type: ignore[attr-defined]


def _upsert_swells(session: Session, items: list[cfg.Swell]) -> None:
    for i, it in enumerate(items):
        row = session.get(Swell, it.id) or Swell(id=it.id)
        row.name, row.description, row.icon = it.name, it.description, it.icon
        row.intensity_enabled, row.position, row.archived_at = it.intensity, i, None
        session.add(row)


def _upsert_breaks(session: Session, items: list[cfg.Break]) -> None:
    for i, it in enumerate(items):
        row = session.get(Break, it.id) or Break(id=it.id)
        row.name, row.description, row.icon = it.name, it.description, it.icon
        row.type = it.type
        row.settings = _break_settings(it)
        row.position, row.archived_at = i, None
        session.add(row)


def _break_settings(it: cfg.Break) -> dict[str, Any] | None:
    """The break's own fields, stored only when set. Defaults (the timer, the button texts) are
    resolved when read, so changing the global default changes every break that has no override."""
    out: dict[str, Any] = {}
    if it.steps:
        out["steps"] = [s.model_dump(mode="json") for s in it.steps]
    if it.minutes is not None:
        out["minutes"] = it.minutes
    if it.games:
        out["games"] = [g.value for g in it.games]
    if it.start_label:
        out["start_label"] = it.start_label
    if it.done_label:
        out["done_label"] = it.done_label
    return out or None


def _upsert_principles(session: Session, items: list[cfg.Principle]) -> None:
    for i, it in enumerate(items):
        row = session.get(Principle, it.id) or Principle(id=it.id)
        row.name, row.description, row.scope = it.name, it.description, PrincipleScope(it.scope)
        row.position, row.archived_at = i, None
        session.add(row)


def _write_links(session: Session, bundle: ConfigBundle, version_id: int) -> None:
    for swell in bundle.swells:
        for i, ref in enumerate(swell.breaks):
            session.add(
                SwellBreak(
                    config_version_id=version_id, swell_id=swell.id, break_id=ref.id, position=i
                )
            )
    for brk in bundle.breaks:
        for i, ref in enumerate(brk.principles):
            session.add(
                BreakPrinciple(
                    config_version_id=version_id, break_id=brk.id, principle_id=ref.id, position=i
                )
            )
    for i, text in enumerate(bundle.crest.greetings):
        session.add(Greeting(config_version_id=version_id, position=i, text=text))


def ensure_event_types(session: Session) -> None:
    """The event_type lookup mirrors EventTypeCode; add any new codes (never remove old ones)."""
    have = set(session.scalars(select(EventType.code)))
    for code in EventTypeCode:
        if code.value not in have:
            session.add(EventType(code=code.value))


def sync_config(
    session: Session,
    loaded: LoadedConfig,
    source: ConfigSource = ConfigSource.FILE,
    now: datetime | None = None,
) -> SyncResult:
    now = now or utcnow()
    bundle = joined(loaded.bundle)  # links are stored on the owning side, joiners included

    version = session.scalar(select(ConfigVersion).where(ConfigVersion.sha256 == loaded.sha256))
    created = version is None
    if version is None:
        version = ConfigVersion(sha256=loaded.sha256, source=source, loaded_at=now)
        session.add(version)
    version.activated_at = now
    session.flush()

    profile = session.get(Profile, 1) or Profile(id=1)
    # Only the defaults for new accounts; each account has its own name and timezone.
    given = bundle.crest.profile
    profile.name, profile.timezone = (given.name, given.timezone) if given else ("friend", "UTC")
    profile.check_back_minutes = bundle.crest.check_back_minutes
    profile.break_minutes = bundle.crest.break_minutes
    session.add(profile)

    _upsert_swells(session, bundle.swells)
    _upsert_breaks(session, bundle.breaks)
    _upsert_principles(session, bundle.principles)
    session.flush()

    archived = {
        "swells": _archive_missing(session, Swell, {s.id for s in bundle.swells}, now),
        "breaks": _archive_missing(session, Break, {b.id for b in bundle.breaks}, now),
        "principles": _archive_missing(session, Principle, {p.id for p in bundle.principles}, now),
    }
    if created:
        _write_links(session, bundle, version.id)
    ensure_event_types(session)
    session.flush()
    return SyncResult(config_version_id=version.id, created=created, archived=archived)
