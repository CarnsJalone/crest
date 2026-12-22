from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.config.sync import sync_config
from crest.config.validator import validate_dir
from crest.models.break_ import Break
from crest.models.config_version import ConfigVersion
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.principle_scope import PrincipleScope
from crest.models.event_type import EventType
from crest.models.greeting import Greeting
from crest.models.principle import Principle
from crest.models.profile import Profile
from crest.models.swell import Swell
from crest.models.swell_break import SwellBreak
from tests.conftest import patch


def links(db: Session, version_id: int, swell: str) -> list[str]:
    q = (
        select(SwellBreak.break_id)
        .where(SwellBreak.config_version_id == version_id, SwellBreak.swell_id == swell)
        .order_by(SwellBreak.position)
    )
    return list(db.scalars(q))


def test_sync_fills_tables(db: Session) -> None:
    assert db.scalar(select(Profile.name)) == "friend"  # no `profile`: the placeholder defaults
    swell = db.get(Swell, "caught-off-guard")
    assert swell is not None and swell.intensity_enabled is False
    assert db.get(Swell, "bored").intensity_enabled is True  # type: ignore[union-attr]
    assert db.get(Principle, "urges-pass").scope is PrincipleScope.GLOBAL  # type: ignore[union-attr]
    assert db.get(Break, "hunger-check") is not None
    assert {t.code for t in db.scalars(select(EventType))} == {c.value for c in EventTypeCode}


def test_sync_is_idempotent(db: Session, config_dir: Path) -> None:
    first = sync_config(db, validate_dir(config_dir))
    again = sync_config(db, validate_dir(config_dir))
    assert not first.created and not again.created  # the fixture already synced this exact config
    assert first.config_version_id == again.config_version_id
    assert db.scalar(select(ConfigVersion.id).limit(1)) is not None
    assert len(db.scalars(select(Greeting)).all()) == 3


def test_change_makes_a_new_version_and_keeps_history(db: Session, config_dir: Path) -> None:
    old = sync_config(db, validate_dir(config_dir)).config_version_id
    patch(
        config_dir / "swells/10.bored.swell.yaml",
        lambda d: d.update(breaks=[{"id": "cold-water"}, {"id": "short-walk"}]),
    )
    new = sync_config(db, validate_dir(config_dir))
    assert new.created and new.config_version_id != old
    assert links(db, new.config_version_id, "bored") == ["cold-water", "short-walk"]
    assert links(db, old, "bored") == [
        "short-walk",
        "call-a-friend",
        "tidy-one-thing",
        "hunger-check",
    ]


def test_removed_items_are_archived_then_revived(db: Session, config_dir: Path) -> None:
    (config_dir / "swells/40.caught-off-guard.swell.yaml").unlink()
    (config_dir / "breaks/80.name-five-things.break.yaml").unlink()
    result = sync_config(db, validate_dir(config_dir))
    assert result.archived == {"swells": 1, "breaks": 1, "principles": 0}
    db.expire_all()
    assert db.get(Swell, "caught-off-guard").archived_at is not None  # type: ignore[union-attr]
    from tests.conftest import FIXTURE

    sync_config(db, validate_dir(FIXTURE))
    db.expire_all()
    assert db.get(Swell, "caught-off-guard").archived_at is None  # type: ignore[union-attr]
    assert db.get(Break, "name-five-things").archived_at is None  # type: ignore[union-attr]


def test_profile_and_order_follow_the_files(db: Session, config_dir: Path) -> None:
    patch(
        config_dir / "crest.yaml",
        lambda d: d.update(profile={"name": "Sam", "timezone": "Europe/Paris"}),
    )
    (config_dir / "swells/10.bored.swell.yaml").rename(config_dir / "swells/99.bored.swell.yaml")
    sync_config(db, validate_dir(config_dir))
    db.expire_all()
    profile = db.get(Profile, 1)
    assert profile is not None and (profile.name, profile.timezone) == ("Sam", "Europe/Paris")
    order = [s.id for s in db.scalars(select(Swell).order_by(Swell.position))]
    assert order[-1] == "bored"
